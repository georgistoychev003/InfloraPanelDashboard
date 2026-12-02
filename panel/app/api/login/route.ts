import { cookies } from "next/headers";
import { SESSION_COOKIE, SESSION_MAX_AGE, createSessionToken, digestEqual } from "../../lib/session";
import type { Role } from "../../lib/session";
import { clientIp, checkLogin, recordFailure, recordSuccess } from "../../lib/rate-limit";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
export async function POST(req: Request) {
    const secret = process.env.SESSION_SECRET;
    const opsPw = process.env.DASHBOARD_PASSWORD;
    const execPw = process.env.EXEC_PASSWORD;
    if (!secret || !execPw)
        return Response.json({ error: "server not configured" }, { status: 500 });
    if (opsPw && opsPw === execPw)
        return Response.json({ error: "server misconfigured" }, { status: 500 });
    const ip = clientIp(req);
    const gate = checkLogin(ip);
    if (!gate.allowed)
        return Response.json({ error: "Твърде много опити." }, { status: 429, headers: { "Retry-After": String(gate.retryAfter) } });
    const password = String((await req.json().catch(() => ({})))?.password ?? "");
    await wait(gate.delayMs);
    const [okExec, okOps] = await Promise.all([
        digestEqual(password, execPw, secret),
        opsPw ? digestEqual(password, opsPw, secret) : Promise.resolve(false),
    ]);
    const role: Role | null = okExec ? "exec" : okOps ? "ops" : null;
    if (!role) {
        recordFailure(ip);
        return Response.json({ error: "invalid" }, { status: 401 });
    }
    recordSuccess(ip);
    const jar = await cookies();
    jar.set(SESSION_COOKIE, await createSessionToken(secret, role), {
        httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: SESSION_MAX_AGE,
    });
    return Response.json({ ok: true, role });
}
