const TZ = "Europe/Sofia";
const DAY = 86400;
function sofiaClock(d = new Date()) {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })
        .formatToParts(d).filter((x) => x.type !== "literal").map((x) => [x.type, Number(x.value)]));
    return p.hour * 3600 + p.minute * 60 + p.second;
}
type Slot = {
    at: number;
    full: boolean;
};
export function slots(hours: number[], everyMin: number, from: number, to: number): Slot[] {
    const map = new Map<number, boolean>();
    if (everyMin > 0)
        for (let t = from * 3600; t <= to * 3600 && t < DAY; t += everyMin * 60)
            map.set(t, false);
    for (const h of hours)
        map.set(h * 3600, true);
    return [...map].map(([at, full]) => ({ at, full })).sort((a, b) => a.at - b.at);
}
export function nextSlot(list: Slot[], now = new Date()) {
    const s = sofiaClock(now);
    const hit = list.find((x) => x.at > s + 30);
    return hit ? { ms: (hit.at - s) * 1000, full: hit.full } : { ms: (list[0].at + DAY - s) * 1000, full: list[0].full };
}
export function startScheduler() {
    const g = globalThis as unknown as {
        __inflSched?: boolean;
    };
    if (g.__inflSched)
        return;
    g.__inflSched = true;
    const hours = (process.env.SYNC_HOURS || "0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23").split(",").map((h) => Number(h.trim())).filter((h) => h >= 0 && h < 24);
    const raw = Number(process.env.STOCK_SYNC_MINUTES ?? 30);
    const every = Number.isFinite(raw) && raw > 0 ? Math.max(5, raw) : 0;
    const [from, to] = (process.env.STOCK_SYNC_WINDOW || "7-23").split("-").map(Number);
    const list = slots(hours, every, Number.isFinite(from) ? from : 7, Number.isFinite(to) ? to : 23);
    if (!list.length)
        return;
    const base = `http://127.0.0.1:${process.env.PORT || 3000}`;
    const tick = async (full: boolean) => {
        try {
            const r = await fetch(`${base}/api/refresh${full ? "" : "?scope=stock"}`, { method: "POST", headers: { "x-ingest-key": process.env.INGEST_KEY || "" } });
            console.log(`[scheduler] ${full ? "full" : "orders"} sync -> HTTP ${r.status}`);
        }
        catch (e) {
            console.error(`[scheduler] sync failed: ${(e as Error).message}`);
        }
        plan();
    };
    const plan = () => {
        const n = nextSlot(list);
        console.log(`[scheduler] next ${n.full ? "full" : "orders"} sync in ${Math.round(n.ms / 60000)} min`);
        setTimeout(() => tick(n.full), n.ms);
    };
    plan();
}
