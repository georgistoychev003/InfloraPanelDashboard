import "server-only";
import { mediaAuth } from "../draft-media/auth";
import { ensureRow, saveFile, saveRow, dropFile } from "../../lib/invoices";
export const dynamic = "force-dynamic";
export async function POST(req: Request) {
    const who = await mediaAuth(req);
    if (!who)
        return Response.json({ error: "unauthorized" }, { status: 401 });
    const form = await req.formData().catch(() => null);
    if (!form)
        return Response.json({ error: "send multipart form data" }, { status: 400 });
    const actor = who === "panel" ? "panel:exec" : `mcp:${who}`;
    const html = req.headers.get("accept")?.includes("text/html");
    const back = (month: string, id?: number, err?: string) => new Response(null, { status: 303, headers: { Location: `/invoices?m=${month}${err ? `&err=${encodeURIComponent(err)}` : ""}${id ? `#inv-${id}` : ""}` } });
    const month = String(form.get("month") || "");
    try {
        const row = await ensureRow({ id: Number(form.get("id")) || null, month, source_id: form.get("source_id") ? Number(form.get("source_id")) : null }, actor);
        const remove = String(form.get("remove") || "");
        let files = [...(row.files || [])];
        if (remove)
            files = files.filter((f: any) => f.file !== remove);
        else {
            const picked = form.getAll("file").filter((f): f is File => typeof f === "object" && "arrayBuffer" in f && f.size > 0);
            if (!picked.length)
                throw new Error("no file chosen");
            for (const f of picked.slice(0, 20)) {
                const m = saveFile(row.id, Buffer.from(await f.arrayBuffer()), f.type, f.name);
                if (!files.some((x: any) => x.sha256 === m.sha256))
                    files.push(m);
            }
        }
        const saved = await saveRow(row, { files }, actor, remove ? "invoice_file_removed" : "invoice_file_added");
        if (remove)
            dropFile(row.id, remove, files);
        if (html)
            return back(saved.month, saved.id);
        return Response.json({ ok: true, id: saved.id, month: saved.month, status: saved.status, files: saved.files.length });
    }
    catch (e) {
        if (html)
            return back(month || "", undefined, (e as Error).message);
        return Response.json({ error: (e as Error).message }, { status: 400 });
    }
}
