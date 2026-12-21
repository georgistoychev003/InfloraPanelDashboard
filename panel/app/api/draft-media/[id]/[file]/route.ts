import "server-only";
import { createReadStream, existsSync, statSync } from "node:fs";
import { Readable } from "node:stream";
import { mediaPath, mimeOf, getDraft } from "../../../../lib/drafts";
import { mediaAuth } from "../../auth";
export const dynamic = "force-dynamic";
type Ctx = {
    params: Promise<{
        id: string;
        file: string;
    }>;
};
export async function GET(req: Request, { params }: Ctx) {
    if (!(await mediaAuth(req)))
        return Response.json({ error: "unauthorized" }, { status: 401 });
    const { id, file } = await params;
    if (!/^D-\d{4,}$/.test(id) || !/^[a-f0-9]{64}\.[a-z0-9]{2,5}$/.test(file))
        return new Response("bad path", { status: 400 });
    const d = await getDraft(id);
    const m = d?.media?.find((x: any) => x.file === file);
    const p = mediaPath(id, file);
    if (!m || !existsSync(p))
        return new Response("not found", { status: 404 });
    const size = statSync(p).size, type = mimeOf(file);
    const i = (d.media as any[]).indexOf(m);
    const name = `${id}-${i + 1}-${m.sha256.slice(0, 10)}.${m.ext}`;
    const base: Record<string, string> = { "Content-Type": type, "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=3600", "Content-Disposition": `inline; filename="${name}"` };
    const range = req.headers.get("range")?.match(/^bytes=(\d*)-(\d*)$/);
    if (range) {
        let start = range[1] ? Number(range[1]) : size - Number(range[2]);
        let end = range[1] && range[2] ? Number(range[2]) : size - 1;
        if (!range[1])
            end = size - 1;
        start = Math.max(0, start);
        end = Math.min(end, size - 1);
        if (start > end)
            return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
        return new Response(Readable.toWeb(createReadStream(p, { start, end })) as any, { status: 206, headers: { ...base, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) } });
    }
    return new Response(Readable.toWeb(createReadStream(p)) as any, { headers: { ...base, "Content-Length": String(size) } });
}
