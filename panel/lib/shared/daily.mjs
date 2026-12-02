import { compute, orderContribution } from './unit-econ.mjs';
export const dayOf = (iso, tz) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: tz });
const addDay = (d, k) => new Date(Date.parse(`${d}T12:00:00Z`) + k * 864e5).toISOString().slice(0, 10);
const tzOffsetH = (tz, d) => {
    const t = new Date(`${d}T12:00:00Z`);
    return (Date.parse(`${t.toLocaleString('sv-SE', { timeZone: tz }).replace(' ', 'T')}Z`) - t.getTime()) / 36e5;
};
export function localDayOfHour(date, hour, accountTz, tz) {
    const off = ((tzOffsetH(tz, date) - tzOffsetH(accountTz, date)) % 24 + 24) % 24;
    return hour >= off ? date : addDay(date, 1);
}
export function measuredRefusal(orders) {
    const cod = orders.filter((o) => o.payment === 'cod' && !o.cancelled_at);
    const refused = cod.filter((o) => o.refused || o.delivery_status === 'returned').length;
    const final = cod.filter((o) => o.refused || ['returned', 'delivered'].includes(o.delivery_status)).length;
    return { refused, final, rate: final ? refused / final : null };
}
export function buildDaily({ inputs, orders, account, hourly, tz = 'Europe/Sofia', accountTz = 'America/Los_Angeles', refusal } = {}) {
    const ue = compute(inputs);
    const adFactor = ue.assumptions.adCostFactor;
    const fixedPerDay = ue.blended.fixedMonthly / 30.4;
    const days = new Map();
    const row = (d) => {
        if (!days.has(d))
            days.set(d, {
                date: d, spend: 0, impressions: 0, link_clicks: 0, lpv: 0, atc: 0, ic: 0, meta_purchases: 0, meta_value: 0,
                spend_basis: 'account-day', orders: 0, jars: 0, gross: 0, revenue: 0, discounts: 0, cod: 0, cancelled: 0, refused: 0, contribution: 0, product: 0,
                final_cod: 0, card_orders: 0, card_gross: 0, card_contribution: 0,
                tiers: { t1: 0, t2: 0, t3: 0 },
            });
        return days.get(d);
    };
    const hourlyDates = new Set((hourly || []).map((h) => String(h.date).slice(0, 10)));
    for (const h of hourly || []) {
        const r = row(localDayOfHour(String(h.date).slice(0, 10), +h.hour, accountTz, tz));
        r.spend += +h.spend || 0;
        r.impressions += +h.impressions || 0;
        r.link_clicks += +h.link_clicks || 0;
        r.spend_basis = 'local-day';
    }
    for (const a of account || []) {
        const d = String(a.date).slice(0, 10);
        const r = row(d);
        if (!hourlyDates.has(d)) {
            r.spend += +a.spend || 0;
            r.impressions += +a.impressions || 0;
            r.link_clicks += +a.link_clicks || 0;
        }
        r.lpv += +a.lpv || 0;
        r.atc += +a.atc || 0;
        r.ic += +a.ic || 0;
        r.meta_purchases += +a.purchases || 0;
        r.meta_value += +a.purchase_value || 0;
    }
    for (const o of orders || []) {
        const r = row(dayOf(o.created_at, tz));
        const c = orderContribution(inputs, o, { refusal });
        if (c.state === 'cancelled') {
            r.cancelled++;
            continue;
        }
        r.orders++;
        r.jars += +o.jars || 0;
        r.gross += c.gross;
        r.revenue += c.revenue;
        r.discounts += +o.discounts || 0;
        if (o.payment === 'cod') {
            r.cod++;
            if (c.state === 'refused' || c.state === 'delivered')
                r.final_cod++;
        }
        else {
            r.card_orders++;
            r.card_gross += c.gross;
            r.card_contribution += c.contribution;
        }
        if (c.state === 'refused')
            r.refused++;
        if (r.tiers[o.tier] != null)
            r.tiers[o.tier]++;
        r.contribution += c.contribution;
        r.product += c.expCogs;
    }
    const out = [...days.values()].sort((a, b) => a.date.localeCompare(b.date)).map((r) => {
        const adCost = r.spend * adFactor;
        const profit = r.contribution - adCost - fixedPerDay;
        return {
            ...r, adCost, fixed: fixedPerDay, profit,
            vat: r.gross - r.revenue,
            shipping_fees: r.revenue - r.contribution - r.product,
            aov: r.orders ? r.gross / r.orders : null,
            mer: r.spend ? r.gross / r.spend : null,
            meta_roas: r.spend ? r.meta_value / r.spend : null,
            cpa: r.orders ? r.spend / r.orders : null,
            meta_cpa: r.meta_purchases ? r.spend / r.meta_purchases : null,
            cpm: r.impressions ? (r.spend / r.impressions) * 1000 : null,
            ctr: r.impressions ? r.link_clicks / r.impressions : null,
            lpv_cvr: r.lpv ? r.orders / r.lpv : null,
            margin: r.revenue ? profit / r.revenue : null,
        };
    });
    let cum = 0;
    for (const r of out) {
        cum += r.profit;
        r.cum_profit = cum;
    }
    return { rows: out, unit: ue, fixedPerDay };
}
export function sumRows(rows) {
    const keys = ['spend', 'impressions', 'link_clicks', 'lpv', 'atc', 'ic', 'meta_purchases', 'meta_value', 'orders', 'jars',
        'gross', 'revenue', 'discounts', 'cod', 'cancelled', 'refused', 'contribution', 'adCost', 'fixed', 'profit', 'product', 'vat', 'shipping_fees',
        'final_cod', 'card_orders', 'card_gross', 'card_contribution'];
    const s = Object.fromEntries(keys.map((k) => [k, rows.reduce((a, r) => a + (r[k] || 0), 0)]));
    return {
        ...s, days: rows.length,
        aov: s.orders ? s.gross / s.orders : null, mer: s.spend ? s.gross / s.spend : null,
        meta_roas: s.spend ? s.meta_value / s.spend : null, cpa: s.orders ? s.spend / s.orders : null,
        cpm: s.impressions ? (s.spend / s.impressions) * 1000 : null, ctr: s.impressions ? s.link_clicks / s.impressions : null,
        lpv_cvr: s.lpv ? s.orders / s.lpv : null, margin: s.revenue ? s.profit / s.revenue : null,
        not_picked_up: s.final_cod ? s.refused / s.final_cod : null,
        card_share: s.orders ? s.card_orders / s.orders : null, card_rev_share: s.gross ? s.card_gross / s.gross : null,
    };
}
