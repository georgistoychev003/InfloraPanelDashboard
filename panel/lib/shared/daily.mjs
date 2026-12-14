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
    const isBack = (o) => o.refused || o.delivery_status === 'returned';
    const isPaid = (o) => o.delivery_status === 'delivered' || o.financial_status === 'paid';
    const refused = cod.filter(isBack).length;
    const final = cod.filter((o) => isBack(o) || o.delivery_status === 'delivered').length;
    const MIN_AGE = 10;
    const cutoff = Date.now() - MIN_AGE * 864e5;
    const cohort = cod.filter((o) => Date.parse(o.created_at) <= cutoff);
    const back = cohort.filter(isBack).length;
    const stuck = cohort.filter((o) => !isBack(o) && !isPaid(o)).length;
    const projected = cohort.length ? (back + stuck) / cohort.length : null;
    return {
        refused, final, finished_rate: final ? refused / final : null,
        cohort: cohort.length, back, stuck, min_age: MIN_AGE,
        rate: cohort.length >= 30 ? projected : final ? refused / final : null,
    };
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
                final_cod: 0, card_orders: 0, card_gross: 0, card_contribution: 0, lost: 0, lost_net: 0,
                tiers: { t1: 0, t2: 0, t3: 0 },
            });
        return days.get(d);
    };
    const num = (x) => +x || 0;
    const H = new Map();
    for (const h of hourly || []) {
        const d = String(h.date).slice(0, 10);
        if (!H.has(d))
            H.set(d, new Map());
        H.get(d).set(+h.hour, h);
    }
    const A = new Map((account || []).map((a) => [String(a.date).slice(0, 10), a]));
    const prof = Array(24).fill(0);
    let complete = 0;
    for (const [d, hm] of H) {
        const sum = [...hm.values()].reduce((s, x) => s + num(x.spend), 0), a = A.get(d);
        if (hm.size === 24 && sum > 0 && (!a || Math.abs(sum - num(a.spend)) <= 0.02 * num(a.spend) + 0.5)) {
            for (const [hr, x] of hm)
                prof[hr] += num(x.spend) / sum;
            complete++;
        }
    }
    const weight = complete ? prof.map((x) => x / complete + 1e-6) : Array(24).fill(1 / 24);
    for (const d of new Set([...H.keys(), ...A.keys()])) {
        const hm = H.get(d) || new Map(), a = A.get(d);
        const parts = new Map();
        const add = (day, s, i, c, est = 0) => {
            const p = parts.get(day) || { s: 0, i: 0, c: 0, est: 0 };
            p.s += s;
            p.i += i;
            p.c += c;
            p.est += est;
            parts.set(day, p);
        };
        let hs = 0, hi = 0, hc = 0;
        for (const [hr, x] of hm) {
            add(localDayOfHour(d, hr, accountTz, tz), num(x.spend), num(x.impressions), num(x.link_clicks));
            hs += num(x.spend);
            hi += num(x.impressions);
            hc += num(x.link_clicks);
        }
        const rs = a ? Math.max(0, num(a.spend) - hs) : 0, ri = a ? Math.max(0, num(a.impressions) - hi) : 0, rc = a ? Math.max(0, num(a.link_clicks) - hc) : 0;
        if (rs > 0.01 || ri > 0 || rc > 0) {
            const missing = [...Array(24).keys()].filter((h) => !hm.has(h));
            const W = missing.reduce((s, h) => s + weight[h], 0);
            if (missing.length && W > 0)
                for (const h of missing) {
                    const f = weight[h] / W;
                    add(localDayOfHour(d, h, accountTz, tz), rs * f, ri * f, rc * f, rs * f);
                }
            else
                add(d, rs, ri, rc, rs);
        }
        const tot = [...parts.values()].reduce((s, p) => s + p.s, 0);
        if (!parts.size && a)
            parts.set(d, { s: 0, i: 0, c: 0, est: 0 });
        for (const [day, p] of parts) {
            const r = row(day);
            r.spend += p.s;
            r.impressions += p.i;
            r.link_clicks += p.c;
            r.spend_est = (r.spend_est || 0) + p.est;
            r.spend_basis = (r.spend_est || 0) > 0.5 ? 'estimated' : 'local-day';
            if (!a)
                continue;
            const share = tot > 0 ? p.s / tot : day === d ? 1 : 0;
            r.lpv += num(a.lpv) * share;
            r.atc += num(a.atc) * share;
            r.ic += num(a.ic) * share;
            r.meta_purchases += num(a.purchases) * share;
            r.meta_value += num(a.purchase_value) * share;
        }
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
        r.lost += c.lost;
        r.lost_net += c.lostNet;
    }
    const vatFrom = inputs?.vat?.registered ? inputs.vat.from : null;
    const preRegAdFactor = inputs?.ads?.self_charged_vat_if_unregistered ? 1 + (inputs.vat.rate ?? 0.2) : 1;
    const taxRate = (() => { const t = inputs?.profit_split?.corporate_tax_rate; return t == null ? 0.1 : +(typeof t === 'object' ? t.value : t); })();
    const out = [...days.values()].sort((a, b) => a.date.localeCompare(b.date)).map((r) => {
        const adCost = r.spend * (vatFrom && r.date < vatFrom ? preRegAdFactor : adFactor);
        const profit = r.contribution - adCost - fixedPerDay;
        const tax = profit * taxRate;
        return {
            ...r, adCost, fixed: fixedPerDay, profit, tax, net_profit: profit - tax,
            vat: r.gross - r.revenue - (r.lost - r.lost_net),
            shipping_fees: r.revenue - r.lost_net - r.contribution - r.product,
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
    const keys = ['spend', 'spend_est', 'impressions', 'link_clicks', 'lpv', 'atc', 'ic', 'meta_purchases', 'meta_value', 'orders', 'jars',
        'gross', 'revenue', 'discounts', 'cod', 'cancelled', 'refused', 'contribution', 'adCost', 'fixed', 'profit', 'tax', 'net_profit', 'lost', 'lost_net', 'product', 'vat', 'shipping_fees',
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
