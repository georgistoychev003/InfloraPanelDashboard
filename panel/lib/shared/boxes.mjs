export const BOX_LABEL = { small: 'Small box (1 jar)', large: 'Big box (2-3 jars)' };
export function boxesFor(jars) {
    const j = Math.max(0, Math.floor(Number(jars) || 0));
    if (j === 1)
        return { small: 1, large: 0 };
    let large = Math.floor(j / 3), small = 0;
    const rest = j % 3;
    if (rest === 2)
        large++;
    else if (rest === 1 && j > 1)
        small++;
    return { small, large };
}
const live = (o) => !o.cancelled_at && (o.jars || 0) > 0;
const packed = (o) => ['fulfilled', 'partially_fulfilled', 'partially fulfilled'].includes(String(o.fulfillment_status || '').toLowerCase());
export function pendingBoxes(orders) {
    const out = { small: 0, large: 0 };
    for (const o of orders)
        if (live(o) && !packed(o)) {
            const b = boxesFor(o.jars);
            out.small += b.small;
            out.large += b.large;
        }
    return out;
}
export function boxPace(orders, today = new Date(), days = 7) {
    const t0 = new Date(today);
    t0.setUTCHours(0, 0, 0, 0);
    const from = t0.getTime() - days * 864e5;
    const sum = { small: 0, large: 0 };
    for (const o of orders) {
        if (!live(o))
            continue;
        const t = new Date(o.created_at).getTime();
        if (t >= from && t < t0.getTime()) {
            const b = boxesFor(o.jars);
            sum.small += b.small;
            sum.large += b.large;
        }
    }
    return { small: sum.small / days, large: sum.large / days };
}
export function boxStock({ ledger = [], orders = [], now = new Date(), leadDays = 3, safetyDays = 7, coverDays = 30 }) {
    const rows = [...ledger].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : (a.id || 0) - (b.id || 0)));
    let start = -1;
    rows.forEach((r, i) => { if (r.kind === 'count')
        start = i; });
    const count = start >= 0 ? rows[start] : null;
    const since = count ? count.at : null;
    const left = {
        small: count ? (count.small || 0) - (count.pending_small || 0) : 0,
        large: count ? (count.large || 0) - (count.pending_large || 0) : 0,
    };
    const received = { small: 0, large: 0 };
    for (const r of rows.slice(start + 1))
        if (r.kind === 'receipt') {
            received.small += r.small || 0;
            received.large += r.large || 0;
        }
    const used = { small: 0, large: 0 };
    for (const o of orders) {
        if (!live(o) || (since && o.created_at <= since))
            continue;
        const b = boxesFor(o.jars);
        used.small += b.small;
        used.large += b.large;
    }
    const pace = boxPace(orders, now);
    const pending = pendingBoxes(orders);
    const day = (n) => new Date(now.getTime() + n * 864e5).toISOString().slice(0, 10);
    const per = (k) => {
        const n = left[k] + received[k] - used[k];
        const p = pace[k];
        const reorderAt = p * (leadDays + safetyDays);
        const daysLeft = p > 0 ? n / p : null;
        const orderInDays = p > 0 ? (n - reorderAt) / p : null;
        return {
            left: n, pace: p, daysLeft, pending: pending[k], received: received[k], used: used[k],
            runsOut: daysLeft == null ? null : day(Math.max(0, daysLeft)),
            orderNow: orderInDays != null && orderInDays <= 0,
            orderBy: orderInDays == null ? null : day(Math.max(0, orderInDays)),
            suggest: p > 0 ? Math.ceil((p * coverDays) / 50) * 50 : 0,
        };
    };
    return { counted: !!count, since, leadDays, safetyDays, coverDays, small: per('small'), large: per('large') };
}
