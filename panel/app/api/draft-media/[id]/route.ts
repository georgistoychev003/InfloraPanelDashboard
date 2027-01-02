import "server-only";
import { getDraft, saveMedia, writeDraft, audit, dropMediaFile } from "../../../lib/drafts";
import { mediaAuth } from "../auth";
export const dynamic = "force-dynamic";
type Ctx = {
    params: Promise<{
        id: string;
    }>;
};
export async function POST(req: Request, { params }: Ctx) {
    const who = await mediaAuth(req);
    if (!who)
        return Response.json({ error: "unauthorized" }, { status: 401 });
    const { id } = await params;
    const d = await getDraft(id);
    if (!d)
        return Response.json({ error: "no such draft" }, { status: 404 });
    const form = await req.formData().catch(() => null);
    const actor = who === "panel" ? `panel:${String(form?.get("by") || "exec").slice(0, 30)}` : who;
    const remove = new URL(req.url).searchParams.get("remove") || String(form?.get("remove") || "");
    let media = [...(d.media || [])];
    if (remove)
        media = media.filter((m: any) => m.file !== remove);
    else {
        const files = (form?.getAll("file") || []).filter((f): f is File => typeof f === "object" && "arrayBuffer" in f && f.size > 0);
        if (!files.length)
            return Response.json({ error: "no file" }, { status: 400 });
        try {
            for (const f of files) {
                const m = saveMedia(id, Buffer.from(await f.arrayBuffer()), f.type, f.name);
                if (!media.some((x: any) => x.sha256 === m.sha256))
                    media.push(m);
            }
        }
        catch (e) {
            return Response.json({ error: (e as Error).message }, { status: 400 });
        }
    }
    try {
        const wants = d.format === "video" ? "video" : "image";
        const ready = !remove && d.status === "draft" && media.some((m: any) => m.kind === wants);
        const saved = await writeDraft(d, ready ? { media, status: "in_review", submitted_at: new Date().toISOString() } : { media }, actor, remove ? "media_removed" : ready ? "media_added_submitted" : "media_added");
        if (remove)
            dropMediaFile(id, remove, saved.media || []);
        await audit(actor.startsWith("panel:") ? actor : `mcp:${actor}`, remove ? "draft_media_removed" : "draft_media_added", "ad_drafts", { id, files: media.length });
        if (req.headers.get("accept")?.includes("text/html"))
            return new Response(null, { status: 303, headers: { Location: `/review#${id}` } });
        return Response.json({ ok: true, id, status: saved.status, media: saved.media.length });
    }
    catch (e) {
        return Response.json({ error: (e as Error).message }, { status: 409 });
    }
}
