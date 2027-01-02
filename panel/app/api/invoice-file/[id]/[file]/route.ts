import "server-only";
import { createReadStream, existsSync, statSync } from "node:fs";
import { Readable } from "node:stream";
import { mediaAuth } from "../../../draft-media/auth";
import { getRow, invoiceFilePath, invoiceMime } from "../../../../lib/invoices";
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
    if (!/^\d{1,9}$/.test(id) || !/^[a-f0-9]{64}\.[a-z0-9]{2,5}$/.test(file))
        return new Response("bad path", { status: 400 });
    const row = await getRow(Number(id));
    const f = row?.files?.find((x: any) => x.file === file);
    const p = invoiceFilePath(Number(id), file);
    if (!f || !existsSync(p))
        return new Response("not found", { status: 404 });
    const name = String(f.name || file);
    const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "");
    const inline = new URL(req.url).searchParams.get("download") ? "attachment" : "inline";
    return new Response(Readable.toWeb(createReadStream(p)) as any, {
        headers: {
            "Content-Type": invoiceMime(file), "Content-Length": String(statSync(p).size), "Cache-Control": "private, max-age=3600",
            "Content-Disposition": `${inline}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
            "Content-Security-Policy": "sandbox", "X-Content-Type-Options": "nosniff",
        },
    });
}
