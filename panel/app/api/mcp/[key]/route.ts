import "server-only";
import { serveMcp } from "../../../lib/mcp-server";
export const dynamic = "force-dynamic";
type Ctx = {
    params: Promise<{
        key: string;
    }>;
};
export async function POST(req: Request, { params }: Ctx) {
    const { key } = await params;
    return serveMcp(req, decodeURIComponent(key || ""), { bearerHint: false });
}
export function GET() { return new Response(null, { status: 405, headers: { Allow: "POST" } }); }
export function DELETE() { return new Response(null, { status: 405, headers: { Allow: "POST" } }); }
