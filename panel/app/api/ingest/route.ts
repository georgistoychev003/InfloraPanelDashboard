import "server-only";
import path from "node:path";
import { mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { timingSafeEqual, createHash } from "node:crypto";
import { DATA_DIR, usesSupabase } from "../../lib/data";
export const dynamic = "force-dynamic";
const TABLES = new Set([
    "orders", "inventory_snapshots", "ad_account_daily", "ad_account_hourly", "metrics_daily", "experiments",
    "batches", "production_batches", "gate_proposals", "competitors", "swipes", "angles",
    "cod_payouts",
]);
const same = (a: string, b: string) => {
    const h = (x: string) => createHash("sha256").update(x).digest();
    return timingSafeEqual(h(a), h(b));
};
export async function POST(req: Request) {
    const key = process.env.INGEST_KEY;
    if (!key)
        return Response.json({ error: "INGEST_KEY not set on the server" }, { status: 500 });
    if (!same(req.headers.get("x-ingest-key") || "", key))
        return Response.json({ error: "unauthorized" }, { status: 401 });
    if (usesSupabase)
        return Response.json({ error: "server uses Supabase; write there instead" }, { status: 409 });
    const body = await req.json().catch(() => null) as {
        table?: string;
        rows?: any;
    } | null;
    const table = String(body?.table || "");
    if (table === "account_map")
        return saveMap(body?.rows);
    const isDoc = table === "economics_inputs";
    if (!TABLES.has(table) && !isDoc)
        return Response.json({ error: `unknown table '${table}'` }, { status: 400 });
    if (isDoc ? !body?.rows || typeof body.rows !== "object" || Array.isArray(body.rows) : !Array.isArray(body?.rows))
        return Response.json({ error: isDoc ? "rows must be the inputs object" : "rows must be an array" }, { status: 400 });
    mkdirSync(DATA_DIR, { recursive: true });
    const file = path.join(DATA_DIR, `${table}.json`), tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(body!.rows));
    renameSync(tmp, file);
    return Response.json({ ok: true, table, rows: Array.isArray(body!.rows) ? body!.rows.length : 1, at: new Date().toISOString() });
}
const SLUG = /^[A-Za-z0-9_-]{1,80}$/;
function saveMap(doc: any) {
    if (!doc || typeof doc.html !== "string" || typeof doc.images !== "object" || Array.isArray(doc.images))
        return Response.json({ error: "rows must be { html, images }" }, { status: 400 });
    const dir = path.join(DATA_DIR, "account_map"), next = `${dir}.${process.pid}.tmp`;
    rmSync(next, { recursive: true, force: true });
    mkdirSync(path.join(next, "img"), { recursive: true });
    let n = 0;
    for (const [slug, b64] of Object.entries(doc.images)) {
        if (!SLUG.test(slug) || typeof b64 !== "string")
            continue;
        writeFileSync(path.join(next, "img", `${slug}.jpg`), Buffer.from(b64, "base64"));
        n++;
    }
    writeFileSync(path.join(next, "index.html"), doc.html);
    rmSync(dir, { recursive: true, force: true });
    renameSync(next, dir);
    return Response.json({ ok: true, table: "account_map", images: n, files: readdirSync(path.join(dir, "img")).length, at: new Date().toISOString() });
}
