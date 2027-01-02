import "server-only";
import path from "node:path";
import { existsSync, readFileSync, renameSync, writeFileSync, mkdirSync, statfsSync } from "node:fs";
import { db, DATA_DIR } from "./data";
import * as shared from "../../lib/shared/sync.mjs";
import { draftTagPatches } from "../../lib/shared/approvals.mjs";
const { syncStock, syncMeta, syncMetaAds, metaToken } = shared as unknown as {
    syncStock: (o: Record<string, unknown>) => Promise<{
        orders: number;
        live: number;
        stock: number;
        courier: boolean;
    }>;
    syncMeta: (o: Record<string, unknown>) => Promise<{
        days: number;
        hours: number;
    }>;
    syncMetaAds: (o: Record<string, unknown>) => Promise<{
        adDays: number;
        ads: number;
        newCreatives: number;
    }>;
    metaToken: (env: NodeJS.ProcessEnv) => string | null;
};
export type Step = {
    name: string;
    ok: boolean;
    skipped?: boolean;
    msg: string;
    ms: number;
};
export type SyncStatus = {
    at: string;
    trigger: "schedule" | "manual";
    ok: boolean;
    steps: Step[];
};
const STATUS = () => path.join(DATA_DIR, "sync_status.json");
export const SYNC_HOURS = (process.env.SYNC_HOURS || "0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23").split(",").map((h) => Number(h.trim())).filter((h) => h >= 0 && h < 24);
export const syncConfig = () => ({
    stock: !!(process.env.MYSHOPIFY_DOMAIN_BG && process.env.SHOPIFY_CLIENT_ID_BG && process.env.SHOPIFY_CLIENT_SECRET_BG),
    meta: !!(metaToken(process.env) && process.env.META_AD_ACCOUNT_ID),
    hours: SYNC_HOURS,
});
export function readSyncStatus(): SyncStatus | null {
    try {
        return existsSync(STATUS()) ? JSON.parse(readFileSync(STATUS(), "utf8")) : null;
    }
    catch {
        return null;
    }
}
async function step(name: string, fn: (log: (s: string) => void) => Promise<unknown>): Promise<Step> {
    const t = Date.now(), lines: string[] = [];
    try {
        await fn((s) => lines.push(s));
        return { name, ok: true, msg: lines.join(" · "), ms: Date.now() - t };
    }
    catch (e) {
        return { name, ok: false, msg: (e as Error).message.slice(0, 300), ms: Date.now() - t };
    }
}
let running: Promise<SyncStatus> | null = null;
export function diskUse(): {
    used_mb: number;
    size_mb: number;
    free_mb: number;
    pct: number;
} | null {
    try {
        const f = statfsSync(DATA_DIR), mb = (n: number) => Math.round(n / 1048576 * 10) / 10;
        const size = f.blocks * f.bsize, free = f.bavail * f.bsize;
        return { used_mb: mb(size - free), size_mb: mb(size), free_mb: mb(free), pct: Math.round((1 - free / size) * 100) };
    }
    catch {
        return null;
    }
}
const DISK_WARN_PCT = 90;
export function runSync(trigger: SyncStatus["trigger"], { meta = true, metaDays = 7 }: {
    meta?: boolean;
    metaDays?: number;
} = {}): Promise<SyncStatus> {
    if (running)
        return running;
    running = (async () => {
        const cfg = syncConfig();
        const steps: Step[] = [];
        steps.push(cfg.stock
            ? await step("Shopify + EUShipment", (log) => syncStock({ env: process.env, db, log }))
            : { name: "Shopify + EUShipment", ok: false, skipped: true, msg: "Shopify keys not set on the server", ms: 0 });
        if (meta)
            steps.push(cfg.meta
                ? await step("Meta", (log) => syncMeta({ env: process.env, db, days: metaDays, log }))
                : { name: "Meta", ok: true, skipped: true, msg: "needs META_ADS_TOKEN (ads_read); sent from the laptop for now", ms: 0 });
        if (meta && cfg.meta)
            steps.push(await step("Meta ads", (log) => syncMetaAds({ env: process.env, db, days: metaDays, log })));
        if (meta && cfg.meta)
            steps.push(await step("Draft tags", async (log) => {
                const sel = async (t: string) => { try {
                    return ((await db.select(t)) as Record<string, any>[]) || [];
                }
                catch {
                    return [];
                } };
                const [drafts, ads] = await Promise.all([sel("ad_drafts"), sel("ads")]);
                const patches = (draftTagPatches as any)(drafts, ads) as {
                    creative_id: string;
                    draft: string;
                    patch: Record<string, unknown>;
                }[];
                for (const p of patches)
                    await db.update("ads", { creative_id: p.creative_id }, { ...p.patch, tagged_by: `draft:${p.draft}`, tagged_at: new Date().toISOString() });
                log(`${patches.length} creatives tagged from approved drafts`);
                return { tagged: patches.length };
            }));
        const d = diskUse();
        if (d && d.pct >= DISK_WARN_PCT)
            steps.push({ name: "Disk", ok: false, msg: `the panel's disk is ${d.pct}% full (${d.free_mb} MB free of ${d.size_mb} MB): free space (media_cleanup) or grow the volume`, ms: 0 });
        const status: SyncStatus = { at: new Date().toISOString(), trigger, ok: steps.every((s) => s.ok), steps };
        mkdirSync(DATA_DIR, { recursive: true });
        const tmp = `${STATUS()}.${process.pid}.tmp`;
        writeFileSync(tmp, JSON.stringify(status));
        renameSync(tmp, STATUS());
        console.log(`[sync] ${trigger} ${status.ok ? "ok" : "FAILED"}: ${steps.map((s) => `${s.name} ${s.skipped ? "skipped" : s.ok ? "ok" : "failed"} (${s.msg})`).join(" | ")}`);
        return status;
    })().finally(() => { running = null; });
    return running;
}
