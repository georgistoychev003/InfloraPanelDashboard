import path from "node:path";
import { spawn } from "node:child_process";
import { requireAuth } from "../../../lib/auth";
import { SUPPORT_DIR, REVIEW_URL } from "../../../lib/support";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const REPO = process.env.SUPPORT_REPO || path.resolve(SUPPORT_DIR, "../../..");
const BRAND = "inflora";
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
function startDesk() {
    const port = new URL(REVIEW_URL).port || "3210";
    const p = spawn(process.execPath, [path.join(REPO, "scripts/support/review-server.mjs"), `--brand=${BRAND}`, `--port=${port}`], {
        cwd: REPO, detached: true, stdio: "ignore",
    });
    p.unref();
}
async function desk(pathname: string, init?: RequestInit) {
    for (let attempt = 0; attempt < 6; attempt++) {
        try {
            const r = await fetch(`${REVIEW_URL}${pathname}`, { ...init, cache: "no-store" });
            return Response.json(await r.json(), { status: r.status });
        }
        catch {
            if (attempt === 0)
                startDesk();
            await wait(500);
        }
    }
    return Response.json({ error: "The support desk did not start. Run: node scripts/support/review-server.mjs --brand=inflora" }, { status: 503 });
}
function runPull(): Promise<Response> {
    return new Promise((resolve) => {
        const p = spawn(process.execPath, [path.join(REPO, "scripts/support/pull.mjs"), `--brand=${BRAND}`], { cwd: REPO });
        let out = "";
        p.stdout.on("data", (d) => (out += d));
        p.stderr.on("data", (d) => (out += d));
        const t = setTimeout(() => p.kill(), 180000);
        p.on("close", (code) => { clearTimeout(t); resolve(Response.json({ code, out: out.slice(-4000) }, { status: code === 0 ? 200 : 500 })); });
    });
}
export async function GET(_req: Request, ctx: {
    params: Promise<{
        action: string;
    }>;
}) {
    const denied = await requireAuth();
    if (denied)
        return denied;
    const { action } = await ctx.params;
    if (action === "queue")
        return desk("/api/queue");
    return Response.json({ error: "not found" }, { status: 404 });
}
export async function POST(req: Request, ctx: {
    params: Promise<{
        action: string;
    }>;
}) {
    const denied = await requireAuth();
    if (denied)
        return denied;
    const { action } = await ctx.params;
    if (action === "decide")
        return desk("/api/decide", { method: "POST", headers: { "Content-Type": "application/json" }, body: await req.text() });
    if (action === "execute")
        return desk("/api/execute", { method: "POST" });
    if (action === "pull")
        return runPull();
    return Response.json({ error: "not found" }, { status: 404 });
}
