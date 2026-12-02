const DAY = 864e5;
function sum(rows) {
    const t = { spend: 0, impressions: 0, purchases: 0, revenue: 0 };
    for (const r of rows) {
        t.spend += +r.spend || 0;
        t.impressions += +r.impressions || 0;
        t.purchases += +r.purchases || 0;
        t.revenue += +r.revenue || 0;
    }
    t.roas = t.spend > 0 ? t.revenue / t.spend : null;
    t.cpa = t.purchases > 0 ? t.spend / t.purchases : null;
    return t;
}
export function evaluate({ experiments, batches, metrics, now = new Date() }) {
    const B = new Map(batches.map((b) => [b.id, b]));
    const byExp = new Map();
    for (const m of metrics)
        if (m.experiment_id)
            byExp.set(m.experiment_id, [...(byExp.get(m.experiment_id) || []), m]);
    const out = [];
    for (const e of experiments) {
        if (!['live', 'scale', 'zombie', 'second-chance'].includes(e.status) || !e.meta_ad_id)
            continue;
        const g = B.get(e.batch_id)?.gates || {};
        const rows = (byExp.get(e.id) || []).sort((a, b) => String(a.date).localeCompare(String(b.date)));
        const t = sum(rows);
        const last3 = sum(rows.slice(-3));
        const launched = e.launched_at ? new Date(e.launched_at) : rows[0] ? new Date(rows[0].date) : null;
        const ageH = launched ? (now - launched) / 36e5 : 0;
        const inWindow = ageH < (g.window_days ?? 7) * 24;
        const base = { experiment_id: e.id, batch_id: e.batch_id, level: 'ad', meta_id: e.meta_ad_id, metrics: { ...t, last3_roas: last3.roas, age_h: Math.round(ageH) } };
        const push = (action, reason, params = {}) => out.push({ ...base, action, reason, params });
        const f = (x, d = 2) => (x == null ? '–' : Number(x).toFixed(d));
        if (g.no_purchase_stop && t.purchases === 0 && t.spend >= g.no_purchase_stop) {
            push('KILL', `hard stop: ${f(t.spend)} € spent, 0 purchases (stop ${g.no_purchase_stop} €)`);
            continue;
        }
        if (e.status === 'live' && g.second_chance && ageH >= g.second_chance.after_hours && t.impressions < g.second_chance.impressions_below) {
            push('MOVE_SECOND_CHANCE', `${t.impressions} impressions after ${Math.round(ageH)} h (< ${g.second_chance.impressions_below}): untested, not losing`);
            continue;
        }
        if (e.status === 'scale' && g.zombie && last3.roas != null && last3.roas < g.zombie.roas_3d_below && last3.roas >= g.zombie.roas_3d_above) {
            push('MOVE_ZOMBIE', `scaled winner decaying: 3-day ROAS ${f(last3.roas)} < ${g.zombie.roas_3d_below} but ≥ ${g.zombie.roas_3d_above}; move to the cost-cap graveyard`, { cost_cap: g.max_cpa ? Math.round(g.max_cpa * 0.65 * 100) / 100 : null });
            continue;
        }
        if (e.status === 'scale' && g.zombie && last3.roas != null && last3.roas < g.zombie.roas_3d_above) {
            push('KILL', `scaled winner collapsed: 3-day ROAS ${f(last3.roas)} < ${g.zombie.roas_3d_above}`);
            continue;
        }
        if (e.status !== 'live' || inWindow)
            continue;
        const k = g.kill || {}, s = g.scale || {};
        if (t.purchases === 0 && k.spend_no_purchase && t.spend >= k.spend_no_purchase)
            push('KILL', `${f(t.spend)} € with 0 purchases (gate ${k.spend_no_purchase} €)`);
        else if (t.purchases >= (k.roas_min_purchases ?? 2) && t.roas != null && t.roas < (k.roas_below ?? 0))
            push('KILL', `ROAS ${f(t.roas)} < ${k.roas_below} after ${t.purchases} purchases`);
        else if (t.purchases >= (s.min_purchases ?? 3) && t.roas != null && t.roas >= (s.roas_at_least ?? Infinity))
            push('SCALE', `ROAS ${f(t.roas)} ≥ ${s.roas_at_least} with ${t.purchases} purchases (CPA ${f(t.cpa)} €)`);
        else
            push('HOLD', `ROAS ${f(t.roas)} · ${t.purchases} purchases · ${f(t.spend)} € spent: between kill and scale`);
    }
    return out;
}
