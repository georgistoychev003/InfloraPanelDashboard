import { board, results, ruleHint, HOUSE_RULES } from './approvals.mjs';
export const ADSET_KILL_SPEND = 21;
const n = (x) => Number(x) || 0;
const firstLine = (t) => { const l = String(t || '').split(/\n/).map((x) => x.trim()).find(Boolean) || ''; return l ? (l.length > 90 ? `${l.slice(0, 88)}…` : l) : null; };
const r2 = (x) => (x == null || !isFinite(x) ? null : Math.round(x * 100) / 100);
const SUMS = ['spend', 'impressions', 'link_clicks', 'lpv', 'atc', 'ic', 'purchases', 'revenue'];
function blank() { return Object.fromEntries([...SUMS, 'v3', 'v3imp', 'thru'].map((k) => [k, 0])); }
function add(t, m) {
    for (const k of SUMS)
        t[k] += n(m[k]);
    if (m.video_3s != null) {
        t.v3 += n(m.video_3s);
        t.v3imp += n(m.impressions);
        t.thru += n(m.thruplay);
    }
}
export function derive(t) {
    return {
        spend: r2(t.spend), impressions: t.impressions, link_clicks: t.link_clicks, lpv: t.lpv, atc: t.atc, ic: t.ic,
        purchases: t.purchases, revenue: r2(t.revenue),
        cpm: r2(t.impressions ? (t.spend / t.impressions) * 1000 : null),
        ctr: r2(t.impressions ? (t.link_clicks / t.impressions) * 100 : null),
        cpc: r2(t.link_clicks ? t.spend / t.link_clicks : null),
        cpa: r2(t.purchases ? t.spend / t.purchases : null),
        roas: r2(t.spend ? t.revenue / t.spend : null),
        hook_rate: r2(t.v3imp ? t.v3 / t.v3imp : null),
        hold_rate: r2(t.v3 ? t.thru / t.v3 : null),
    };
}
const AD_DELIVERY = {
    ACTIVE: 'Active', PAUSED: 'Off', ADSET_PAUSED: 'Ad set off', CAMPAIGN_PAUSED: 'Campaign off', DISAPPROVED: 'Rejected',
    PENDING_REVIEW: 'In review', IN_PROCESS: 'Processing', WITH_ISSUES: 'Error', PREAPPROVED: 'In review',
    PENDING_BILLING_INFO: 'Billing', ARCHIVED: 'Archived', DELETED: 'Deleted',
};
export const adDelivery = (s) => AD_DELIVERY[s] || (s ? String(s).toLowerCase().replace(/_/g, ' ') : 'Unknown');
const isOn = (s) => s === 'ACTIVE';
const gone = (s) => s === 'DELETED' || s === 'ARCHIVED';
export function adsManager({ ads = [], metrics = [], tests = [], drafts = [], from = null, to = null } = {}) {
    const inRange = (d) => (!from || d >= from) && (!to || d <= to);
    const testById = new Map(tests.map((t) => [t.id, t]));
    const tree = board({ tests, drafts, ads, metrics });
    const fromDraft = new Map();
    for (const t of tree)
        for (const d of t.drafts)
            for (const a of d.ads) {
                if (!fromDraft.has(String(a.id)))
                    fromDraft.set(String(a.id), { draft_id: d.id, draft_name: d.name, test_id: d.test_id || null, made_by: d.made_by || d.created_by || null, stage: d.stage });
            }
    const period = new Map(), life = new Map(), days = new Map();
    for (const m of metrics) {
        const id = String(m.ad_id);
        if (!life.has(id))
            life.set(id, blank());
        add(life.get(id), m);
        if (!inRange(m.date))
            continue;
        if (!period.has(id))
            period.set(id, blank());
        add(period.get(id), m);
        if (n(m.spend) > 0) {
            const s = days.get(id) || new Set();
            s.add(m.date);
            days.set(id, s);
        }
    }
    const adRows = ads.filter((a) => !gone(a.effective_status) || period.has(String(a.id))).map((a) => {
        const id = String(a.id), link = fromDraft.get(id) || null, test = link?.test_id ? testById.get(link.test_id) : null;
        const lt = derive(life.get(id) || blank());
        return {
            level: 'ad', id, name: a.name, on: isOn(a.status || a.effective_status), status: a.effective_status, delivery: adDelivery(a.effective_status),
            adset_id: String(a.adset_id || ''), adset_name: a.adset_name, campaign_id: String(a.campaign_id || ''), campaign_name: a.campaign_name,
            page_name: a.page_name, format: a.format, thumbnail_url: a.thumbnail_url || a.image_url || null, creative_id: a.creative_id, created_time: a.created_time,
            hook: firstLine(a.primary_text || a.headline),
            draft: link, test_ids: link?.test_id ? [link.test_id] : [], made_by: link?.made_by || null,
            ...derive(period.get(id) || blank()), days_with_spend: days.get(id)?.size || 0,
            lifetime: lt, hint: ruleHint(lt, test?.rules),
            _p: period.get(id) || blank(), _l: life.get(id) || blank(),
        };
    });
    const previews = (list, max) => {
        const seen = new Map();
        for (const a of list) {
            const k = String(a.creative_id || a.id);
            const p = seen.get(k) || { creative_id: a.creative_id || null, thumbnail_url: a.thumbnail_url, format: a.format, name: a.name, on: false, spend: 0 };
            p.on = p.on || a.status === 'ACTIVE';
            p.spend += n(a._p.spend);
            seen.set(k, p);
        }
        const all = [...seen.values()].sort((x, y) => Number(y.on) - Number(x.on) || y.spend - x.spend);
        return { previews: all.slice(0, max), previews_more: Math.max(0, all.length - max) };
    };
    const group = (key, make) => {
        const out = new Map();
        for (const a of adRows) {
            const k = a[key] || '?';
            if (!out.has(k))
                out.set(k, { ...make(a), ads: [], _p: blank(), _l: blank() });
            const g = out.get(k);
            g.ads.push(a);
            for (const f of Object.keys(g._p)) {
                g._p[f] += a._p[f];
                g._l[f] += a._l[f];
            }
        }
        return [...out.values()];
    };
    const adsets = group('adset_id', (a) => {
        const s = ads.find((x) => String(x.adset_id) === a.adset_id) || {};
        return { level: 'adset', id: a.adset_id, name: a.adset_name, campaign_id: a.campaign_id, campaign_name: a.campaign_name, status: s.adset_status, campaign_status: s.campaign_status, daily_budget: s.adset_daily_budget ?? null, campaign_budget: s.campaign_daily_budget ?? null };
    }).map((g) => {
        const activeAds = g.ads.filter((a) => a.status === 'ACTIVE').length;
        const ids = new Set(g.ads.flatMap((a) => a.test_ids));
        for (const t of tests)
            if (t.adset_plan && g.id && String(t.adset_plan).includes(g.id))
                ids.add(t.id);
        const lt = derive(g._l);
        const hint = !lt.spend ? null
            : !lt.purchases && lt.spend >= ADSET_KILL_SPEND ? { tone: 'bad', text: `kill rule: €${ADSET_KILL_SPEND} spent, no sale` }
                : lt.purchases && lt.cpa > HOUSE_RULES.kill_cpa ? { tone: 'bad', text: `cost per sale €${lt.cpa} > €${HOUSE_RULES.kill_cpa}` }
                    : lt.purchases >= HOUSE_RULES.win_purchases && lt.roas >= HOUSE_RULES.win_roas ? { tone: 'good', text: `${lt.purchases} sales, ROAS ${lt.roas}` }
                        : { tone: 'warn', text: lt.purchases ? `${lt.purchases} sale${lt.purchases > 1 ? 's' : ''}, keep reading` : `€${lt.spend} spent, no sale yet` };
        const campaignOff = g.status === 'CAMPAIGN_PAUSED' || (g.campaign_status && g.campaign_status !== 'ACTIVE');
        return {
            ...g, on: isOn(g.status) || g.status === 'CAMPAIGN_PAUSED',
            delivery: g.status === 'PAUSED' ? 'Off' : campaignOff ? 'Campaign off' : g.status === 'ACTIVE' ? (activeAds ? 'Active' : 'No active ads') : adDelivery(g.status),
            active_ads: activeAds, ad_count: g.ads.length, test_ids: [...ids].sort(),
            makers: [...new Set(g.ads.map((a) => a.made_by).filter(Boolean))],
            ...previews(g.ads, 5),
            ...derive(g._p), lifetime: lt, hint,
        };
    });
    const campaigns = group('campaign_id', (a) => {
        const s = ads.find((x) => String(x.campaign_id) === a.campaign_id) || {};
        return { level: 'campaign', id: a.campaign_id, name: a.campaign_name, status: s.campaign_status, daily_budget: s.campaign_daily_budget ?? null };
    }).map((g) => {
        const sets = adsets.filter((s) => s.campaign_id === g.id);
        return {
            ...g, on: isOn(g.status), delivery: g.status === 'ACTIVE' ? (sets.some((s) => s.delivery === 'Active') ? 'Active' : 'No active ad sets') : adDelivery(g.status) === 'Off' ? 'Off' : adDelivery(g.status),
            budget_kind: g.daily_budget ? 'campaign' : 'adset',
            adset_budgets: r2(sets.filter((s) => s.delivery === 'Active').reduce((x, s) => x + n(s.daily_budget), 0)),
            active_adsets: sets.filter((s) => s.delivery === 'Active').length, adset_count: sets.length,
            active_ads: g.ads.filter((a) => a.status === 'ACTIVE').length, ad_count: g.ads.length,
            test_ids: [...new Set(sets.flatMap((s) => s.test_ids))].sort(),
            ...previews(g.ads, 6),
            ...derive(g._p), lifetime: derive(g._l),
        };
    });
    const strip = (r) => { const { _p, _l, ads: _a, ...rest } = r; return { ...rest, raw: _p }; };
    return { campaigns: campaigns.map(strip), adsets: adsets.map(strip), ads: adRows.map(strip), range: { from, to } };
}
export function totals(rows) {
    const t = blank();
    for (const r of rows)
        for (const k of Object.keys(t))
            t[k] += n(r.raw?.[k]);
    return derive(t);
}
