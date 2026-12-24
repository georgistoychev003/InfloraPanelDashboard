const EARLY = new Set(['Information received', 'Awaiting pickup']);
const DAY = 864e5;
const REORDER_DAYS = 7;
const ts = (s) => (s ? Date.parse(String(s).replace(' ', 'T')) : NaN);
function groupByPerson(orders) {
    const parent = new Map();
    const find = (x) => { while (parent.get(x) !== x) {
        parent.set(x, parent.get(parent.get(x)));
        x = parent.get(x);
    } return x; };
    const join = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb)
        parent.set(ra, rb); };
    for (const o of orders) {
        const node = `o:${o.id}`;
        parent.set(node, node);
        for (const k of [o.phone && `p:${o.phone}`, o.email && `e:${o.email}`, o.customer_id && `c:${o.customer_id}`]) {
            if (!k)
                continue;
            if (!parent.has(k))
                parent.set(k, k);
            join(node, k);
        }
    }
    const groups = new Map();
    for (const o of orders) {
        const r = find(`o:${o.id}`);
        if (!groups.has(r))
            groups.set(r, []);
        groups.get(r).push(o);
    }
    return [...groups.values()];
}
const COURIER_WORDS = [
    { re: /^(Information received|Awaiting pickup)$/, text: 'At the warehouse, not packed yet (can still be stopped)', tone: 'good', stop: true },
    { re: /^(Packed|Warehouse)/, text: 'Packed at the warehouse', tone: 'warn', stop: false },
    { re: /^(Picked up|In transit|Scanned Waybill|Loaded hub|Redirected)/, text: 'With the courier, travelling', tone: 'warn', stop: false },
    { re: /^On delivery$/, text: 'Out for delivery to the address', tone: 'warn', stop: false },
    { re: /^In the office$/, text: 'Waiting at the courier office, not picked up yet', tone: 'warn', stop: false },
    { re: /^Unsuccessful delivery attempt$/, text: 'Courier could not hand it over (will try again)', tone: 'bad', stop: false },
];
export function parcelStage(o) {
    if (o.cancelled_at)
        return { code: 'cancelled', text: 'Order cancelled', tone: 'muted' };
    if (o.delivery_status === 'delivered')
        return { code: 'delivered', text: o.payment === 'card' ? 'Picked up by the customer' : 'Picked up and paid', tone: 'good' };
    if (o.delivery_status === 'returned' || o.refused)
        return { code: 'refused', text: 'Not picked up, sent back to us', tone: 'bad' };
    if (o.delivery_status === 'other_final')
        return { code: 'other', text: `Closed by the courier (${o.courier_last || 'no reason given'})`, tone: 'muted' };
    if (o.delivery_status === 'not_booked' || !o.courier_last)
        return { code: 'waiting', text: 'Not sent to the warehouse yet', tone: 'good', stoppable: true };
    const hit = COURIER_WORDS.find((w) => w.re.test(o.courier_last));
    if (hit)
        return { code: hit.stop ? 'waiting' : /office/i.test(o.courier_last) ? 'office' : 'shipped', text: hit.text, tone: hit.tone, stoppable: hit.stop };
    return { code: 'shipped', text: `With the courier (${o.courier_last})`, tone: 'warn' };
}
const gapWords = (ms) => {
    const d = Math.floor(ms / DAY);
    if (ms < DAY)
        return ms < 3600e3 ? 'within the hour' : `${Math.round(ms / 3600e3)} hours later`;
    return d === 1 ? 'a day later' : `${d} days later`;
};
function reasonFor(order, prev) {
    const p = prev[0];
    const gap = gapWords(Date.parse(order.created_at) - Date.parse(p.created_at));
    if (prev.some((x) => x.delivery_status === 'returned' || x.refused)) {
        const r = prev.find((x) => x.delivery_status === 'returned' || x.refused);
        return { code: 'refused_before', tone: 'no', text: `Did not pick up ${r.name} (it was sent back to us), then ordered again${r === p ? ` ${gap}` : ''}.` };
    }
    if (p.cancelled_at)
        return { code: 'cancelled_before', tone: 'mid', text: `Their previous order ${p.name} was cancelled; ordered again ${gap}.` };
    if (p.delivery_status === 'delivered') {
        const after = (Date.parse(order.created_at) - ts(p.courier_at)) / DAY;
        const when = Number.isNaN(after) ? '' : after < 1 ? ' the same day' : after < 2 ? ' the next day' : ` ${Math.floor(after)} days later`;
        return { code: 'delivered_before', tone: after < 3 ? 'no' : 'mid', text: `Picked up ${p.name}${p.payment === 'card' ? ' (paid by card)' : ' and paid'}, then ordered again${when}. Check it is a real reorder, not a mistake.` };
    }
    if (p.delivery_status === 'other_final')
        return { code: 'closed_before', tone: 'mid', text: `Previous parcel ${p.name} ended as "${p.courier_last || 'closed'}"; ordered again ${gap}.` };
    const where = parcelStage(p).code === 'office' ? 'is waiting at the courier office, not picked up yet' : 'has not reached the customer yet';
    return { code: 'open_before', tone: 'no', text: `Ordered again ${gap} while ${p.name} ${where}. Likely a duplicate.` };
}
export function findRepeats(orders, checks = []) {
    const byCheck = new Map(checks.map((c) => [String(c.id), c]));
    const out = [];
    for (const group of groupByPerson(orders)) {
        if (group.length < 2)
            continue;
        const sorted = group.slice().sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
        sorted.forEach((o, i) => {
            if (i === 0 || o.payment !== 'cod' || o.cancelled_at)
                return;
            const previous = sorted.slice(0, i).reverse();
            const p = previous[0];
            if (p.delivery_status === 'delivered' && !previous.some((x) => x.delivery_status === 'returned' || x.refused)
                && (Date.parse(o.created_at) - ts(p.courier_at)) / DAY >= REORDER_DAYS)
                return;
            const check = byCheck.get(String(o.id)) || null;
            const stage = parcelStage(o);
            const undecided = !check?.outcome || check.outcome === 'no_answer';
            out.push({ order: o, previous, reason: reasonFor(o, previous), stage, check, open: undecided && !!stage.stoppable, missed: undecided && !stage.stoppable });
        });
    }
    return out.sort((a, b) => String(b.order.created_at).localeCompare(String(a.order.created_at)));
}
