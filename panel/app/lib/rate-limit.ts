import "server-only";
interface Bucket {
    fails: number;
    until: number;
}
const WINDOW_MS = 15 * 60000;
const MAX_FAILS = 5;
const LOCK_MS = 15 * 60000;
const GLOBAL_SOFT_LIMIT = 20;
const BASE_DELAY_MS = 400;
const MAX_DELAY_MS = 5000;
const byIp = new Map<string, Bucket>();
let globalFails = 0;
let globalWindowEnd = 0;
function sweep(now: number) {
    if (byIp.size < 500)
        return;
    for (const [k, v] of byIp)
        if (v.until <= now)
            byIp.delete(k);
}
export function clientIp(req: Request): string {
    const xff = req.headers.get("x-forwarded-for");
    if (xff)
        return xff.split(",")[0].trim();
    return req.headers.get("x-real-ip") || "unknown";
}
export interface Throttle {
    allowed: boolean;
    retryAfter: number;
    delayMs: number;
}
export function checkLogin(ip: string): Throttle {
    const now = Date.now();
    const b = byIp.get(ip);
    if (b && b.fails >= MAX_FAILS && b.until > now) {
        return { allowed: false, retryAfter: Math.ceil((b.until - now) / 1000), delayMs: 0 };
    }
    const heat = globalWindowEnd > now ? globalFails : 0;
    const delayMs = heat < GLOBAL_SOFT_LIMIT
        ? BASE_DELAY_MS
        : Math.min(MAX_DELAY_MS, BASE_DELAY_MS * (1 + heat - GLOBAL_SOFT_LIMIT));
    return { allowed: true, retryAfter: 0, delayMs };
}
export function recordFailure(ip: string): void {
    const now = Date.now();
    sweep(now);
    const b = byIp.get(ip);
    if (!b || b.until <= now) {
        byIp.set(ip, { fails: 1, until: now + WINDOW_MS });
    }
    else {
        b.fails++;
        if (b.fails >= MAX_FAILS)
            b.until = now + LOCK_MS;
    }
    if (globalWindowEnd <= now) {
        globalFails = 1;
        globalWindowEnd = now + WINDOW_MS;
    }
    else {
        globalFails++;
    }
}
export function recordSuccess(ip: string): void {
    byIp.delete(ip);
}
