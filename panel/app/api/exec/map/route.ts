import "server-only";
import path from "node:path";
import { existsSync, readFileSync, statSync } from "node:fs";
import { DATA_DIR } from "../../../lib/data";
export const dynamic = "force-dynamic";
export async function GET() {
    const file = path.join(DATA_DIR, "account_map", "index.html");
    if (!existsSync(file)) {
        return new Response("<p style='font-family:sans-serif;padding:24px'>No map uploaded yet.</p>", { headers: { "Content-Type": "text/html; charset=utf-8" } });
    }
    return new Response(readFileSync(file), {
        headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "private, no-store",
            "Content-Security-Policy": "frame-ancestors 'self'",
            "X-Map-Updated": statSync(file).mtime.toISOString(),
        },
    });
}
