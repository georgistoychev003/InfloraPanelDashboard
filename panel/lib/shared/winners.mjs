import { autoTags, DIMENSIONS, TAG_FIELDS, FAMILIES } from './creative-tags.mjs';
import { makersFromDrafts, makerOf } from './people.mjs';
const r2 = (x) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 100) / 100);
const stripCopy = (name) => String(name || '').replace(/^([A-Z]{1,3} \| )+/, '').replace(/ - Copy$/i, '');
export function creativeResults({ ads = [], metrics = [], drafts = null, from = null, to = null, product = 'probiotic', winRoas = 2.12, minTest = 5 } = {}) {
    const makers = drafts ? makersFromDrafts(drafts) : null;
    const byAd = new Map(ads.map((a) => [String(a.id), a]));
    const C = new Map();
    const get = (ad) => {
        const key = ad.creative_id || `ad:${ad.id}`;
        let c = C.get(key);
        if (!c) {
            c = { creative_id: ad.creative_id || null, ads: [], spend: 0, impressions: 0, link_clicks: 0, lpv: 0, atc: 0, ic: 0, purchases: 0, revenue: 0, days: new Set(), first: null, last: null, rep: ad };
            C.set(key, c);
        }
        return c;
    };
    for (const ad of ads) {
        const c = get(ad);
        c.ads.push(ad);
        const tagged = (x) => TAG_FIELDS.some((f) => x[f]);
        if ((!tagged(c.rep) && tagged(ad)) || (tagged(c.rep) === tagged(ad) && /^[A-Z]{1,3} \| /.test(c.rep.name || '') && !/^[A-Z]{1,3} \| /.test(ad.name || '')))
            c.rep = ad;
    }
    for (const m of metrics) {
        if ((from && m.date < from) || (to && m.date > to))
            continue;
        const ad = byAd.get(String(m.ad_id));
        if (!ad)
            continue;
        const c = get(ad);
        for (const f of ['spend', 'impressions', 'link_clicks', 'lpv', 'atc', 'ic', 'purchases', 'revenue'])
            c[f] += Number(m[f]) || 0;
        if (Number(m.spend) > 0)
            c.days.add(m.date);
        if (!c.first || m.date < c.first)
            c.first = m.date;
        if (!c.last || m.date > c.last)
            c.last = m.date;
    }
    const byName = new Map();
    for (const c of C.values())
        byName.set(stripCopy(c.rep.name).toLowerCase(), c.rep);
    const label = (r) => (r.source_family && FAMILIES[r.source_family] ? FAMILIES[r.source_family].label : r.source_page ? 'other competitor' : null);
    const sourceOf = (r) => (r.source_kind === 'swipe' ? label(r) || 'other competitor' : r.source_kind === 'own' ? 'our own iteration' : r.source_kind === 'original' ? 'original' : null);
    const rootOf = (r, depth = 0) => {
        if (r.source_kind === 'swipe' || (r.source_kind === 'own' && (r.source_family || r.source_page)))
            return label(r) || 'other competitor';
        if (r.source_kind === 'own' && r.own_parent && depth < 6) {
            const p = byName.get(String(r.own_parent).toLowerCase());
            return p ? rootOf(p, depth + 1) : 'our own (parent unknown)';
        }
        return r.source_kind === 'original' ? 'original' : null;
    };
    const out = [];
    for (const c of C.values()) {
        const rep = c.rep, auto = autoTags(rep);
        if (product && auto.product !== product)
            continue;
        const roas = c.spend > 0 ? c.revenue / c.spend : null;
        const live = c.ads.some((a) => a.effective_status === 'ACTIVE');
        out.push({
            creative_id: c.creative_id, name: stripCopy(rep.name), ad_ids: c.ads.map((a) => String(a.id)), copies: c.ads.length,
            status: live ? 'ACTIVE' : rep.effective_status || null, page: auto.page, format: auto.format, length: auto.length, words: auto.words,
            angle: rep.angle || null, message: rep.message || null, hook_type: rep.hook_type || null, visual_type: rep.visual_type || null,
            narrator: rep.narrator || null, visual_note: rep.visual_note || null,
            source: sourceOf(rep), source_root: rootOf(rep), source_kind: rep.source_kind || null, source_ad_id: rep.source_ad_id || null,
            source_page: rep.source_page || null, source_family: rep.source_family || null, source_days: rep.source_days ?? null, own_parent: rep.own_parent || null,
            made_by: makers ? makerOf(makers, c.creative_id) : null,
            headline: rep.headline || null, text: rep.primary_text || null, post_id: rep.post_id || null, created: rep.created_time || null,
            spend: r2(c.spend), impressions: c.impressions, link_clicks: c.link_clicks, lpv: c.lpv, atc: c.atc, ic: c.ic,
            purchases: c.purchases, revenue: r2(c.revenue), roas: r2(roas), cpa: r2(c.purchases ? c.spend / c.purchases : null),
            ctr: r2(c.impressions ? (c.link_clicks / c.impressions) * 100 : null), atc_per_10eur: r2(c.spend ? (c.atc / c.spend) * 10 : null),
            days_with_spend: c.days.size, first_day: c.first, last_day: c.last,
            tested: c.spend >= minTest, winner: c.purchases >= 2 && roas != null && roas >= winRoas,
        });
    }
    return out.sort((a, b) => b.purchases - a.purchases || b.spend - a.spend);
}
export function split(creatives, dim) {
    const G = new Map();
    if (dim === 'source_page')
        creatives = creatives.filter((c) => c.source_page);
    const none = dim === 'source' || dim === 'source_root' ? '(no record)' : dim === 'made_by' ? '(not recorded)' : '(untagged)';
    for (const c of creatives) {
        const v = c[dim] || none;
        const g = G.get(v) || { value: v, creatives: 0, tested: 0, winners: 0, spend: 0, purchases: 0, revenue: 0, atc: 0, top: [] };
        g.creatives++;
        if (c.tested)
            g.tested++;
        if (c.winner)
            g.winners++;
        g.spend += c.spend || 0;
        g.purchases += c.purchases;
        g.revenue += c.revenue || 0;
        g.atc += c.atc;
        if (c.winner)
            g.top.push(c.name);
        G.set(v, g);
    }
    const totalP = creatives.reduce((s, c) => s + c.purchases, 0) || 1, totalS = creatives.reduce((s, c) => s + (c.spend || 0), 0) || 1;
    return [...G.values()].map((g) => ({
        value: g.value, creatives: g.creatives, tested: g.tested, winners: g.winners, hit_rate: g.tested ? r2(g.winners / g.tested) : null,
        spend: r2(g.spend), purchases: g.purchases, revenue: r2(g.revenue), roas: r2(g.spend ? g.revenue / g.spend : null),
        cpa: r2(g.purchases ? g.spend / g.purchases : null), share_of_sales: r2(g.purchases / totalP), share_of_spend: r2(g.spend / totalS),
        top_winners: g.top.slice(0, 5),
    })).sort((a, b) => b.purchases - a.purchases || b.spend - a.spend);
}
export function library(opts = {}) {
    const creatives = creativeResults(opts);
    const dims = opts.dims || DIMENSIONS;
    const splits = Object.fromEntries(dims.map((d) => [d, split(creatives, d)]));
    const tested = creatives.filter((c) => c.tested), winners = creatives.filter((c) => c.winner);
    const spend = creatives.reduce((s, c) => s + (c.spend || 0), 0), purchases = creatives.reduce((s, c) => s + c.purchases, 0);
    const untagged = creatives.filter((c) => c.spend > 0 && !c.angle).length;
    const unsourced = creatives.filter((c) => c.spend > 0 && !c.source).length;
    return {
        totals: { creatives: creatives.length, tested: tested.length, winners: winners.length, hit_rate: tested.length ? r2(winners.length / tested.length) : null, spend: r2(spend), purchases, untagged_with_spend: untagged, unsourced_with_spend: unsourced },
        splits, creatives,
    };
}
