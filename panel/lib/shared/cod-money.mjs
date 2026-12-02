export const LATE_DAYS = 5;
const DAY = 864e5;
const eusTime = (s) => (s ? Date.parse(`${String(s).replace(' ', 'T')}+02:00`) : NaN);
const total = (list) => Math.round(list.reduce((sum, o) => sum + (Number(o.total) || 0), 0) * 100) / 100;
const isConfirmed = (o) => o.financial_status === 'paid' || o.financial_status === 'partially_refunded';
export function codMoney(orders, now = Date.now()) {
    const confirmed = [], pickedUp = [], out = [], back = [];
    for (const o of orders) {
        if (o.payment !== 'cod' || o.cancelled_at)
            continue;
        if (isConfirmed(o))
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
    return {
        confirmed: { count: confirmed.length, eur: total(confirmed), weekCount: confirmedWeek.length, weekEur: total(confirmedWeek) },
        pickedUp: { count: pickedUp.length, eur: total(pickedUp), late },
        out: { count: out.length, eur: total(out), officeCount: atOffice.length, officeEur: total(atOffice), expectedEur: rate == null ? null : Math.round(total(out) * rate), rate },
        back: { count: back.length, eur: total(back), list: [...back].sort((a, b) => String(b.courier_at).localeCompare(String(a.courier_at))) },
    };
}
