import "server-only";
import path from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { DATA_DIR } from "../../../../../lib/data";
export const dynamic = "force-dynamic";
export async function GET(_req: Request, ctx: {
    params: Promise<{
        slug: string;
    }>;
}) {
    const { slug } = await ctx.params;
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(slug))
        return new Response("bad slug", { status: 400 });
    const file = path.join(DATA_DIR, "account_map", "img", `${slug}.jpg`);
    if (!existsSync(file))
        return new Response("not found", { status: 404 });
    return new Response(readFileSync(file), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=86400" } });
}
