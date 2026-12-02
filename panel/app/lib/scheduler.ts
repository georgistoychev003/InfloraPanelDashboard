const TZ = "Europe/Sofia";
function sofiaClock(d = new Date()) {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })
        .formatToParts(d).filter((x) => x.type !== "literal").map((x) => [x.type, Number(x.value)]));
    return p.hour * 3600 + p.minute * 60 + p.second;
}
export function msUntilNext(hours: number[], now = new Date()) {
    const s = sofiaClock(now);
    const slots = [...hours].sort((a, b) => a - b).map((h) => h * 3600);
    const next = slots.find((x) => x > s + 30) ?? slots[0] + 86400;
    return (next - s) * 1000;
}
export function startScheduler() {
    const g = globalThis as unknown as {
        __inflSched?: boolean;
    };
    if (g.__inflSched)
        return;
    g.__inflSched = true;
    const hours = (process.env.SYNC_HOURS || "8,13,20").split(",").map((h) => Number(h.trim())).filter((h) => h >= 0 && h < 24);
    const base = `http://127.0.0.1:${process.env.PORT || 3000}`;
    const tick = async () => {
        try {
            const r = await fetch(`${base}/api/refresh`, { method: "POST", headers: { "x-ingest-key": process.env.INGEST_KEY || "" } });
            console.log(`[scheduler] sync -> HTTP ${r.status}`);
        }
        catch (e) {
            console.error(`[scheduler] sync failed: ${(e as Error).message}`);
        }
        plan();
    };
    const plan = () => {
        const ms = msUntilNext(hours);
        console.log(`[scheduler] next sync in ${Math.round(ms / 60000)} min (Sofia hours ${hours.join(", ")})`);
        setTimeout(tick, ms);
    };
    plan();
}
