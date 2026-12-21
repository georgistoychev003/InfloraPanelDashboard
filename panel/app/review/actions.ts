"use server";
import { revalidatePath } from "next/cache";
import { db } from "../lib/data";
import { sessionClaims } from "../lib/auth";
import { approvers, audit, getDraft } from "../lib/drafts";
import { contentHash, DECISIONS, draftAds } from "../../lib/shared/approvals.mjs";
export type ReviewState = {
    ok?: string;
    error?: string;
} | null;
export async function reviewDraft(_prev: ReviewState, form: FormData): Promise<ReviewState> {
    const claims = await sessionClaims();
    if (claims?.role !== "exec")
        return { error: "Log in first." };
    const id = String(form.get("id") || ""), by = String(form.get("by") || ""), decision = String(form.get("decision") || "");
    const note = String(form.get("note") || "").trim().slice(0, 2000), hash = String(form.get("hash") || "");
    if (!approvers().includes(by))
        return { error: "Choose who you are first." };
    if (!(DECISIONS as string[]).includes(decision))
        return { error: "Bad request." };
    const d = await getDraft(id);
    if (!d)
        return { error: `No draft ${id}.` };
    if (d.status !== "in_review")
        return { error: `${id} is ${d.status.replace("_", " ")} now. Reload the page.` };
    if (hash !== (contentHash as any)(d))
        return { error: "This ad changed while you were reading it. Reload and read it again." };
    let watched: Record<string, number> = {}, meta: Record<string, any> = {};
    try {
        watched = JSON.parse(String(form.get("watched") || "{}"));
        meta = JSON.parse(String(form.get("meta") || "{}"));
    }
    catch { }
    const videos = (d.media || []).filter((m: any) => m.kind === "video");
    if (decision === "approve") {
        if (form.get("read") !== "1")
            return { error: "Read the copy to the end first." };
        const short = videos.filter((m: any) => !(Number(watched[m.file]) >= 0.9));
        if (short.length)
            return { error: `Watch the video to the end first (${short.length} not watched).` };
        if (!(d.media || []).length)
            return { error: "This draft has no image or video yet." };
    }
    else if (!note)
        return { error: decision === "reject" ? "Say why it is rejected." : "Say what to change." };
    const at = new Date().toISOString();
    const review = { by, at, decision, note: note || null, content_hash: hash, read: form.get("read") === "1", watched };
    const media = (d.media || []).map((m: any) => {
        const x = meta[m.file] || {};
        return { ...m, ...(x.duration ? { duration: Math.round(Number(x.duration) * 100) / 100 } : {}), ...(x.width ? { width: Number(x.width), height: Number(x.height) } : {}) };
    });
    const status = decision === "approve" ? "approved" : decision === "changes" ? "changes_requested" : "rejected";
    await db.upsert("ad_drafts", [{ ...d, media, review, reviews: [...(d.reviews || []), review], status, updated_at: at }], "id");
    await audit(`panel:${by}`, "draft_review", "ad_drafts", { id, decision, note: note ? note.slice(0, 200) : null });
    revalidatePath("/review");
    revalidatePath("/tests");
    return { ok: decision === "approve" ? `${id} approved. The operator's Claude Code can stage it now.` : decision === "changes" ? `${id} sent back with your note.` : `${id} rejected.` };
}
export async function setMaker(form: FormData): Promise<void> {
    const claims = await sessionClaims();
    if (claims?.role !== "exec")
        return;
    const id = String(form.get("id") || ""), made_by = String(form.get("made_by") || "");
    if (!approvers().includes(made_by))
        return;
    const d = await getDraft(id);
    if (!d || (d.made_by || d.created_by) === made_by)
        return;
    const at = new Date().toISOString();
    await db.upsert("ad_drafts", [{ ...d, made_by, history: [...(d.history || []), { at, by: "panel", action: "made_by", from: d.made_by || d.created_by, to: made_by }], updated_at: at }], "id");
    const ads = await db.select("ads");
    const cids = new Set((draftAds as any)(d, ads).map((a: any) => String(a.creative_id)).filter(Boolean));
    for (const cid of cids)
        await db.update("ads", { creative_id: cid }, { made_by });
    await audit("panel", "draft_made_by", "ad_drafts", { id, made_by, creatives: cids.size });
    revalidatePath("/review");
    revalidatePath("/tests");
    revalidatePath("/winners");
}
