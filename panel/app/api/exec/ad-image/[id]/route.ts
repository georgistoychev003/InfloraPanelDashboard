import "server-only";
export const dynamic = "force-dynamic";
type Ctx = {
    params: Promise<{
        id: string;
    }>;
};
const CACHE = new Map<string, {
    at: number;
    type: string;
    buf: Buffer;
}>();
const TTL = 6 * 3600e3;
export async function GET(req: Request, { params }: Ctx) {
    const { id } = await params;
    if (!/^\d{5,25}$/.test(id))
        return new Response("bad id", { status: 400 });
    const size = Math.min(Math.max(Number(new URL(req.url).searchParams.get("s")) || 360, 100), 1080);
    const key = `${id}:${size}`, hit = CACHE.get(key);
    const send = (x: {
        type: string;
        buf: Buffer;
    }) => new Response(new Uint8Array(x.buf), { headers: { "Content-Type": x.type, "Cache-Control": "private, max-age=21600" } });
    if (hit && Date.now() - hit.at < TTL)
        return send(hit);
    const token = process.env.META_ADS_TOKEN;
    if (!token)
        return new Response("no META_ADS_TOKEN", { status: 503 });
    const g = await fetch(`https://graph.facebook.com/v21.0/${id}?${new URLSearchParams({ fields: "thumbnail_url", thumbnail_width: String(size), thumbnail_height: String(size), access_token: token })}`).then((r) => r.json()).catch(() => ({}));
    if (!g.thumbnail_url)
        return new Response("no image", { status: 404 });
    const r = await fetch(g.thumbnail_url);
    const type = (r.headers.get("content-type") || "").split(";")[0];
    if (!r.ok || !type.startsWith("image/"))
        return new Response("image fetch failed", { status: 502 });
    const x = { at: Date.now(), type, buf: Buffer.from(await r.arrayBuffer()) };
    if (CACHE.size > 600)
        CACHE.clear();
    CACHE.set(key, x);
    return send(x);
}
