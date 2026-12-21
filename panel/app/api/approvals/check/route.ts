import "server-only";
import { whoIs } from "../../../lib/mcp-server";
import { safeSelect } from "../../../lib/data";
import { db } from "../../../lib/data";
import { audit, fetchCreative, mediaInfo, metaAccount } from "../../../lib/drafts";
import { stagingCheck } from "../../../../lib/shared/approvals.mjs";
export const dynamic = "force-dynamic";
export async function POST(req: Request) {
    const who = whoIs((req.headers.get("authorization") || "").replace(/^Bearer\s+/i, ""));
    if (!who)
        return Response.json({ error: "unauthorized" }, { status: 401 });
    const body = await req.json().catch(() => null) as {
        tool?: string;
        input?: Record<string, unknown>;
    } | null;
    const tool = String(body?.tool || "").replace(/^mcp__[^_]+(?:-[^_]+)*__/, "");
    if (!tool || !body?.input)
        return Response.json({ error: "tool and input required" }, { status: 400 });
    const [drafts, ads] = await Promise.all([safeSelect("ad_drafts"), safeSelect("ads")]);
    let r: any;
    try {
        r = await (stagingCheck as any)(tool, body.input, { account: metaAccount(), drafts, ads, fetchCreative, mediaInfo });
    }
    catch (e) {
        r = { allow: false, reason: `the check failed: ${(e as Error).message}` };
    }
    if (r.allow && r.draft_id) {
        const d = drafts.find((x: any) => x.id === r.draft_id);
        const staged = { ...(d.staged || {}), by: who, at: d.staged?.at || new Date().toISOString(), last_at: new Date().toISOString(), creative_ids: [...new Set([...(d.staged?.creative_ids || []), ...(r.creative_id ? [r.creative_id] : [])])], ad_ids: d.staged?.ad_ids || [] };
        await db.upsert("ad_drafts", [{ ...d, staged, status: r.creative_id ? "staged" : d.status, updated_at: new Date().toISOString() }], "id");
    }
    await audit(`mcp:${who}`, r.allow ? "staging_allowed" : "staging_denied", "ad_drafts", { tool, draft: r.draft_id || null, creative: r.creative_id || null, existing: !!r.existing, reason: String(r.reason || "").slice(0, 300) });
    return Response.json(r);
}
