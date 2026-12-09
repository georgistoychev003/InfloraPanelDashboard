import "server-only";
import { safeSelect, economicsInputs } from "./data";
import * as shared from "../../lib/shared/daily.mjs";
const { buildDaily, measuredRefusal, sumRows, dayOf } = shared as unknown as {
    buildDaily: (o: Record<string, unknown>) => {
        rows: Day[];
        unit: any;
        fixedPerDay: number;
    };
    measuredRefusal: (orders: any[]) => {
        refused: number;
        final: number;
        finished_rate: number | null;
        cohort: number;
        back: number;
        stuck: number;
        min_age: number;
        rate: number | null;
    };
    sumRows: (rows: Day[]) => Day;
    dayOf: (t: string | number, tz: string) => string;
};
export const TZ = "Europe/Sofia";
export type Day = Record<string, any>;
export async function loadDaily(opts: {
    measured?: boolean;
} = {}) {
    const [orders, account, hourly, inv] = await Promise.all([
        safeSelect("orders", { order: "created_at.asc" }),
        safeSelect("ad_account_daily", { order: "date.asc" }),
        safeSelect("ad_account_hourly"),
        safeSelect("inventory_snapshots", { order: "taken_at.desc", limit: 50 }),
    ]);
    const inputs = economicsInputs();
    const accountTz = account.find((a) => a.timezone)?.timezone || "America/Los_Angeles";
    const refusal = measuredRefusal(orders);
    const built = buildDaily({
        inputs, orders, account, hourly, tz: TZ, accountTz,
        refusal: opts.measured && refusal.rate != null ? refusal.rate : undefined,
    });
    const stockAt = inv[0]?.taken_at ?? null;
    const stock = stockAt ? inv.filter((r) => r.taken_at === stockAt).reduce((s, r) => s + (+r.avail_qty || 0), 0) : null;
    const live = orders.filter((o) => !o.cancelled_at);
    const courier = {
        in_transit: live.filter((o) => o.delivery_status === "in_transit").length,
        at_office: live.filter((o) => o.delivery_status === "in_transit" && o.courier_last === "In the office").length,
        not_booked: live.filter((o) => o.delivery_status === "not_booked").length,
        delivered: live.filter((o) => o.delivery_status === "delivered").length,
        returned: live.filter((o) => o.refused || o.delivery_status === "returned").length,
    };
    const freshness = {
        meta: account.map((a) => a.synced_at).filter(Boolean).sort().at(-1) ?? null,
        shopify: orders.map((o) => o.synced_at).filter(Boolean).sort().at(-1) ?? null,
        stock: stockAt,
    };
    return { ...built, orders: live, refusal, stock, courier, freshness, accountTz };
}
export { sumRows, dayOf };
export const yesterday = () => dayOf(Date.now() - 864e5, TZ);
export const shiftDay = (d: string, k: number) => new Date(Date.parse(`${d}T12:00:00Z`) + k * 864e5).toISOString().slice(0, 10);
export const fmtDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("bg-BG", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
export type Period = "day" | "week" | "month" | "all";
const dow = (d: string) => (new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7;
const monthStart = (d: string) => `${d.slice(0, 7)}-01`;
const monthEnd = (d: string) => { const [y, m] = d.split("-").map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
const addMonths = (d: string, k: number) => { const [y, m] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1 + k, 1)).toISOString().slice(0, 10); };
export function periodRange(p: Period, anchor: string, first: string, last: string) {
    const fmt = (d: string, o: Intl.DateTimeFormatOptions) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });
    let from: string, to: string, label: string, prev: string | null, next: string | null;
    if (p === "day") {
        from = to = anchor;
        label = fmt(anchor, { weekday: "short", day: "numeric", month: "short" });
        prev = shiftDay(anchor, -1);
        next = anchor < last ? shiftDay(anchor, 1) : null;
    }
    else if (p === "week") {
        from = shiftDay(anchor, -dow(anchor));
        to = shiftDay(from, 6);
        label = `${fmt(from, { day: "numeric", month: "short" })} – ${fmt(to, { day: "numeric", month: "short" })}`;
        prev = shiftDay(from, -7);
        next = shiftDay(from, 7) <= last ? shiftDay(from, 7) : null;
    }
    else if (p === "month") {
        from = monthStart(anchor);
        to = monthEnd(anchor);
        label = fmt(anchor, { month: "long", year: "numeric" });
        prev = shiftDay(from, -1);
        next = addMonths(anchor, 1) <= last ? addMonths(anchor, 1) : null;
    }
    else {
        from = first;
        to = last;
        label = "All time";
        prev = next = null;
    }
    const end = to > last ? last : to;
    const days = Math.round((Date.parse(end) - Date.parse(from)) / 864e5) + 1;
    return { from, to: end, label, prev, next, partial: to > last, days };
}
