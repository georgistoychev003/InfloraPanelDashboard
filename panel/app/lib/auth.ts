import "server-only";
import { cookies } from "next/headers";
import { SESSION_COOKIE, verifySessionToken, hasRole } from "./session";
import type { SessionClaims } from "./session";
export async function sessionClaims(): Promise<SessionClaims | null> {
    const jar = await cookies();
    return verifySessionToken(jar.get(SESSION_COOKIE)?.value, process.env.SESSION_SECRET);
}
export async function isExec(): Promise<boolean> {
    return hasRole(await sessionClaims(), "exec");
}
export async function requireExec(): Promise<Response | null> {
    const c = await sessionClaims();
    if (!c)
        return Response.json({ error: "unauthorized" }, { status: 401 });
    if (!hasRole(c, "exec"))
        return Response.json({ error: "forbidden" }, { status: 403 });
    return null;
}
export async function requireAuth(): Promise<Response | null> {
    const c = await sessionClaims();
    if (!c)
        return Response.json({ error: "unauthorized" }, { status: 401 });
    return null;
}
