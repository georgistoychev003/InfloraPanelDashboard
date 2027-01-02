import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "./app/lib/session";
const PUBLIC_PATHS = new Set(["/login", "/api/login", "/api/health"]);
const KEY_GATED = new Set(["/api/ingest", "/api/mcp", "/api/approvals/check"]);
const SESSION_OR_KEY = new Set(["/api/refresh"]);
const EXEC_PREFIXES = ["/economics", "/split", "/tests", "/brain", "/map", "/winners", "/leaderboard", "/review", "/tasks", "/invoices", "/api/exec"];
const underExec = (p: string) => EXEC_PREFIXES.some((x) => p === x || p.startsWith(x + "/"));
export async function middleware(req: NextRequest) {
    const { pathname } = req.nextUrl;
    if (PUBLIC_PATHS.has(pathname) || KEY_GATED.has(pathname))
        return NextResponse.next();
    if (pathname.startsWith("/api/mcp/") || pathname.startsWith("/.well-known/"))
        return NextResponse.next();
    if (SESSION_OR_KEY.has(pathname) && req.headers.get("x-ingest-key"))
        return NextResponse.next();
    const claims = await verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value, process.env.SESSION_SECRET);
    if (claims) {
        if (underExec(pathname) && claims.role !== "exec") {
            if (pathname.startsWith("/api/"))
                return NextResponse.json({ error: "forbidden" }, { status: 403 });
            const home = req.nextUrl.clone();
            home.pathname = "/";
            home.search = "";
            return NextResponse.redirect(home);
        }
        return NextResponse.next();
    }
    if (pathname.startsWith("/api/"))
        return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
}
export const config = {
    matcher: ["/((?!_next/static|_next/image|_next/data|favicon.ico|api/draft-media|api/invoice-file|api/ingest|.*\\.(?:png|jpg|jpeg|svg|ico|webp)$).*)"],
};
