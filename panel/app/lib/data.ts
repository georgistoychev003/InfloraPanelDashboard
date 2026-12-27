import "server-only";
import path from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { createDb } from "../../lib/shared/db.mjs";
export const ROOT = process.env.INFLORA_ROOT || path.resolve(process.cwd(), "..");
export const db = createDb({ root: ROOT });
export const DATA_DIR = process.env.INFLORA_DATA_DIR || path.join(ROOT, ".data", "db");
export const usesSupabase = !!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) && process.env.DB_DRIVER !== "local";
export function economicsInputs() {
    const hosted = path.join(DATA_DIR, "economics_inputs.json");
    const file = existsSync(hosted) ? hosted : path.join(ROOT, "ops/economics/inputs.json");
    if (!existsSync(file))
        throw new Error("Unit economics not uploaded yet: run tools/panel-push.mjs");
    return JSON.parse(readFileSync(file, "utf8"));
}
export async function safeSelect(table: string, opts: Record<string, unknown> = {}): Promise<any[]> {
    try {
        return await db.select(table, opts);
    }
    catch (e) {
        console.error(`[data] ${table}:`, (e as Error).message);
        return [];
    }
}
export const META_TZ = process.env.META_ACCOUNT_TZ || "America/Los_Angeles";
export const metaDay = (d: Date = new Date()) => d.toLocaleDateString("sv-SE", { timeZone: META_TZ });
export const eur = (x: number | null | undefined, d = 2) => x == null || Number.isNaN(x) ? "–" : `${x.toFixed(d).replace(".", ",")} €`;
export const num = (x: number | null | undefined, d = 2) => x == null || Number.isNaN(x) ? "–" : x.toFixed(d).replace(".", ",");
export const pct = (x: number | null | undefined, d = 0) => x == null || Number.isNaN(x) ? "–" : `${(x * 100).toFixed(d).replace(".", ",")}%`;
