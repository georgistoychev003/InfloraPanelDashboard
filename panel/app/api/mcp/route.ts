import "server-only";
import { serveMcp } from "../../lib/mcp-server";
export const dynamic = "force-dynamic";
export function POST(req: Request) {
    const auth = req.headers.get("authorization") || "";
    return serveMcp(req, auth.startsWith("Bearer ") ? auth.slice(7) : "");
}
export function GET() { return new Response(null, { status: 405, headers: { Allow: "POST" } }); }
export function DELETE() { return new Response(null, { status: 405, headers: { Allow: "POST" } }); }
