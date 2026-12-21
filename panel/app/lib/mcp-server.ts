import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { TOOLS, TOOL_MAP } from "./mcp-tools";
const MCP_VERSION = "2025-06-18";
const SUPPORTED = new Set(["2025-06-18", "2025-03-26", "2024-11-05"]);
const INSTRUCTIONS = [
    "Inflora panel: the shared brain for the Inflora (BG) business. Call panel_status first.",
    "Numbers, all from the panel's own modules (never recompute them): daily_numbers (Overview: spend, funnel, orders, clean profit per day), ad_performance (Meta results per ad / ad set / campaign / page / format with name, status, text and thumbnail: which ads win), ad_image (see an ad's actual picture), economics (break-even ROAS, max CPA, tiers, what-ifs), cod_money (cash-on-delivery money), repeat_orders (repeat COD orders to call), inventory_plan (stock, reorder date, batch sizes, boxes), gates_check (kill/scale gates), creative_brain (what each creative variable did), query (any table; panel_status has the column guide).",
    "New ads (rule from 2026-12-21): every new ad goes through the test board and a human approval. Open a test (test_create: hypothesis, angle, kill/scale rule), submit each ad with draft_submit (exact copy, page, link, the image or video file), then a founder reads it in full and watches the video on the panel's /review page and approves, asks for changes or rejects. Fix asked changes with draft_update (drafts_list shows the reviewer's note). Approval is a person's act: a founder on /review, or the operator saying in chat that a founder already read and watched it elsewhere (draft_approve_seen, operator's token only, never on your own judgement). Only the operator's Claude Code stages approved ads in Meta, and it is blocked from staging anything else. tests_list is the board with results per ad.",
    "Actions: sync_now (fresh data), repeat_check_record, boxes_record, rows_upsert / rows_update; anything that spends money or touches ads stays with the operator.",
    "The house rules (test structure, kill rules, break-even, positioning, BG wording, image safety) are knowledge entries with kind 'sop' or 'decision': read them before advising on ads.",
    "Before planning ads, offers or research, call knowledge_search: the other Claude may already have written the answer.",
    "After a decision, a verdict, a competitor move or a learning, write it with knowledge_add (one fact per entry, with its source).",
    "Never write secrets, tokens or customer personal data into knowledge. Prefer rows_upsert over table_replace; every write is logged and replaces are backed up.",
].join(" ");
const h = (x: string) => createHash("sha256").update(x).digest();
export function whoIs(token: string): string | null {
    token = token.trim();
    if (!token)
        return null;
    let who: string | null = null;
    for (const pair of (process.env.MCP_TOKENS || "").split(",")) {
        const i = pair.indexOf(":");
        if (i < 1)
            continue;
        const name = pair.slice(0, i).trim(), secret = pair.slice(i + 1).trim();
        if (secret.length >= 24 && timingSafeEqual(h(token), h(secret)))
            who = name;
    }
    return who;
}
type Rpc = {
    jsonrpc?: string;
    id?: string | number | null;
    method?: string;
    params?: any;
};
const ok = (id: Rpc["id"], result: unknown) => ({ jsonrpc: "2.0", id, result });
const fail = (id: Rpc["id"], code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
async function handle(msg: Rpc, who: string) {
    const { id, method, params } = msg;
    switch (method) {
        case "initialize": {
            const asked = params?.protocolVersion;
            return ok(id, {
                protocolVersion: SUPPORTED.has(asked) ? asked : MCP_VERSION,
                capabilities: { tools: { listChanged: false } },
                serverInfo: { name: "inflora-panel", version: "1.0.0" },
                instructions: INSTRUCTIONS,
            });
        }
        case "ping": return ok(id, {});
        case "tools/list":
            return ok(id, { tools: TOOLS.map(({ name, description, inputSchema, annotations }) => ({ name, description, inputSchema, annotations })) });
        case "tools/call": {
            const tool = TOOL_MAP.get(params?.name);
            if (!tool)
                return fail(id, -32602, `unknown tool '${params?.name}'`);
            try {
                const out: any = await tool.run(params?.arguments || {}, who);
                if (out && Array.isArray(out.__content))
                    return ok(id, { content: out.__content });
                return ok(id, { content: [{ type: "text", text: JSON.stringify(out, null, 1) }] });
            }
            catch (e) {
                return ok(id, { content: [{ type: "text", text: `Error: ${(e as Error).message}` }], isError: true });
            }
        }
        default:
            return fail(id, -32601, `method not found: ${method}`);
    }
}
export async function serveMcp(req: Request, token: string, { bearerHint = true }: {
    bearerHint?: boolean;
} = {}) {
    if (!process.env.MCP_TOKENS)
        return Response.json(fail(null, -32000, "MCP_TOKENS not set on the server"), { status: 500 });
    const who = whoIs(token);
    if (!who)
        return Response.json(fail(null, -32001, "unauthorized"), { status: 401, headers: bearerHint ? { "WWW-Authenticate": "Bearer" } : {} });
    const body = await req.json().catch(() => undefined);
    if (body === undefined)
        return Response.json(fail(null, -32700, "parse error"), { status: 400 });
    const list: Rpc[] = Array.isArray(body) ? body : [body];
    const replies = [];
    for (const m of list) {
        if (m?.id === undefined || m?.id === null)
            continue;
        replies.push(await handle(m, who));
    }
    if (!replies.length)
        return new Response(null, { status: 202 });
    return Response.json(Array.isArray(body) ? replies : replies[0]);
}
