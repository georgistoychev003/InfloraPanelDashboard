export function experimentTotals(experiments, metrics) {
    const byExp = new Map();
    for (const m of metrics) {
        if (!m.experiment_id)
            continue;
        const t = byExp.get(m.experiment_id) || { spend: 0, impressions: 0, purchases: 0, revenue: 0, video_3s: 0, link_clicks: 0, first: null, last: null };
        t.spend += +m.spend || 0;
        t.impressions += +m.impressions || 0;
        t.purchases += +m.purchases || 0;
        t.revenue += +m.revenue || 0;
        t.video_3s += +m.video_3s || 0;
        t.link_clicks += +m.link_clicks || 0;
        t.first = !t.first || m.date < t.first ? m.date : t.first;
        t.last = !t.last || m.date > t.last ? m.date : t.last;
        byExp.set(m.experiment_id, t);
    }
    return experiments.map((e) => {
        const t = byExp.get(e.id) || { spend: 0, impressions: 0, purchases: 0, revenue: 0, video_3s: 0, link_clicks: 0 };
        return {
            ...e, ...t,
            roas: t.spend > 0 ? t.revenue / t.spend : null,
            cpa: t.purchases > 0 ? t.spend / t.purchases : null,
            hook_rate: t.impressions > 0 ? t.video_3s / t.impressions : null,
            ctr_link: t.impressions > 0 ? t.link_clicks / t.impressions : null,
        };
    });
}
export function byVariable(totals, { minImpressions = 1000 } = {}) {
    const agg = new Map();
    for (const t of totals) {
        const vars = { angle_id: t.angle_id, ...(t.variables || {}) };
        for (const [variable, raw] of Object.entries(vars)) {
            if (raw == null || raw === '')
                continue;
            const value = typeof raw === 'object' ? JSON.stringify(raw) : String(raw);
            const k = `${variable}\u0000${value}`;
            const a = agg.get(k) || { variable, value, tests: 0, wins: 0, kills: 0, untested: 0, spend: 0, purchases: 0, revenue: 0, hookSum: 0, hookN: 0 };
            a.tests++;
            if (t.verdict === 'SCALE')
                a.wins++;
            if (t.verdict === 'KILL')
                a.kills++;
            if ((t.impressions || 0) < minImpressions)
                a.untested++;
            a.spend += t.spend || 0;
            a.purchases += t.purchases || 0;
            a.revenue += t.revenue || 0;
            if (t.hook_rate != null) {
                a.hookSum += t.hook_rate;
                a.hookN++;
            }
            agg.set(k, a);
        }
    }
    return [...agg.values()].map(({ hookSum, hookN, ...a }) => ({
        ...a,
        roas: a.spend > 0 ? a.revenue / a.spend : null,
        cpa: a.purchases > 0 ? a.spend / a.purchases : null,
        hookRate: hookN ? hookSum / hookN : null,
        winRate: a.tests - a.untested > 0 ? a.wins / (a.tests - a.untested) : null,
    })).sort((x, y) => x.variable.localeCompare(y.variable) || (y.roas ?? -1) - (x.roas ?? -1));
}
export const REQUIRED_VARIABLES = ['format', 'hook_type', 'desire', 'avatar', 'length_s', 'offer_shown', 'source_brand'];
export const HOOK_TYPES = ['question', 'callout', 'confession', 'stat', 'myth-bust', 'before-after', 'us-vs-them', 'story', 'news', 'curiosity', 'pov', 'demo'];
export const FORMATS = ['talking-head', 'ugc-voiceover', 'text-over-video', 'native-static', 'comparison-static', 'testimonial-static', 'advertorial-static', 'carousel', 'vsl', 'skit'];
