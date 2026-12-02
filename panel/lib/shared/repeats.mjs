const EARLY = new Set(['Information received', 'Awaiting pickup']);
const DAY = 864e5;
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
export function parcelStage(o) {
    if (o.cancelled_at)
        return { code: 'cancelled', text: 'Cancelled', tone: 'muted' };
    if (o.delivery_status === 'delivered')
        return { code: 'delivered', text: 'Delivered', tone: 'good' };
    if (o.delivery_status === 'returned' || o.refused)
        return { code: 'refused', text: 'Refused / came back', tone: 'bad' };
    if (o.delivery_status === 'other_final')
        return { code: 'other', text: o.courier_last || 'Closed', tone: 'muted' };
    if (o.delivery_status === 'in_transit' && !EARLY.has(o.courier_last))
        return { code: 'shipped', text: `Already packed (${o.courier_last || 'on the way'})`, tone: 'warn' };
    return { code: 'waiting', text: o.courier_last ? `Not packed yet (${o.courier_last})` : 'Not sent to the warehouse yet', tone: 'good', stoppable: true };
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
        return { code: 'refused_before', tone: 'no', text: `Refused an earlier parcel (${r.name}), then ordered again${r === p ? ` ${gap}` : ''}.` };
    }
    if (p.cancelled_at)
        return { code: 'cancelled_before', tone: 'mid', text: `Their previous order ${p.name} was cancelled; ordered again ${gap}.` };
    if (p.delivery_status === 'delivered') {
        const after = (Date.parse(order.created_at) - ts(p.courier_at)) / DAY;
        const when = Number.isNaN(after) ? '' : after < 1 ? ' on the day it was delivered' : after < 2 ? ' the day after it was delivered' : ` ${Math.floor(after)} days after it was delivered`;
        return { code: 'delivered_before', tone: after < 3 ? 'no' : 'mid', text: `Got ${p.name}${p.payment === 'card' ? ' (paid by card)' : ''} and ordered again${when}. Check it is a real reorder, not a mistake.` };
    }
    if (p.delivery_status === 'other_final')
        return { code: 'closed_before', tone: 'mid', text: `Previous parcel ${p.name} ended as "${p.courier_last || 'closed'}"; ordered again ${gap}.` };
    return { code: 'open_before', tone: 'no', text: `Ordered again ${gap} while ${p.name} is still on its way. Likely a duplicate.` };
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
            const check = byCheck.get(String(o.id)) || null;
            out.push({ order: o, previous, reason: reasonFor(o, previous), stage: parcelStage(o), check, open: !check?.outcome || check.outcome === 'no_answer' });
        });
    }
    return out.sort((a, b) => String(b.order.created_at).localeCompare(String(a.order.created_at)));
}
