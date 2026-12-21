import "server-only";
import path from "node:path";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { db, DATA_DIR, usesSupabase, economicsInputs, safeSelect } from "./data";
import { loadDaily, sumRows } from "./daily";
import { readSyncStatus } from "./sync";
import { experimentTotals, byVariable } from "../../lib/shared/brain.mjs";
export const DATA_TABLES = [
    "orders", "inventory_snapshots", "ad_account_daily", "ad_account_hourly", "metrics_daily", "experiments",
    "batches", "production_batches", "gate_proposals", "competitors", "swipes", "angles",
] as const;
const READ_TABLES = new Set<string>([...DATA_TABLES, "knowledge", "audit_log"]);
const WRITE_TABLES = new Set<string>([...DATA_TABLES, "knowledge"]);
const OVERWRITTEN_BY_SYNC: Record<string, string> = {
    orders: "the server's Shopify sync", inventory_snapshots: "the server's stock sync",
    ad_account_daily: "the server's Meta sync", ad_account_hourly: "the server's Meta sync",
    metrics_daily: "tools/panel-push.mjs", experiments: "tools/panel-push.mjs", batches: "tools/panel-push.mjs",
    production_batches: "tools/panel-push.mjs", gate_proposals: "tools/panel-push.mjs", competitors: "tools/panel-push.mjs",
    angles: "tools/panel-push.mjs", swipes: "tools/panel-push.mjs --with-swipes",
};
const KEYS: Record<string, string> = { metrics_daily: "ad_id,date", ad_account_daily: "account_id,date", ad_account_hourly: "account_id,date,hour" };
const keyOf = (t: string) => KEYS[t] || "id";
const KINDS = ["learning", "decision", "competitor", "postmortem", "sop", "research", "note"];
const BACKUPS = () => path.join(DATA_DIR, "_backups");
type Args = Record<string, any>;
type Tool = {
    name: string;
    description: string;
    inputSchema: Record<string, unknown>;
    annotations?: Record<string, unknown>;
    run: (a: Args, who: string) => Promise<unknown>;
};
const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties, required, additionalProperties: false });
const str = (description: string, extra: Record<string, unknown> = {}) => ({ type: "string", description, ...extra });
const int = (description: string) => ({ type: "integer", description });
const tableArg = (set: Set<string>) => str("Table name", { enum: [...set] });
const RO = { readOnlyHint: true };
function need(ok: unknown, msg: string): asserts ok { if (!ok)
    throw new Error(msg); }
