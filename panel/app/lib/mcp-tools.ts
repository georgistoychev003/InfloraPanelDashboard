import "server-only";
import path from "node:path";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { db, DATA_DIR, usesSupabase, economicsInputs, safeSelect } from "./data";
import { loadDaily, sumRows } from "./daily";
import { readSyncStatus, runSync } from "./sync";
import { loadStock } from "./stock";
import { experimentTotals, byVariable } from "../../lib/shared/brain.mjs";
import { compute as unitEcon } from "../../lib/shared/unit-econ.mjs";
import { codMoney, LATE_DAYS } from "../../lib/shared/cod-money.mjs";
import { findRepeats } from "../../lib/shared/repeats.mjs";
import { plan as batchPlan } from "../../lib/shared/batch-plan.mjs";
import { boxStock, pendingBoxes } from "../../lib/shared/boxes.mjs";
import { evaluate as evaluateGates } from "../../lib/shared/gates.mjs";
export const DATA_TABLES = [
    "orders", "inventory_snapshots", "ad_account_daily", "ad_account_hourly", "metrics_daily", "experiments",
    "batches", "production_batches", "gate_proposals", "competitors", "swipes", "angles", "order_checks", "box_ledger",
] as const;
const TABLE_GUIDE: Record<string, string> = {
    orders: "Shopify orders since 2026-10-20 (server sync every 30 min). id = Shopify gid, name '#1010xx', created_at, total/subtotal/shipping/discounts (EUR), jars, tier, payment ('cod'|'card'), financial_status, fulfillment_status, cancelled_at, utm_source/campaign/content, delivery_status (delivered|in_transit|returned|not_booked|cancelled), refused, courier_last, courier_at, paid_at. Also holds customer contact fields (email, phone, ship_*): personal data, never copy into knowledge; pass `fields` to leave them out.",
    inventory_snapshots: "Warehouse stock counts from eushipments: sku, avail_qty, taken_at.",
    ad_account_daily: "Meta ad account per day (server sync 8/13/20 Sofia): date, spend, impressions, link_clicks, lpv, atc, ic, purchases, purchase_value.",
    ad_account_hourly: "Meta ad account per hour: date, hour (account time zone), spend, impressions, link_clicks.",
    metrics_daily: "Meta per ad per day (key ad_id+date): spend, impressions, cpm, link_clicks, ctr_link, cpc_link, lpv, atc, ic, purchases, revenue, roas, hook_rate, hold_rate, experiment_id, adset_id, campaign_id.",
    experiments: "One row per ad tested: id 'EXP-0001', batch_id, angle_id, hypothesis, test_variable, variables {format, hook_type, desire, avatar, length_s, offer_shown, source_brand...}, meta_ad_id, status, verdict (KILL|ITERATE|SCALE|HOLD|UNTESTED), cause, learning.",
    batches: "One row per ad batch / ad set: id, theme, adset_name, campaign_role (testing|zombie|second-chance|scale), gates {spend_cap, no_purchase_stop, kill, scale, window_days}, daily_budget, status.",
    gate_proposals: "KILL/SCALE/HOLD/MOVE_* proposals waiting for the operator (status proposed|approved|rejected|executed). Never executed automatically.",
    angles: "Ad angles: id, track, name, desire, avatar, mechanism, enemy, hook_seed, status, source.",
    competitors: "Tracked competitor brands: name, country, tier, page_ids, product, notes.",
    swipes: "Competitor ads collected from the Ad Library: competitor_id, page_name, format, headline, primary_text, transcript, language, status, tags.",
    production_batches: "Our jar production runs: qty, label_version, status, expiry.",
    order_checks: "What the team decided about a flagged repeat cash-on-delivery order: id = order gid, outcome ok (ship) | cancel (duplicate) | no_answer, note, at. Write with repeat_check_record.",
    box_ledger: "Shipping boxes (eushipments does not track them): kind count (resets the total) | receipt (adds), small, large, supplier. Write with boxes_record.",
    knowledge: "Shared notes both Claudes write (learnings, decisions, SOPs, competitor moves, post-mortems, research). Read with knowledge_search.",
    audit_log: "Every write through the MCP and the panel: actor, action, target, detail.",
};
const SAFE_ORDER = ["id", "name", "created_at", "total", "jars", "tier", "payment", "financial_status", "fulfillment_status", "delivery_status", "refused", "courier_last", "courier_at", "paid_at", "ship_city"];
const safeOrder = (o: any) => o && Object.fromEntries(SAFE_ORDER.map((f) => [f, o[f] ?? null]));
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
            const empty = Object.entries(tables).filter(([, n]) => !n).map(([t]) => t);
            return {
                brand: "Inflora (BG, EUR)", store: usesSupabase ? "supabase" : "files", tables, table_guide: TABLE_GUIDE,
                empty_tables: empty.length ? `${empty.join(", ")}: no rows on the server yet, so tools built on them return nothing` : null,
                knowledge_by_kind: kinds,
                rules_hint: "The house rules (test structure, kill rules, break-even, positioning, wording, image safety) are knowledge entries: knowledge_search with kind 'sop' or 'decision'.",
                last_sync: readSyncStatus(), at: new Date().toISOString(),
            };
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
        description: "Read rows from any panel table. Filter with exact matches (where) or value lists (in), sort with order like 'date.desc', limit rows and choose fields. Tables: orders, ad_account_daily, ad_account_hourly, metrics_daily (per-ad per-day), experiments (one row per ad with hypothesis, variables, verdict), batches, angles, swipes, competitors, inventory_snapshots, production_batches, gate_proposals, order_checks, box_ledger, knowledge, audit_log. panel_status has a column guide per table. orders holds customer contact data: pass `fields` to leave it out, and never copy it into knowledge.",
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
        description: "Unit economics, computed by the same module as the Economics page (`tools/unit-econ.mjs`): break-even ROAS, max cost per sale (CPA), buy-target CPA, AOV, expected contribution per order, and the per-tier table (1/2/3 jars), plus the raw inputs and which inputs are still unconfirmed. Optional what-ifs change the result only, nothing is saved. Do not recompute these numbers yourself.",
        inputSchema: obj({
            manufacturing: { type: "number", description: "What-if: manufacturing €/jar" },
            refusal_pct: { type: "number", description: "What-if: % of COD parcels not picked up" },
            cod_share_pct: { type: "number", description: "What-if: % of orders paid cash on delivery" },
            vat_registered: { type: "boolean", description: "What-if: VAT-registered or not" },
            include_inputs: { type: "boolean", description: "Also return the raw inputs document (default true)" },
        }), annotations: RO,
        async run(a) {
            const inputs = economicsInputs();
            const o: Record<string, unknown> = {};
            if (a.manufacturing != null)
                o.manufacturing = Number(a.manufacturing);
            if (a.refusal_pct != null)
                o.refusal = Number(a.refusal_pct) / 100;
            if (a.cod_share_pct != null)
                o.codShare = Number(a.cod_share_pct) / 100;
            if (a.vat_registered != null)
                o.vatRegistered = !!a.vat_registered;
            const ue = unitEcon(inputs, o);
            const unconfirmed = Object.entries({ ...inputs.landed_per_jar, ...inputs.per_order })
                .filter(([, v]: any) => v?.status === "unknown" || v?.status === "planning")
                .map(([k, v]: any) => ({ input: k, status: v.status, source: v.source ?? null }));
            return {
                what_if: Object.keys(o).length ? o : null,
                break_even_roas: ue.blended.beroas, max_cpa: ue.blended.maxCpa, target_cpa: ue.blended.targetCpa,
                aov: ue.blended.aov, expected_contribution_per_order: ue.blended.expectedContribution,
                tiers: ue.tiers, assumptions: ue.assumptions, unconfirmed_inputs: unconfirmed,
                note: "BEROAS is against Meta-reported purchase value. The operator's own break-even and scaling rules are knowledge entries (knowledge_search q='break-even'); they win over these planning numbers.",
                inputs: a.include_inputs === false ? undefined : inputs,
            };
        },
    },
    {
        name: "cod_money",
        description: "Cash-on-delivery money, as on the Profit page: confirmed (paid out by eushipments, and the last 7 days), picked up but not confirmed yet (with the late ones, 5+ days), still out with the courier (and at the office, and how much of it to expect at the measured pickup rate), and parcels that came back. Order lists carry order number, amount and courier status only, no customer data.",
        inputSchema: obj({}), annotations: RO,
        async run() {
            const m: any = codMoney(await safeSelect("orders", { order: "created_at.desc", limit: 5000 }));
            return {
                confirmed: m.confirmed,
                picked_up_not_confirmed: { count: m.pickedUp.count, eur: m.pickedUp.eur, late_days_threshold: LATE_DAYS, late: m.pickedUp.late.map((x: any) => ({ ...safeOrder(x.order), days: x.days })) },
                out_with_courier: m.out,
                came_back: { count: m.back.count, eur: m.back.eur, recent: m.back.list.slice(0, 30).map(safeOrder) },
                goal: "Parcels not picked up must stay at or below 5%.",
            };
        },
    },
    {
        name: "repeat_orders",
        description: "Repeat cash-on-delivery orders to check, as on the Profit page: an order from someone who ordered before (refused last time, first parcel still on the way, or ordered again right after delivery). Open = nobody has recorded an outcome yet, or 'no_answer'. Someone should call before the parcel is packed; record the result with repeat_check_record. No customer contact data is returned (look the order up in Shopify).",
        inputSchema: obj({
            open_only: { type: "boolean", description: "Only open items (default true)" },
            days: int("Only orders from the last N days (default 14 for open, 60 otherwise)"),
        }), annotations: RO,
        async run(a) {
            const [orders, checks] = await Promise.all([safeSelect("orders", { order: "created_at.desc", limit: 5000 }), safeSelect("order_checks")]);
            const openOnly = a.open_only !== false;
            const days = Number(a.days) || (openOnly ? 14 : 60);
            const cutoff = Date.now() - days * 864e5;
            const items = (findRepeats(orders, checks) as any[])
                .filter((i) => (!openOnly || i.open) && Date.parse(i.order.created_at) >= cutoff)
                .map((i) => ({ order: safeOrder(i.order), previous: i.previous.map(safeOrder), reason: i.reason, stage: i.stage, check: i.check, open: i.open }));
            return { days, open_only: openOnly, count: items.length, items };
        },
    },
    {
        name: "inventory_plan",
        description: "Stock and reorder plan, as on the Inventory page (same modules): sellable jars now, sales pace (last 7 days), days of stock left, stockout date, the latest date to order the next production batch and when it would arrive, batch-size options with their cash curve, the largest batch cash allows, and shipping boxes (small/large left, days left, order-now flag). What-ifs change the plan only.",
        inputSchema: obj({
            jars_per_day: { type: "number", description: "What-if sales pace (default: last-7-day average)" },
            growth_pct_per_week: { type: "number", description: "Demand growth per week (default 25)" },
            max_jars_per_day: { type: "number", description: "Demand ceiling (default 60)" },
            cash: { type: "number", description: "Cash on hand for the batch, € (default 5000)" },
            cpa: { type: "number", description: "Ad cost per sale, € (default 15)" },
            options: { type: "array", items: { type: "number" }, description: "Batch sizes to compare (default [1500,2500,4000])" },
        }), annotations: RO,
        async run(a) {
            const S = await loadStock();
            const v = a.jars_per_day != null ? Number(a.jars_per_day) : S.pace;
            const inputs = economicsInputs();
            const ue = unitEcon(inputs);
            const jpo = ue.tiers.reduce((s: number, t: any) => s + t.jars * t.mix, 0);
            const T = inputs.production_terms, L = inputs.landed_per_jar;
            const unitCost = (L.manufacturing.value + L.label.value) * (inputs.vat.registered ? 1 : 1 + inputs.vat.rate);
            const cpa = Number(a.cpa ?? 15);
            const r: any = batchPlan({
                today: today(), stock: S.stock, jarsPerDay: Math.max(v, 0.1), growthPerWeek: Number(a.growth_pct_per_week ?? 25) / 100,
                maxJarsPerDay: Number(a.max_jars_per_day ?? 60), leadDays: T.lead_days_max, intakeDays: T.warehouse_intake_days, bufferDays: 7,
                unitCost, depositPct: T.deposit_pct, cash: Number(a.cash ?? 5000), cashFloor: 1500,
                contributionPerJar: ue.blended.expectedContribution / jpo - unitCost, adSpendPerJar: (cpa * ue.assumptions.adCostFactor) / jpo,
                codLagDays: 3, horizonDays: 90, options: Array.isArray(a.options) && a.options.length ? a.options.map(Number) : [1500, 2500, 4000],
            });
            const boxes = (boxStock as any)({ ledger: await safeSelect("box_ledger"), orders: S.orders });
            return {
                stock_jars: S.stock, counted_at: S.takenAt, pace_jars_per_day: S.pace, days_left: v > 0 ? S.stock / v : null,
                production_batches: S.batches,
                plan: { ...r, options: r.options.map((o: any) => ({ ...o, curve: undefined })) },
                boxes,
            };
        },
    },
    {
        name: "gates_check",
        description: "Run the pre-committed kill/scale gates over the live experiments right now (same module as `node tools/gates.mjs`) and return what each ad would get: KILL, SCALE, HOLD, MOVE_ZOMBIE or MOVE_SECOND_CHANCE, with the reason and its numbers. Read-only: it saves nothing and touches no ads. Every action needs the operator's OK. Also lists the stored proposals still waiting.",
        inputSchema: obj({}), annotations: RO,
        async run() {
            const [experiments, batches, metrics, proposals] = await Promise.all([
                safeSelect("experiments"), safeSelect("batches"), safeSelect("metrics_daily"), safeSelect("gate_proposals", { order: "created_at.desc", limit: 200 }),
            ]);
            const out = evaluateGates({ experiments, batches, metrics });
            return {
                evaluated: out,
                waiting_for_operator: proposals.filter((p) => p.status === "proposed"),
                note: experiments.length ? undefined : "No experiments on the server yet, so there is nothing to evaluate. For Inflora the operator's rules live in knowledge (kind 'sop'): read those and apply them to metrics_daily instead.",
            };
        },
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
        name: "repeat_check_record",
        description: "Record what happened with a flagged repeat cash-on-delivery order (the buttons under 'Repeat orders to check'): ok = called, real order, ship it · cancel = duplicate, do not ship · no_answer = keep it on the list · reopen = undo. Only after a person actually called or decided. Logged.",
        inputSchema: obj({
            id: str("The order's Shopify gid from repeat_orders, e.g. 'gid://shopify/Order/123'"),
            outcome: str("Result", { enum: ["ok", "cancel", "no_answer", "reopen"] }),
            note: str("Optional, max 300 chars. No phone numbers or addresses."),
        }, ["id", "outcome"]),
        annotations: { destructiveHint: false },
        async run(a, who) {
            need(String(a.id).startsWith("gid://shopify/Order/"), "id must be a Shopify order gid");
            need(["ok", "cancel", "no_answer", "reopen"].includes(a.outcome), "bad outcome");
            const [order] = await db.select("orders", { eq: { id: a.id } });
            need(order, `no order ${a.id}`);
            await db.upsert("order_checks", [{
                    id: a.id, name: order.name || null, outcome: a.outcome === "reopen" ? null : a.outcome,
                    note: String(a.note || "").slice(0, 300) || null, at: new Date().toISOString(), role: `mcp:${who}`,
                }], "id");
            await audit(who, "repeat_check_record", "order_checks", { id: a.id, name: order.name, outcome: a.outcome });
            return { ok: true, order: order.name, outcome: a.outcome };
        },
    },
    {
        name: "boxes_record",
        description: "Record shipping boxes (the Inventory page form): kind 'receipt' = boxes delivered (adds to the total), kind 'count' = a warehouse count (resets the total; the boxes still owed to orders waiting to be packed are stored with it so they are not counted twice). Logged.",
        inputSchema: obj({
            kind: str("receipt or count", { enum: ["receipt", "count"] }),
            small: int("Small boxes (1 jar)"),
            large: int("Big boxes (2-3 jars)"),
            supplier: str("Optional supplier"),
            note: str("Optional note"),
        }, ["kind"]),
        annotations: { destructiveHint: false },
        async run(a, who) {
            const n = (x: unknown) => Math.max(0, Math.round(Number(x || 0)));
            const small = n(a.small), large = n(a.large);
            need(a.kind === "count" || small || large, "a receipt needs small or large boxes");
            const row: Record<string, unknown> = {
                at: new Date().toISOString(), kind: a.kind, small, large, pending_small: 0, pending_large: 0,
                supplier: String(a.supplier || "").slice(0, 80) || null, note: String(a.note || "").slice(0, 200) || null,
            };
            if (a.kind === "count") {
                const p = pendingBoxes(await safeSelect("orders", { order: "created_at.desc", limit: 5000 })) as {
                    small: number;
                    large: number;
                };
                row.pending_small = p.small;
                row.pending_large = p.large;
            }
            const [saved] = await db.insert("box_ledger", row);
            await audit(who, "boxes_record", "box_ledger", { kind: a.kind, small, large });
            return { ok: true, entry: saved };
        },
    },
    {
        name: "sync_now",
        description: "Pull fresh data now, the same as the ↻ Refresh button: Shopify orders + eushipments courier and stock, and Meta spend unless meta=false. Takes 10-30 s. If a run finished in the last 60 s, that run is returned instead. The server already syncs orders every 30 min (07-23 Sofia) and Meta at 8/13/20, so only call it when you need numbers fresher than last_sync.",
        inputSchema: obj({ meta: { type: "boolean", description: "Also pull Meta (default true; Meta is rate-limited, use sparingly)" } }),
        annotations: { destructiveHint: false },
        async run(a, who) {
            const last = readSyncStatus();
            if (last?.ok && Date.now() - Date.parse(last.at) < 60000)
                return { ...last, cached: true };
            const status = await runSync("manual", { meta: a.meta !== false });
            await audit(who, "sync_now", "sync", { ok: status.ok, meta: a.meta !== false });
            return status;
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
