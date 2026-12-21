import { FAMILIES, familyOf } from './creative-tags.mjs';
import { split } from './winners.mjs';
const grams = (t) => {
    const w = String(t || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
    const g = new Set();
    for (let i = 0; i + 3 < w.length; i++)
        g.add(w.slice(i, i + 4).join(' '));
    return g;
};
const overlap = (a, b) => { if (!a.size || !b.size)
    return 0; let n = 0; for (const x of a)
    if (b.has(x))
        n++; return n / Math.min(a.size, b.size); };
const daysLive = (s) => (s.first_seen && s.last_seen ? Math.round((Date.parse(s.last_seen) - Date.parse(s.first_seen)) / 864e5) : s.days_active ?? null);
export function sourcesReport({ creatives = [], swipes = [], drafts = [], family = null, page = null, sourceId = null, limit = 20 }) {
    const swipeById = new Map(swipes.map((s) => [String(s.ad_library_id), s]));
    const used = new Map();
    const add = (id, entry) => { if (!id)
        return; const k = String(id); (used.get(k) || used.set(k, []).get(k)).push(entry); };
    for (const c of creatives)
        if (c.source_ad_id)
            add(c.source_ad_id, { ours: c.name, creative_id: c.creative_id, kind: c.source_kind, spend: c.spend, purchases: c.purchases, roas: c.roas, winner: c.winner, status: c.status });
    for (const d of drafts)
        if (d.lineage?.source_ad_id && d.status !== 'withdrawn')
            add(d.lineage.source_ad_id, { ours: `${d.id} ${d.name}`, draft: d.id, status: d.status });
    const inScope = (pageName, url) => (!family || familyOf(pageName, url) === family) && (!page || String(pageName || '').toLowerCase() === page.toLowerCase());
    if (sourceId) {
        const s = swipeById.get(String(sourceId));
        return {
            source_ad_id: String(sourceId), used: used.has(String(sourceId)), our_ads: used.get(String(sourceId)) || [],
            swipe: s ? { page: s.page_name, family: familyOf(s.page_name, s.lp_url), days_live: daysLive(s), active: s.is_active ?? null, headline: s.headline || null, text: String(s.primary_text || '').slice(0, 1500), format: s.format || null } : null,
            note: s ? undefined : 'Not in the panel swipe library (it holds what our scrapes collected).',
        };
    }
    const scoped = creatives.filter((c) => c.source && (!family || c.source_family === family || (family && c.source_root === FAMILIES[family]?.label)) && (!page || String(c.source_page || '').toLowerCase() === page.toLowerCase()));
    const usedRows = [...used].map(([id, ours]) => {
        const s = swipeById.get(id);
        return { source_ad_id: id, page: s?.page_name || creatives.find((c) => c.source_ad_id === id)?.source_page || null, days_live: s ? daysLive(s) : null, ours };
    }).filter((u) => inScope(u.page, swipeById.get(u.source_ad_id)?.lp_url))
        .sort((a, b) => b.ours.reduce((n, o) => n + (o.purchases || 0), 0) - a.ours.reduce((n, o) => n + (o.purchases || 0), 0));
    const usedBodies = [...used.keys()].map((id) => swipeById.get(id)).filter(Boolean).map((s) => grams(s.primary_text));
    const candidates = (family || page) ? swipes.filter((s) => inScope(s.page_name, s.lp_url) && !used.has(String(s.ad_library_id))) : [];
    const seen = [];
    const unused = [];
    for (const s of candidates.sort((a, b) => (daysLive(b) || 0) - (daysLive(a) || 0))) {
        const g = grams(s.primary_text);
        if (usedBodies.some((u) => overlap(g, u) > 0.5))
            continue;
        if (seen.some((u) => overlap(g, u) > 0.5))
            continue;
        seen.push(g);
        unused.push({ source_ad_id: String(s.ad_library_id), page: s.page_name, days_live: daysLive(s), active: s.is_active ?? null, format: s.format || null, headline: s.headline || null, opening: String(s.primary_text || '').split('\n').filter(Boolean).slice(0, 2).join(' / ').slice(0, 220) });
        if (unused.length >= limit)
            break;
    }
    return {
        scope: { family: family ? FAMILIES[family]?.label || family : null, page: page || null },
        by_source: split(creatives.filter((c) => c.source), 'source'),
        by_root: split(creatives.filter((c) => c.source_root), 'source_root'),
        by_page: split(scoped.filter((c) => c.source_page), 'source_page'),
        used: usedRows.slice(0, 200),
        unused_not_adapted: unused,
        library: { swipes: swipes.length, in_scope: candidates.length + usedRows.length },
        unsourced_with_spend: creatives.filter((c) => c.spend > 0 && !c.source).length,
    };
}
