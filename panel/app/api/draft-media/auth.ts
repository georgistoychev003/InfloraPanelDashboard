import "server-only";
import { cookies } from "next/headers";
import { SESSION_COOKIE, verifySessionToken } from "../../lib/session";
import { whoIs } from "../../lib/mcp-server";
export async function mediaAuth(req: Request): Promise<string | null> {
    const bearer = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    if (bearer)
        return whoIs(bearer);
    const c = await verifySessionToken((await cookies()).get(SESSION_COOKIE)?.value, process.env.SESSION_SECRET);
    return c?.role === "exec" ? "panel" : null;
}
