import "server-only";
import path from "node:path";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { ROOT } from "./data";
export const SUPPORT_DIR = process.env.SUPPORT_DIR || path.resolve(ROOT, "support");
export const REVIEW_URL = process.env.SUPPORT_REVIEW_URL || "http://localhost:3210";
const jsonl = (f: string) => existsSync(f) ? readFileSync(f, "utf8").split("\n").filter(Boolean).flatMap((l) => { try {
    return [JSON.parse(l)];
}
catch {
    return [];
} }) : [];
const NEVER = new Set(["medical", "refund", "cancel", "complaint", "business"]);
export function loadSupport() {
    if (!existsSync(SUPPORT_DIR))
        return null;
    const q = existsSync(path.join(SUPPORT_DIR, "queue.json"))
        ? JSON.parse(readFileSync(path.join(SUPPORT_DIR, "queue.json"), "utf8"))
        : { updated: null, items: [] };
    const logDir = path.join(SUPPORT_DIR, "log");
    const log = existsSync(logDir)
        ? readdirSync(logDir).filter((f) => f.endsWith(".jsonl")).sort().flatMap((f) => jsonl(path.join(logDir, f)))
        : [];
    const corrections = jsonl(path.join(SUPPORT_DIR, "corrections.jsonl"));
    const items: any[] = q.items || [];
    const since14 = Date.now() - 14 * 864e5;
    const cats: Record<string, {
        decided: number;
        clean: number;
        edited: number;
        rejected: number;
        sent: number;
        skipped: number;
        recent: string[];
    }> = {};
    const cat = (c: string) => (cats[c || "-"] ??= { decided: 0, clean: 0, edited: 0, rejected: 0, sent: 0, skipped: 0, recent: [] });
    for (const r of log) {
        const c = cat(r.category);
        c.decided++;
        r.edited ? c.edited++ : c.clean++;
        if (r.status === "sent")
            c.sent++;
        else if (r.status === "skipped")
            c.skipped++;
        c.recent.push(r.edited ? "E" : "C");
    }
    for (const x of corrections)
        if (x.kind === "reject") {
            const c = cat(x.category);
            c.rejected++;
            c.recent.push("R");
        }
    const autonomy = Object.entries(cats).map(([category, c]) => {
        const rate = c.decided ? c.clean / (c.decided + c.rejected) : 0;
        const recentCorr = corrections.some((x) => x.category === category && Date.parse(x.date) >= since14);
        const met = c.decided >= 20 && rate >= 0.9 && !c.recent.slice(-10).includes("R") && !recentCorr;
        return { category, ...c, rate, gate: NEVER.has(category) ? "never" : met ? "met" : "open", need: Math.max(0, 20 - c.decided), recentCorr };
    }).sort((a, b) => b.decided - a.decided);
    const day = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Europe/Sofia" }) : "");
    const byDay: Record<string, {
        in: number;
        sent: number;
        skipped: number;
    }> = {};
    for (const r of log) {
        const d = day(r.decided_at || r.pulled_at);
        if (!d)
            continue;
        const b = (byDay[d] ??= { in: 0, sent: 0, skipped: 0 });
        b.in++;
        if (r.status === "sent")
            b.sent++;
        else if (r.status === "skipped")
            b.skipped++;
    }
    const responseH = log.filter((r) => r.sent_at && r.created_time)
        .map((r) => (Date.parse(r.sent_at) - Date.parse(String(r.created_time).replace("+0000", "Z"))) / 36e5)
        .filter((h) => h >= 0).sort((a, b) => a - b);
    const median = responseH.length ? responseH[Math.floor(responseH.length / 2)] : null;
    return {
        updated: q.updated as string | null,
        open: items,
        waiting: items.filter((i) => ["new", "drafted"].includes(i.status)),
        approved: items.filter((i) => i.status === "approved"),
        errors: items.filter((i) => i.status === "error" || i.error),
        log: log.sort((a, b) => String(b.decided_at || b.pulled_at).localeCompare(String(a.decided_at || a.pulled_at))),
        corrections, autonomy, byDay, medianResponseH: median,
    };
}
