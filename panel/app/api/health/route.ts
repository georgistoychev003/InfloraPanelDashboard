import path from "node:path";
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { DATA_DIR, usesSupabase } from "../../lib/data";
import { syncConfig } from "../../lib/sync";
export const dynamic = "force-dynamic";
export function GET() {
    if (usesSupabase)
        return Response.json({ ok: true, store: "supabase", at: new Date().toISOString() });
    try {
        mkdirSync(DATA_DIR, { recursive: true });
        const f = path.join(DATA_DIR, `.health-${process.pid}`);
        writeFileSync(f, "ok");
        const back = readFileSync(f, "utf8");
        unlinkSync(f);
        if (back !== "ok")
            throw new Error("read-back mismatch");
        return Response.json({ ok: true, store: "files", dir: DATA_DIR, sync: syncConfig(), at: new Date().toISOString() });
    }
    catch (e) {
        return Response.json({ ok: false, store: "files", dir: DATA_DIR, error: (e as Error).message }, { status: 503 });
    }
}
