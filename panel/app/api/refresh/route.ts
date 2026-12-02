import { createHash, timingSafeEqual } from "node:crypto";
import { sessionClaims } from "../../lib/auth";
import { readSyncStatus, runSync } from "../../lib/sync";
export const dynamic = "force-dynamic";
const COOLDOWN_MS = 60000;
const keyOk = (req: Request) => {
    const key = process.env.INGEST_KEY, got = req.headers.get("x-ingest-key");
    if (!key || !got)
        return false;
    const h = (x: string) => createHash("sha256").update(x).digest();
    return timingSafeEqual(h(got), h(key));
};
export async function GET() {
    if (!(await sessionClaims()))
        return Response.json({ error: "unauthorized" }, { status: 401 });
    return Response.json(readSyncStatus());
}
export async function POST(req: Request) {
    const machine = keyOk(req);
    if (!machine && !(await sessionClaims()))
        return Response.json({ error: "unauthorized" }, { status: 401 });
    const last = readSyncStatus();
    if (!machine && last?.ok && Date.now() - Date.parse(last.at) < COOLDOWN_MS)
        return Response.json({ ...last, cached: true });
    const meta = new URL(req.url).searchParams.get("scope") !== "stock";
    const status = await runSync(machine ? "schedule" : "manual", { meta });
    return Response.json(status, { status: status.ok ? 200 : 502 });
}
