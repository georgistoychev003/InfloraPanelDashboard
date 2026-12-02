import "server-only";
import path from "node:path";
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { timingSafeEqual, createHash } from "node:crypto";
import { DATA_DIR, usesSupabase } from "../../lib/data";
export const dynamic = "force-dynamic";
const TABLES = new Set([
    "orders", "inventory_snapshots", "ad_account_daily", "ad_account_hourly", "metrics_daily", "experiments",
    "batches", "production_batches", "gate_proposals", "competitors", "swipes", "angles",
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
