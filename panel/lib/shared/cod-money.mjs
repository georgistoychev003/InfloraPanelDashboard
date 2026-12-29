export const LATE_DAYS = 5;
const DAY = 864e5;
const eusTime = (s) => (s ? Date.parse(`${String(s).replace(' ', 'T')}+02:00`) : NaN);
const dayTime = (s) => (s ? Date.parse(`${String(s).slice(0, 10)}T12:00:00+02:00`) : NaN);
const total = (list) => Math.round(list.reduce((sum, o) => sum + (Number(o.total) || 0), 0) * 100) / 100;
const shopifyPaid = (o) => o.financial_status === 'paid' || o.financial_status === 'partially_refunded';
const median = (xs) => {
    if (!xs.length)
        return null;
    const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
export const PAYER = { Speedy: 'eushipments', Pigeon: 'eushipments', Econt: 'Econt' };
export const payerOf = (courier) => PAYER[courier] || 'eushipments';
export function codMoney(orders, payouts = [], now = Date.now()) {
    const byAwb = new Map();
    for (const p of payouts || [])
        if (p && p.awb)
            byAwb.set(String(p.awb), p);
    const confirmed = [], pickedUp = [], out = [], back = [];
    for (const raw of orders) {
        if (raw.payment !== 'cod' || raw.cancelled_at)
            continue;
        const pay = raw.awb ? byAwb.get(String(raw.awb)) : null;
        const o = pay
            ? { ...raw, paid_on: pay.paid_on, paid_by: pay.source || 'courier', paid_at: raw.paid_at || `${pay.paid_on}T10:00:00Z` }
            : { ...raw, paid_on: raw.paid_at ? String(raw.paid_at).slice(0, 10) : null, paid_by: shopifyPaid(raw) ? 'shopify' : null };
        if (shopifyPaid(o) || pay)
            confirmed.push(o);
        else if (o.delivery_status === 'delivered')
            pickedUp.push(o);
        else if (o.delivery_status === 'returned' || o.refused || o.delivery_status === 'other_final')
            back.push(o);
        else
            out.push(o);
    }
    const late = pickedUp
        .map((o) => ({ order: o, days: Math.floor((now - eusTime(o.courier_at)) / DAY) }))
        .filter((x) => x.days >= LATE_DAYS)
        .sort((a, b) => b.days - a.days);
    const weekAgo = now - 7 * DAY;
    const confirmedWeek = confirmed.filter((o) => o.paid_at && Date.parse(o.paid_at) >= weekAgo);
    const atOffice = out.filter((o) => o.courier_last === 'In the office');
    const finished = confirmed.length + pickedUp.length + back.length;
    const rate = finished ? (confirmed.length + pickedUp.length) / finished : null;
    const couriers = {};
    const C = (name) => (couriers[name] ||= { courier: name, payer: payerOf(name), paid: [], waiting: [], out: [], lags: [] });
    for (const o of confirmed) {
        const c = C(o.courier || 'unknown');
        c.paid.push(o);
        if (o.delivery_status === 'delivered' && o.courier_at && o.paid_on) {
            const lag = Math.round((dayTime(o.paid_on) - dayTime(o.courier_at)) / DAY);
            if (lag >= 0 && lag < 60)
                c.lags.push(lag);
        }
    }
    for (const o of pickedUp)
        C(o.courier || 'unknown').waiting.push(o);
    for (const o of out)
        C(o.courier || 'unknown').out.push(o);
    const byCourier = Object.values(couriers)
        .map((c) => {
        const lateHere = late.filter((x) => (x.order.courier || 'unknown') === c.courier);
        return {
            courier: c.courier, payer: c.payer,
            paidCount: c.paid.length, paidEur: total(c.paid),
            waitingCount: c.waiting.length, waitingEur: total(c.waiting),
            lateCount: lateHere.length, lateEur: total(lateHere.map((x) => x.order)),
            oldestWaitingDays: lateHere.length ? lateHere[0].days : null,
            outCount: c.out.length, outEur: total(c.out),
            medianDaysToBank: median(c.lags), maxDaysToBank: c.lags.length ? Math.max(...c.lags) : null, measured: c.lags.length,
        };
    })
        .sort((a, b) => b.paidCount + b.waitingCount + b.outCount - (a.paidCount + a.waitingCount + a.outCount));
    const readAt = (payouts || []).map((p) => p && p.read_at).filter(Boolean).sort().pop() || null;
    return {
        confirmed: { count: confirmed.length, eur: total(confirmed), weekCount: confirmedWeek.length, weekEur: total(confirmedWeek) },
        pickedUp: { count: pickedUp.length, eur: total(pickedUp), late },
        out: { count: out.length, eur: total(out), officeCount: atOffice.length, officeEur: total(atOffice), expectedEur: rate == null ? null : Math.round(total(out) * rate), rate },
        back: { count: back.length, eur: total(back), list: [...back].sort((a, b) => String(b.courier_at).localeCompare(String(a.courier_at))) },
        byCourier,
        payouts: { count: (payouts || []).length, readAt },
    };
}
