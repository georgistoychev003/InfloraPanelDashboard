import "server-only";
import path from "node:path";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { db, DATA_DIR, safeSelect } from "./data";
import { contentHash, mediaFileName, nextId, norm } from "../../lib/shared/approvals.mjs";
export const MEDIA_DIR = () => path.join(DATA_DIR, "media");
export const APPROVALS_SINCE = process.env.APPROVALS_SINCE || "2026-12-21T06:08:00Z";
const GRAPH = "https://graph.facebook.com/v21.0";
const MAX_IMAGE = 30 * 1024 * 1024, MAX_VIDEO = 300 * 1024 * 1024;
const TYPES: Record<string, {
    kind: "image" | "video";
    ext: string;
}> = {
    "image/jpeg": { kind: "image", ext: "jpg" }, "image/png": { kind: "image", ext: "png" }, "image/gif": { kind: "image", ext: "gif" }, "image/webp": { kind: "image", ext: "webp" },
    "video/mp4": { kind: "video", ext: "mp4" }, "video/quicktime": { kind: "video", ext: "mov" },
};
const EXT_TYPE: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp", mp4: "video/mp4", mov: "video/quicktime" };
export const mimeOf = (file: string) => EXT_TYPE[file.split(".").pop()!.toLowerCase()] || "application/octet-stream";
export function approvers(): string[] {
    const names = (process.env.MCP_TOKENS || "").split(",").map((p) => p.slice(0, p.indexOf(":")).trim()).filter(Boolean);
    return [...new Set(names)];
}
import { personName } from "../../lib/shared/people.mjs";
export const displayName = (n: string) => (personName as (k: string) => string)(n);
export async function loadDrafts() { return safeSelect("ad_drafts"); }
export async function getDraft(id: string) { return (await safeSelect("ad_drafts")).find((d: any) => d.id === id) || null; }
export async function pages(): Promise<{
    id: string;
    name: string;
}[]> {
    const ads = await safeSelect("ads");
    const m = new Map<string, string>();
    for (const a of ads)
        if (a.page_id && a.page_name)
            m.set(String(a.page_id), a.page_name);
    for (const k of await safeSelect("knowledge")) {
        if (k.status !== "active" || !Array.isArray(k.tags) || !k.tags.includes("ad-page"))
            continue;
        const t = k.tags.find((x: unknown) => String(x).startsWith("page_id:"));
        const id = t ? String(t).slice(8).trim() : "";
        if (/^\d+$/.test(id) && !m.has(id) && String(k.title || "").trim())
            m.set(id, String(k.title).trim());
    }
    return [...m].map(([id, name]) => ({ id, name }));
}
export async function resolvePage(p: string) {
    const list = await pages();
    const q = String(p || "").trim().toLowerCase();
    return list.find((x) => x.id === q) || list.find((x) => x.name.toLowerCase() === q) || list.find((x) => x.name.toLowerCase().includes(q)) || null;
}
export function saveMedia(draftId: string, buf: Buffer, mime: string, original?: string) {
    const t = TYPES[mime.split(";")[0].trim().toLowerCase()];
    if (!t)
        throw new Error(`unsupported file type ${mime}: images jpg/png/gif/webp, videos mp4/mov`);
    if (buf.length > (t.kind === "video" ? MAX_VIDEO : MAX_IMAGE))
        throw new Error(`file too large (${(buf.length / 1048576).toFixed(1)} MB)`);
    const sha256 = createHash("sha256").update(buf).digest("hex");
    const m = { kind: t.kind, ext: t.ext, mime: mime.split(";")[0], bytes: buf.length, sha256, original: original ? String(original).slice(0, 120) : null, added_at: new Date().toISOString() };
    const dir = path.join(MEDIA_DIR(), draftId);
    mkdirSync(dir, { recursive: true });
    const file = `${sha256}.${t.ext}`;
    const dest = path.join(dir, file);
    if (!existsSync(dest) || statSync(dest).size !== buf.length) {
        const tmp = `${dest}.${process.pid}.tmp`;
        try {
            writeFileSync(tmp, buf);
            renameSync(tmp, dest);
        }
        catch (e) {
            rmSync(tmp, { force: true });
            throw (e as any).code === "ENOSPC" ? new Error("the panel's disk is full, the file was not saved") : e;
        }
    }
    return { ...m, file };
}
export const mediaPath = (draftId: string, file: string) => path.join(MEDIA_DIR(), draftId, file);
export function dropMediaDir(draftId: string) { rmSync(path.join(MEDIA_DIR(), draftId), { recursive: true, force: true }); }
export function dropMediaFile(draftId: string, file: string, media: any[]) {
    if (!/^[a-f0-9]{64}\.[a-z0-9]{2,5}$/.test(file) || media.some((m) => m.file === file))
        return;
    rmSync(path.join(MEDIA_DIR(), draftId, file), { force: true });
}
const PRIVATE = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[?::1\]?|.*\.internal$|.*\.railway\.internal$)/i;
export async function fetchMedia(url: string): Promise<{
    buf: Buffer;
    mime: string;
    name: string;
}> {
    let u: URL;
    try {
        u = new URL(url);
    }
    catch {
        throw new Error(`bad url ${url}`);
    }
    if (!/^https?:\/\//i.test(u.href) || PRIVATE.test(u.hostname))
        throw new Error(`url not allowed: ${u.hostname}`);
    const r = await fetch(u, { redirect: "follow", signal: AbortSignal.timeout(120000) });
    if (!r.ok)
        throw new Error(`download failed ${r.status} for ${u.hostname}`);
    let mime = (r.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    const name = decodeURIComponent(u.pathname.split("/").pop() || "file");
    if (!TYPES[mime])
        mime = EXT_TYPE[name.split(".").pop()!.toLowerCase()] || mime;
    const len = Number(r.headers.get("content-length") || 0);
    if (len > MAX_VIDEO)
        throw new Error("file too large");
    return { buf: Buffer.from(await r.arrayBuffer()), mime, name };
}
export const withNames = (d: any) => ({ ...d, media: (d.media || []).map((m: any, i: number) => ({ ...m, upload_name: (mediaFileName as any)(d.id, i, m), url: `/api/draft-media/${d.id}/${m.file}` })) });
const CONTENT = ["name", "page_id", "page_name", "format", "primary_texts", "headlines", "descriptions", "link_url", "media"];
export const textList = (one: unknown, many: unknown) => {
    const xs = Array.isArray(many) && many.length ? many : one != null && one !== "" ? [one] : [];
    return xs.map((x) => norm(x)).filter(Boolean).slice(0, 5);
};
export async function writeDraft(d: any, patch: Record<string, unknown>, who: string, action: string) {
    const next = { ...d, ...patch };
    const changed = CONTENT.some((k) => k in patch && JSON.stringify(patch[k]) !== JSON.stringify(d[k]));
    if (changed && ["staged"].includes(d.status))
        throw new Error(`${d.id} is already staged; its ads are live. Make a new draft for a new version.`);
    if (changed)
        next.content_hash = (contentHash as any)(next);
    if (changed && ["approved", "changes_requested", "rejected"].includes(d.status))
        next.status = "in_review";
    if (changed && d.status === "approved")
        next.review = null;
    next.history = [...(d.history || []), { at: new Date().toISOString(), by: who, action, fields: Object.keys(patch) }].slice(-50);
    next.updated_at = new Date().toISOString();
    const [saved] = await db.upsert("ad_drafts", [next], "id");
    return saved;
}
export async function createDraft(row: Record<string, any>, who: string) {
    const all = await safeSelect("ad_drafts");
    const id = (nextId as any)(all, "D");
    const d: Record<string, any> = { ...row, id, created_by: who, created_at: new Date().toISOString(), media: row.media || [], reviews: [], history: [{ at: new Date().toISOString(), by: who, action: "created" }] };
    d.content_hash = (contentHash as any)(d);
    const [saved] = await db.insert("ad_drafts", d);
    return saved;
}
export async function audit(actor: string, action: string, target: string, detail: Record<string, unknown>) {
    try {
        await db.insert("audit_log", { at: new Date().toISOString(), actor, action, target, detail });
    }
    catch (e) {
        console.error("[drafts] audit failed:", (e as Error).message);
    }
}
const token = () => process.env.META_ADS_TOKEN || "";
export const metaAccount = () => String(process.env.META_AD_ACCOUNT_ID || "").replace(/^act_/, "");
async function graph(p: string, q: Record<string, string>) {
    if (!token())
        throw new Error("META_ADS_TOKEN not set");
    const r = await fetch(`${GRAPH}/${p}?${new URLSearchParams({ ...q, access_token: token() })}`, { signal: AbortSignal.timeout(20000) });
    const j = await r.json().catch(() => ({}));
    if (j.error)
        throw new Error(j.error.message || "Graph error");
    return j;
}
export const fetchCreative = (id: string) => graph(id, { fields: "body,title,object_story_spec,asset_feed_spec,image_hash,video_id,effective_object_story_id,object_story_id,link_url,object_type" });
export async function mediaInfo({ hashes, videos }: {
    hashes: string[];
    videos: string[];
}) {
    const out: {
        images: Record<string, any>;
        videos: Record<string, any>;
    } = { images: {}, videos: {} };
    if (hashes.length) {
        const j = await graph(`act_${metaAccount()}/adimages`, { hashes: JSON.stringify(hashes), fields: "hash,name,width,height" });
        for (const x of j.data || [])
            out.images[x.hash] = x;
    }
    for (const v of videos)
        out.videos[v] = await graph(v, { fields: "title,length" });
    return out;
}