const today = () => new Date().toISOString().slice(0, 10);
const clampLimit = (n: unknown, d = 100, max = 2000) => Math.min(Math.max(Number(n) || d, 1), max);
async function audit(who: string, action: string, target: string, detail: Record<string, unknown>) {
    try {
        await db.insert("audit_log", { at: new Date().toISOString(), actor: `mcp:${who}`, action, target, detail });
    }
    catch (e) {
        console.error("[mcp] audit failed:", (e as Error).message);
    }
}
function backup(table: string): string | null {
    const src = path.join(DATA_DIR, `${table}.json`);
    if (!existsSync(src))
        return null;
    mkdirSync(BACKUPS(), { recursive: true });
    const name = `${table}--${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
    writeFileSync(path.join(BACKUPS(), name), readFileSync(src));
    return name;
}
function writeTable(table: string, rows: unknown) {
    mkdirSync(DATA_DIR, { recursive: true });
    const file = path.join(DATA_DIR, `${table}.json`), tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(rows));
    renameSync(tmp, file);
}
const pick = (rows: any[], fields?: string[]) => fields?.length ? rows.map((r) => Object.fromEntries(fields.map((f) => [f, r[f]]))) : rows;
const syncNote = (table: string) => OVERWRITTEN_BY_SYNC[table]
    ? `Note: ${table} is refreshed by ${OVERWRITTEN_BY_SYNC[table]}; a later sync can overwrite this write.` : undefined;
export const TOOLS: Tool[] = [
    {
        name: "panel_status",
        description: "Start here. Lists every panel table with its row count, the last sync run and data freshness, and how much shared knowledge exists. Use it to see what you can query.",
        inputSchema: obj({}), annotations: RO,
        async run() {
            const tables: Record<string, number> = {};
            for (const t of READ_TABLES)
                tables[t] = (await safeSelect(t)).length;
            const kinds: Record<string, number> = {};
            for (const k of await safeSelect("knowledge"))
                kinds[k.kind] = (kinds[k.kind] || 0) + 1;
            return { brand: "Inflora (BG, EUR)", store: usesSupabase ? "supabase" : "files", tables, knowledge_by_kind: kinds, last_sync: readSyncStatus(), at: new Date().toISOString() };
        },
    },
    {
        name: "daily_numbers",
        description: "Per-day business numbers for Inflora with the panel's own math (the same module as the Overview page and `node tools/daily.mjs`): Meta spend, impressions, clicks, landing views, add-to-carts, orders, revenue, costs and profit. Dates are Europe/Sofia. Also returns totals, stock on hand and courier status.",
        inputSchema: obj({
            from: str("First day, YYYY-MM-DD (default: 14 days ago)"),
            to: str("Last day, YYYY-MM-DD (default: today)"),
            measured: { type: "boolean", description: "Use the measured COD refusal rate instead of the planning rate" },
        }), annotations: RO,
        async run(a) {
            const d = await loadDaily({ measured: !!a.measured });
            const to = a.to || today();
            const from = a.from || new Date(Date.parse(`${to}T12:00:00Z`) - 13 * 864e5).toISOString().slice(0, 10);
            const rows = d.rows.filter((r: any) => r.date >= from && r.date <= to);
            return { from, to, rows, totals: rows.length ? sumRows(rows) : null, stock: d.stock, courier: d.courier, refusal: d.refusal, freshness: d.freshness };
        },
    },
    {
        name: "query",
        description: "Read rows from any panel table. Filter with exact matches (where) or value lists (in), sort with order like 'date.desc', limit rows and choose fields. Tables: orders, ad_account_daily, ad_account_hourly, metrics_daily (per-ad per-day), experiments (one row per ad with hypothesis, variables, verdict), batches, angles, swipes, competitors, inventory_snapshots, production_batches, gate_proposals, knowledge, audit_log.",
        inputSchema: obj({
            table: tableArg(READ_TABLES),
            where: { type: "object", description: "Exact-match filters, e.g. {\"status\":\"live\"}", additionalProperties: true },
            in: { type: "object", description: "Value-list filters, e.g. {\"ad_id\":[\"1\",\"2\"]}", additionalProperties: { type: "array" } },
            order: str("Sort, e.g. 'date.desc'"),
            limit: int("Max rows (default 100, max 2000)"),
            fields: { type: "array", items: { type: "string" }, description: "Only return these columns" },
        }, ["table"]), annotations: RO,
        async run(a) {
            need(READ_TABLES.has(a.table), `unknown table '${a.table}'`);
            const all = await db.select(a.table, { eq: a.where || {}, in: a.in || {}, order: a.order });
            const limit = clampLimit(a.limit);
            return { table: a.table, matched: all.length, returned: Math.min(all.length, limit), rows: pick(all.slice(0, limit), a.fields) };
        },
    },
    {
        name: "creative_brain",
        description: "What every tested creative variable has done across all experiments (format, hook type, desire, avatar, source brand...): spend, purchases, ROAS per value, plus the written learnings from finished experiments. Read before planning a new batch.",
        inputSchema: obj({ variable: str("Only this variable, e.g. 'hook_type'") }), annotations: RO,
        async run(a) {
            const [exps, metrics] = await Promise.all([safeSelect("experiments"), safeSelect("metrics_daily")]);
            const totals = experimentTotals(exps, metrics);
            const rows = byVariable(totals).filter((r: any) => !a.variable || r.variable === a.variable);
            const learnings = totals.filter((t: any) => t.learning).map((t: any) => ({ id: t.id, ended_at: t.ended_at, verdict: t.verdict, cause: t.cause, learning: t.learning }));
            return { variables: rows, learnings };
        },
    },
    {
        name: "economics",
        description: "The unit-economics inputs the panel uses (prices, COGS, shipping, COD fees, refusal rate, VAT). Break-even and max cost per sale come from these.",
        inputSchema: obj({}), annotations: RO,
        async run() { return economicsInputs(); },
    },
    {
        name: "knowledge_search",
        description: "Search the shared knowledge both Claudes write: learnings, decisions, competitor notes, post-mortems, SOPs, research. Matches every word of q in title, body, tags or source (case-insensitive). Newest first. Superseded entries are hidden unless include_superseded.",
        inputSchema: obj({
            q: str("Words to match (all must appear)"),
            kind: str("Entry kind", { enum: KINDS }),
            tag: str("Only entries with this tag"),
            author: str("Only entries by this author"),
            since: str("Only entries created on/after YYYY-MM-DD"),
            include_superseded: { type: "boolean" },
            limit: int("Max entries (default 30)"),
        }), annotations: RO,
        async run(a) {
            const words = String(a.q || "").toLowerCase().split(/\s+/).filter(Boolean);
            const rows = (await safeSelect("knowledge"))
                .filter((k) => a.include_superseded || k.status !== "superseded")
                .filter((k) => !a.kind || k.kind === a.kind)
                .filter((k) => !a.author || k.author === a.author)
                .filter((k) => !a.tag || (k.tags || []).includes(a.tag))
                .filter((k) => !a.since || String(k.created_at) >= a.since)
                .filter((k) => {
                const hay = `${k.title} ${k.body} ${(k.tags || []).join(" ")} ${k.source || ""}`.toLowerCase();
                return words.every((w) => hay.includes(w));
            })
                .sort((x, y) => String(y.created_at).localeCompare(String(x.created_at)));
            return { matched: rows.length, entries: rows.slice(0, clampLimit(a.limit, 30, 500)) };
        },
    },
    {
        name: "audit_recent",
        description: "The latest writes to the panel (who, what, which table, when), including every MCP write.",
        inputSchema: obj({ limit: int("Max entries (default 30)"), actor: str("e.g. 'mcp:<name>'") }), annotations: RO,
        async run(a) {
            const rows = (await safeSelect("audit_log")).filter((r) => !a.actor || r.actor === a.actor)
                .sort((x, y) => String(y.at || y.created_at).localeCompare(String(x.at || x.created_at)));
            return rows.slice(0, clampLimit(a.limit, 30, 500));
        },
    },
    {
        name: "backups_list",
        description: "Backups taken automatically before each table_replace or backup_restore. Use the file name with backup_restore to undo.",
        inputSchema: obj({ table: str("Only this table") }), annotations: RO,
        async run(a) {
            if (!existsSync(BACKUPS()))
                return [];
            return readdirSync(BACKUPS()).filter((f) => f.endsWith(".json") && (!a.table || f.startsWith(`${a.table}--`))).sort().reverse();
        },
    },
    {
        name: "knowledge_add",
        description: "Write one entry into the shared knowledge so the other Claude (and future sessions) can find it. One fact per entry: a learning with its evidence, a decision with who made it, a competitor move, a post-mortem, an SOP. Signed with your token's owner automatically. Rules: no secrets or tokens, no customer personal data, numbers must come from a source (put the source in `source`).",
        inputSchema: obj({
            kind: str("Entry kind", { enum: KINDS }),
            title: str("One line, specific: the claim and its window"),
            body: str("The entry. For learnings/decisions: what, why (evidence), how to apply."),
            tags: { type: "array", items: { type: "string" }, description: "e.g. ['meta','angle:doctor-stories']" },
            source: str("File path, URL, ad id or 'operator chat YYYY-MM-DD' the entry rests on"),
            brand: str("Default 'inflora'"),
            status: str("Default 'active'", { enum: ["active", "draft"] }),
        }, ["kind", "title", "body"]),
        async run(a, who) {
            need(KINDS.includes(a.kind), `kind must be one of ${KINDS.join(", ")}`);
            need(String(a.title).trim() && String(a.body).trim(), "title and body are required");
            const [row] = await db.insert("knowledge", {
                author: who, kind: a.kind, brand: a.brand || "inflora", title: String(a.title).trim(), body: String(a.body).trim(),
                tags: Array.isArray(a.tags) ? a.tags.map(String) : [], source: a.source || null, status: a.status || "active", superseded_by: null,
            });
            await audit(who, "knowledge_add", "knowledge", { id: row.id, kind: a.kind, title: row.title });
            return { ok: true, id: row.id };
        },
    },
    {
        name: "knowledge_update",
        description: "Edit a knowledge entry, or retire it. Entries are never deleted: to replace one, add the new entry, then set the old one's status to 'superseded' with superseded_by = the new id.",
        inputSchema: obj({
            id: int("Entry id"),
            patch: {
                type: "object", additionalProperties: false, description: "Fields to change",
                properties: {
                    title: { type: "string" }, body: { type: "string" }, tags: { type: "array", items: { type: "string" } },
                    source: { type: "string" }, kind: { type: "string", enum: KINDS },
                    status: { type: "string", enum: ["active", "draft", "superseded"] }, superseded_by: { type: "integer" },
                },
            },
        }, ["id", "patch"]),
        async run(a, who) {
            need(a.patch && Object.keys(a.patch).length, "patch is empty");
            const rows = await db.update("knowledge", { id: a.id }, { ...a.patch, updated_by: who });
            need(rows.length, `no knowledge entry with id ${a.id}`);
            await audit(who, "knowledge_update", "knowledge", { id: a.id, fields: Object.keys(a.patch) });
            return { ok: true, entry: rows[0] };
        },
    },
    {
        name: "rows_upsert",
        description: "Insert or merge rows into a panel table (matched on the table's key, or on_conflict columns). Use for adding experiments, batches, angles, competitors, gate proposals. Logged in audit_log.",
        inputSchema: obj({
            table: tableArg(WRITE_TABLES),
            rows: { type: "array", items: { type: "object" }, description: "Rows to insert or merge (max 2000)" },
            on_conflict: str("Comma-separated key columns, default the table's primary key"),
        }, ["table", "rows"]),
        annotations: { destructiveHint: false },
        async run(a, who) {
            need(WRITE_TABLES.has(a.table), `table '${a.table}' is not writable`);
            need(Array.isArray(a.rows) && a.rows.length && a.rows.length <= 2000, "rows must be a non-empty array of at most 2000");
            const out = await db.upsert(a.table, a.rows, a.on_conflict || keyOf(a.table));
            await audit(who, "rows_upsert", a.table, { rows: out.length, on_conflict: a.on_conflict || null });
            return { ok: true, table: a.table, written: out.length, note: syncNote(a.table) };
        },
    },
    {
        name: "rows_update",
        description: "Change fields on every row of a table that matches `where` (exact match). Refuses an empty `where`. Logged in audit_log.",
        inputSchema: obj({
            table: tableArg(WRITE_TABLES),
            where: { type: "object", additionalProperties: true, description: "Exact-match filter, e.g. {\"id\":\"bf2-01\"}" },
            patch: { type: "object", additionalProperties: true, description: "Fields to set" },
        }, ["table", "where", "patch"]),
        annotations: { destructiveHint: true },
        async run(a, who) {
            need(WRITE_TABLES.has(a.table), `table '${a.table}' is not writable`);
            need(a.where && Object.keys(a.where).length, "where must not be empty (it would change every row)");
            need(a.patch && Object.keys(a.patch).length, "patch is empty");
            const out = await db.update(a.table, a.where, a.patch);
            await audit(who, "rows_update", a.table, { where: a.where, fields: Object.keys(a.patch), rows: out.length });
            return { ok: true, table: a.table, changed: out.length, note: syncNote(a.table) };
        },
    },
    {
        name: "table_replace",
        description: "Replace a whole table with the rows given (or the unit-economics document with table 'economics_inputs'). The current table is backed up first; undo with backup_restore. Requires confirm = 'REPLACE <table>'. Prefer rows_upsert unless a full replace is really meant.",
        inputSchema: obj({
            table: str("Table name", { enum: [...WRITE_TABLES, "economics_inputs"] }),
            rows: { description: "Array of rows, or the inputs object for economics_inputs" },
            confirm: str("Must be exactly 'REPLACE <table>'"),
        }, ["table", "rows", "confirm"]),
        annotations: { destructiveHint: true },
        async run(a, who) {
            need(!usesSupabase, "the server stores data in Supabase; whole-table replace is not available there");
            const isDoc = a.table === "economics_inputs";
            need(isDoc || WRITE_TABLES.has(a.table), `table '${a.table}' is not writable`);
            need(a.confirm === `REPLACE ${a.table}`, `confirm must be exactly 'REPLACE ${a.table}'`);
            need(isDoc ? a.rows && typeof a.rows === "object" && !Array.isArray(a.rows) : Array.isArray(a.rows), isDoc ? "rows must be the inputs object" : "rows must be an array");
            const before = isDoc ? null : (await safeSelect(a.table)).length;
            const saved = backup(a.table);
            writeTable(a.table, a.rows);
            await audit(who, "table_replace", a.table, { before, after: isDoc ? 1 : a.rows.length, backup: saved });
            return { ok: true, table: a.table, before, after: isDoc ? 1 : a.rows.length, backup: saved, note: syncNote(a.table) };
        },
    },
    {
        name: "backup_restore",
        description: "Undo a table_replace (or any damage) by restoring a backup from backups_list. The current table is backed up first. Requires confirm = 'RESTORE <table>'.",
        inputSchema: obj({
            table: str("Table name", { enum: [...WRITE_TABLES, "economics_inputs"] }),
            file: str("Backup file name from backups_list"),
            confirm: str("Must be exactly 'RESTORE <table>'"),
        }, ["table", "file", "confirm"]),
        annotations: { destructiveHint: true },
        async run(a, who) {
            need(!usesSupabase, "the server stores data in Supabase; restore is not available there");
            need(a.confirm === `RESTORE ${a.table}`, `confirm must be exactly 'RESTORE ${a.table}'`);
            need(/^[a-z_]+--[0-9TZ-]+\.json$/.test(a.file) && a.file.startsWith(`${a.table}--`), "file must be a backup of this table from backups_list");
            const src = path.join(BACKUPS(), a.file);
            need(existsSync(src), `no backup '${a.file}'`);
            const saved = backup(a.table);
            writeTable(a.table, JSON.parse(readFileSync(src, "utf8")));
            await audit(who, "backup_restore", a.table, { restored: a.file, backup: saved });
            return { ok: true, table: a.table, restored: a.file, backup_of_previous: saved };
        },
    },
];
export const TOOL_MAP = new Map(TOOLS.map((t) => [t.name, t]));
