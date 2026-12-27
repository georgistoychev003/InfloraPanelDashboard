import { createHash } from 'node:crypto';
export const DRAFT_STATUSES = ['draft', 'in_review', 'changes_requested', 'rejected', 'approved', 'staged', 'withdrawn'];
export const TEST_STATUSES = ['planned', 'live', 'decided'];
export const VERDICTS = ['winner', 'loser', 'mixed', 'untested'];
export const DECISIONS = ['approve', 'changes', 'reject'];
export const HOUSE_RULES = { kill_spend: 12, kill_cpa: 18, win_purchases: 2, win_roas: 2.12 };
const tms = (t) => Date.parse(String(t || '').replace(/([+-]\d{2})(\d{2})$/, '$1:$2')) || 0;
const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const n = (x) => Number(x) || 0;
const arr = (...xs) => xs.flat(2).filter((v) => v != null && v !== '');
const uniq = (xs) => [...new Set(xs)];
export const norm = (s) => String(s ?? '').normalize('NFC').replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/[ \t ]+$/, '')).join('\n').trim();
export const normLink = (u) => {
    if (!u)
        return '';
    try {
        const x = new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`);
        return (x.host.replace(/^www\./, '') + x.pathname.replace(/\/+$/, '')).toLowerCase();
    }
    catch {
        return norm(u).toLowerCase();
    }
};
export const textsOf = (d) => ({
    primary: uniq(arr(d.primary_texts).map(norm).filter(Boolean)),
    headlines: uniq(arr(d.headlines).map(norm).filter(Boolean)),
    descriptions: uniq(arr(d.descriptions).map(norm).filter(Boolean)),
});
export function contentHash(d) {
    const t = textsOf(d);
    return sha256(JSON.stringify({
        page: d.page_id || d.page_name || null, format: d.format || null, primary: t.primary, headlines: t.headlines,
        descriptions: t.descriptions, link: normLink(d.link_url), media: (d.media || []).map((m) => m.sha256),
    }));
}
export const mediaTag = (m) => String(m.sha256 || '').slice(0, 10);
export const mediaFileName = (draftId, i, m) => `${draftId}-${i + 1}-${mediaTag(m)}.${m.ext || 'bin'}`;
export const isCleared = (d) => ['approved', 'staged'].includes(d.status) && d.review?.decision === 'approve' && d.review.content_hash === contentHash(d);
export const nextId = (rows, prefix, width = 4) => `${prefix}-${String(rows.reduce((m, r) => Math.max(m, Number(String(r.id || '').split('-').pop()) || 0), 0) + 1).padStart(width, '0')}`;
export function copyWarnings(d) {
    const w = [], texts = [...(d.primary_texts || []), ...(d.headlines || []), ...(d.descriptions || [])];
    if (texts.some((t) => /\u2014/.test(t)))
        w.push('contains an em dash (house rule: none in customer copy)');
    for (const h of d.headlines || [])
        if (h.length > 27)
            w.push(`headline is ${h.length} characters; over 27 gets cut on small phones: ${JSON.stringify(h)}`);
    if (!(d.media || []).length)
        w.push('no media yet');
    return w;
}
const clean = (s) => ({
    ...s,
    texts: uniq(arr(s.texts).map(norm).filter(Boolean)), headlines: uniq(arr(s.headlines).map(norm).filter(Boolean)),
    descriptions: uniq(arr(s.descriptions).map(norm).filter(Boolean)), image_hashes: uniq(arr(s.image_hashes).map(String)),
    image_urls: uniq(arr(s.image_urls)), video_ids: uniq(arr(s.video_ids).map(String)),
});
export function specFromCreateCreative(i = {}) {
    const pool = [...(i.multi_media || []), ...(i.placement_customizations || []), ...(i.placement_videos || []), ...(i.cards || [])];
    const videos = arr(i.video_id, pool.map((m) => m.video_id));
    const topImage = videos.length ? [] : [i.image_hash];
    return clean({
        page_id: i.page_id ? String(i.page_id) : null,
        texts: arr(i.primary_texts, i.message),
        headlines: arr(i.headlines, i.headline, (i.cards || []).map((c) => c.headline || c.name)),
        descriptions: arr(i.descriptions, i.description, (i.cards || []).map((c) => c.description)),
        link: i.link_url || null,
        image_hashes: arr(topImage, pool.map((m) => m.image_hash)),
        image_urls: arr(videos.length ? [] : [i.image_url], pool.map((m) => m.image_url)),
        video_ids: videos,
        object_story_id: i.object_story_id || i.facebook_partnership_ad?.object_story_id || null,
        unsupported: i.source_instagram_media_id ? 'an Instagram post' : i.facebook_partnership_ad ? 'a partnership ad' : i.product_set_id ? 'a catalog ad' : i.instagram_partnership_ad ? 'an Instagram partnership ad' : null,
    });
}
export function specFromStory(s = {}, feed = null, top = {}, { fromMeta = false } = {}) {
    const link = s.link_data || {}, video = s.video_data || {}, photo = s.photo_data || {}, cards = link.child_attachments || [];
    const f = feed || {};
    return clean({
        page_id: s.page_id ? String(s.page_id) : top.page_id || null,
        texts: arr(top.body, link.message, video.message, photo.caption, (f.bodies || []).map((b) => b.text)),
        headlines: arr(top.title, link.name, video.title, cards.map((c) => c.name), (f.titles || []).map((t) => t.text)),
        descriptions: arr(link.description, video.link_description, cards.map((c) => c.description), (f.descriptions || []).map((d) => d.text)),
        link: link.link || video.call_to_action?.value?.link || f.link_urls?.[0]?.website_url || top.link_url || null,
        image_hashes: arr(video.video_id ? [] : [top.image_hash, link.image_hash], photo.image_hash, cards.map((c) => c.image_hash), (f.images || []).map((x) => x.hash)),
        image_urls: fromMeta ? [] : arr(link.picture, photo.url, top.image_url, cards.map((c) => c.picture)),
        video_ids: arr(video.video_id, cards.map((c) => c.video_id), (f.videos || []).map((v) => v.video_id)),
    });
}
const firstDiff = (a, b) => { let i = 0; while (i < a.length && a[i] === b[i])
    i++; return i; };
const snippet = (s, i) => JSON.stringify(s.slice(Math.max(0, i - 15), i + 25));
function copyProblems(spec, d) {
    const T = textsOf(d), P = [];
    if (spec.page_id && d.page_id && String(spec.page_id) !== String(d.page_id))
        P.push(`it posts as page ${spec.page_id}, the approved page is ${d.page_name || d.page_id}`);
    for (const t of spec.texts)
        if (!T.primary.includes(t)) {
            const ref = T.primary[0] || '', i = firstDiff(t, ref);
            P.push(ref ? `the primary text differs from the approved one at character ${i}: ${snippet(t, i)} vs approved ${snippet(ref, i)}` : 'the draft has no primary text');
        }
    if (!spec.texts.length)
        P.push('no primary text');
    for (const h of spec.headlines)
        if (!T.headlines.includes(h))
            P.push(`headline ${JSON.stringify(h)} is not an approved headline (${T.headlines.map((x) => JSON.stringify(x)).join(', ') || 'none'})`);
    if (T.headlines.length && !spec.headlines.length)
        P.push('the approved headline is missing');
    for (const x of spec.descriptions)
        if (!T.descriptions.includes(x))
            P.push(`description ${JSON.stringify(x)} was not approved`);
    if (d.link_url && spec.link && normLink(spec.link) !== normLink(d.link_url))
        P.push(`the link goes to ${normLink(spec.link)}, the approved link is ${normLink(d.link_url)}`);
    if (d.link_url && !spec.link)
        P.push('the approved link is missing');
    if (d.format === 'video' && !spec.video_ids.length)
        P.push('the approved ad is a video, this has no video');
    if (d.format === 'image' && spec.video_ids.length)
        P.push('the approved ad is an image, this has a video');
    return P;
}
async function mediaProblems(spec, d, mediaInfo) {
    const P = [];
    const imgs = (d.media || []).filter((m) => m.kind === 'image'), vids = (d.media || []).filter((m) => m.kind === 'video');
    if (d.format === 'image' && !spec.image_hashes.length)
        P.push('no image');
    if (!spec.image_hashes.length && !spec.video_ids.length)
        return P;
    let info;
    try {
        info = await mediaInfo({ hashes: spec.image_hashes, videos: spec.video_ids });
    }
    catch (e) {
        return [`could not read the uploaded media back from Meta (${e.message})`];
    }
    const expect = (list) => list.map((m, i) => mediaFileName(d.id, (d.media || []).indexOf(m), m)).join(', ');
    for (const h of spec.image_hashes) {
        const name = String(info.images?.[h]?.name || '');
        if (!imgs.some((m) => name.includes(mediaTag(m))))
            P.push(`image ${h} (named "${name || '?'}" in Meta) is not an approved file of ${d.id}; upload ${expect(imgs) || 'the approved image'} under that exact name`);
    }
    for (const v of spec.video_ids) {
        const meta = info.videos?.[v] || {}, title = String(meta.title || '');
        const ok = vids.some((m) => title.includes(mediaTag(m)) || (m.duration && meta.length && Math.abs(n(meta.length) - n(m.duration)) < 0.3));
        if (!ok)
            P.push(`video ${v} ("${title || '?'}", ${meta.length ? `${n(meta.length).toFixed(1)} s` : 'length ?'}) is not the approved video of ${d.id}; upload ${expect(vids) || 'the approved video'} under that exact name`);
    }
    return P;
}
async function matchDraft(spec, drafts, mediaInfo) {
    if (spec.unsupported)
        return { allow: false, reason: `This would publish ${spec.unsupported}, which the approval flow does not cover. Make it an approved draft first, or the operator stages it by hand in Ads Manager.` };
    if (spec.image_urls.length)
        return { allow: false, reason: 'An image given by URL cannot be matched to an approved file. Download the approved file (draft_get gives the link), upload it under its file name, and pass image_hash.' };
    const cleared = drafts.filter(isCleared);
    if (!cleared.length)
        return { allow: false, reason: 'No approved draft is waiting to be staged. Submit the ad with draft_submit; a founder approves it on the panel /review page after reading it (and watching the video).' };
    const tried = [];
    for (const d of cleared) {
        const p = copyProblems(spec, d);
        if (p.length) {
            tried.push({ d, p });
            continue;
        }
        const mp = await mediaProblems(spec, d, mediaInfo);
        if (!mp.length)
            return { allow: true, draft_id: d.id, reason: `Matches ${d.id} "${d.name}", approved by ${d.review.by} ${String(d.review.at).slice(0, 16).replace('T', ' ')}.` };
        tried.push({ d, p: mp });
    }
    tried.sort((a, b) => a.p.length - b.p.length);
    const best = tried[0];
    return { allow: false, reason: `No approved draft matches this ad. Closest: ${best.d.id} "${best.d.name}": ${best.p.slice(0, 4).join('; ')}. Fix the call to match the approved draft exactly, or edit the draft (it goes back to review).` };
}
const parseJson = (v) => { if (v && typeof v === 'object')
    return v; try {
    return JSON.parse(String(v || ''));
}
catch {
    return null;
} };
export async function stagingCheck(tool, input = {}, ctx) {
    const acct = String(input.ad_account_id || '').replace(/^act_/, '');
    if (acct && ctx.account && acct !== String(ctx.account))
        return { allow: true, reason: 'not the Inflora ad account' };
    const posts = new Set(ctx.ads.map((a) => a.post_id).filter(Boolean));
    const creatives = new Set(ctx.ads.map((a) => String(a.creative_id)).filter(Boolean));
    const existing = (why) => ({ allow: true, existing: true, reason: `${why}: an existing post that already ran, so a move or copy keeps its likes and comments` });
    const viaCreative = async (c) => {
        if (!c || typeof c !== 'object')
            return { allow: false, reason: 'creative is missing or not JSON' };
        if (c.creative_id) {
            const id = String(c.creative_id);
            if (creatives.has(id))
                return existing(`creative ${id}`);
            let g;
            try {
                g = await ctx.fetchCreative(id);
            }
            catch (e) {
                return { allow: false, reason: `could not read creative ${id} from Meta (${e.message}); the approval cannot be checked` };
            }
            if (g.effective_object_story_id && posts.has(g.effective_object_story_id))
                return existing(`creative ${id} (post ${g.effective_object_story_id})`);
            const r = await matchDraft(specFromStory(g.object_story_spec || {}, g.asset_feed_spec, g, { fromMeta: true }), ctx.drafts, ctx.mediaInfo);
            return { ...r, creative_id: id };
        }
        if (c.object_story_id)
            return posts.has(c.object_story_id) ? existing(`post ${c.object_story_id}`) : { allow: false, reason: `post ${c.object_story_id} never ran as one of our ads; stage new copy as an approved draft instead` };
        if (c.source_instagram_media_id)
            return { allow: false, reason: 'an Instagram post is not covered by the approval flow' };
        if (c.object_story_spec)
            return matchDraft(specFromStory(c.object_story_spec, c.asset_feed_spec), ctx.drafts, ctx.mediaInfo);
        return { allow: false, reason: 'unknown creative shape' };
    };
    if (tool === 'ads_create_creative') {
        const spec = specFromCreateCreative(input);
        if (spec.object_story_id)
            return posts.has(spec.object_story_id) ? existing(`post ${spec.object_story_id}`) : { allow: false, reason: `post ${spec.object_story_id} never ran as one of our ads` };
        return matchDraft(spec, ctx.drafts, ctx.mediaInfo);
    }
    if (tool === 'ads_create_ad') {
        const c = parseJson(input.creative);
        if (!c && input.source_ad_id)
            return ctx.ads.some((a) => String(a.id) === String(input.source_ad_id)) ? existing(`copy of ad ${input.source_ad_id}`) : { allow: false, reason: `ad ${input.source_ad_id} is not in the catalog yet (Meta sync); pass its creative as {"creative_id": ...}` };
        return viaCreative(c);
    }
    if (tool === 'ads_update_entity') {
        const f = parseJson(input.fields) || {};
        if (!f.creative && !f.creative_id)
            return { allow: true, reason: 'no creative change' };
        return viaCreative(parseJson(f.creative) || { creative_id: f.creative_id });
    }
    return { allow: true, reason: 'not a publishing call' };
}
export function draftTagPatches(drafts, ads) {
    const out = [], claimed = claimedCreatives(drafts, ads);
    for (const d of drafts) {
        if (d.review?.decision !== 'approve' || !['approved', 'staged'].includes(d.status))
            continue;
        const want = Object.fromEntries(Object.entries({ ...(d.tags || {}), ...(d.lineage || {}), made_by: d.made_by || d.created_by || null }).filter(([, v]) => v != null && v !== ''));
        if (!Object.keys(want).length)
            continue;
        const cids = new Set(draftAds(d, ads, claimed).map((a) => a.creative_id).filter(Boolean).map(String));
        for (const cid of cids) {
            const copies = ads.filter((a) => String(a.creative_id) === cid);
            const patch = Object.fromEntries(Object.entries(want).filter(([k]) => copies.every((r) => r[k] == null || r[k] === '')));
            if (Object.keys(patch).length)
                out.push({ creative_id: cid, draft: d.id, patch });
        }
    }
    return out;
}
export function claimedCreatives(drafts, ads) {
    const out = new Map();
    for (const d of drafts) {
        if (d.status === 'withdrawn')
            continue;
        for (const c of arr(d.staged?.creative_ids))
            if (!out.has(String(c)))
                out.set(String(c), d.id);
        const ids = new Set(arr(d.staged?.ad_ids).map(String));
        for (const a of ads)
            if (ids.has(String(a.id)) && a.creative_id && !out.has(String(a.creative_id)))
                out.set(String(a.creative_id), d.id);
    }
    return out;
}
export function draftAds(d, ads, claimed = null) {
    const cids = new Set(arr(d.staged?.creative_ids).map(String));
    const ids = new Set(arr(d.staged?.ad_ids).map(String));
    if (d.review?.decision === 'approve' && ['approved', 'staged'].includes(d.status)) {
        const texts = new Set(textsOf(d).primary), after = Date.parse(d.review.at) || 0;
        for (const a of ads) {
            if (!a.creative_id || !texts.has(norm(a.primary_text)) || tms(a.created_time) < after - 6e4)
                continue;
            const owner = claimed?.get(String(a.creative_id));
            if (owner && owner !== d.id)
                continue;
            cids.add(String(a.creative_id));
        }
    }
    for (const a of ads)
        if (ids.has(String(a.id)) && a.creative_id)
            cids.add(String(a.creative_id));
    return ads.filter((a) => ids.has(String(a.id)) || cids.has(String(a.creative_id)));
}
export function results(adList, metrics) {
    const ids = new Set(adList.map((a) => String(a.id)));
    const t = { spend: 0, impressions: 0, link_clicks: 0, purchases: 0, revenue: 0, first_day: null, last_day: null };
    for (const m of metrics) {
        if (!ids.has(String(m.ad_id)))
            continue;
        t.spend += n(m.spend);
        t.impressions += n(m.impressions);
        t.link_clicks += n(m.link_clicks);
        t.purchases += n(m.purchases);
        t.revenue += n(m.revenue);
        if (n(m.spend) > 0) {
            if (!t.first_day || m.date < t.first_day)
                t.first_day = m.date;
            if (!t.last_day || m.date > t.last_day)
                t.last_day = m.date;
        }
    }
    return { ...t, spend: Math.round(t.spend * 100) / 100, revenue: Math.round(t.revenue * 100) / 100, roas: t.spend ? Math.round((t.revenue / t.spend) * 100) / 100 : null, cpa: t.purchases ? Math.round((t.spend / t.purchases) * 100) / 100 : null, ctr: t.impressions ? Math.round((t.link_clicks / t.impressions) * 10000) / 100 : null };
}
export function ruleHint(r, rule) {
    const R = { ...HOUSE_RULES, ...Object.fromEntries(Object.entries(rule || {}).filter(([, v]) => v != null && v !== '').map(([k, v]) => [k, n(v)])) };
    if (!r || !r.spend)
        return null;
    if (r.purchases >= R.win_purchases && (r.roas || 0) >= R.win_roas)
        return { tone: 'good', text: `winner: ${r.purchases} sales, ROAS ${r.roas}` };
    if (!r.purchases && r.spend >= R.kill_spend)
        return { tone: 'bad', text: `kill rule: €${R.kill_spend} spent, no sale` };
    if (r.purchases && r.cpa > R.kill_cpa)
        return { tone: 'bad', text: `kill rule: cost per sale €${r.cpa} > €${R.kill_cpa}` };
    return { tone: 'warn', text: r.purchases ? `${r.purchases} sale${r.purchases > 1 ? 's' : ''}, keep reading` : `€${r.spend} spent, no sale yet` };
}
const STAGE = (d, live) => {
    if (['approved', 'staged'].includes(d.status) && d.review?.decision === 'approve' && !isCleared(d))
        return 'in_review';
    if (d.status === 'staged' || (d.status === 'approved' && live.length))
        return live.some((a) => a.effective_status === 'ACTIVE') ? 'live' : live.length ? 'off' : 'staged';
    return d.status;
};
export const TEST_VIEW_STATUSES = ['planned', 'live', 'off', 'decided'];
export function testStatus(t, metaAds) {
    if (t.status === 'decided')
        return 'decided';
    if (metaAds.some((a) => a.effective_status === 'ACTIVE'))
        return 'live';
    return metaAds.length ? 'off' : 'planned';
}
export function board({ tests, drafts, ads, metrics }) {
    const claimed = claimedCreatives(drafts, ads);
    const rows = drafts.map((d) => {
        const linked = draftAds(d, ads, claimed);
        const r = linked.length ? results(linked, metrics) : null;
        const test = tests.find((t) => t.id === d.test_id);
        return { ...d, stage: STAGE(d, linked), cleared: isCleared(d), ads: linked.map((a) => ({ id: a.id, name: a.name, adset_id: a.adset_id, adset_name: a.adset_name, effective_status: a.effective_status, creative_id: a.creative_id })), results: r, hint: ruleHint(r, test?.rules) };
    });
    return tests.map((t) => {
        const list = rows.filter((d) => d.test_id === t.id && d.status !== 'withdrawn');
        const all = [...new Map(list.flatMap((d) => d.ads).map((a) => [String(a.id), a])).values()];
        const adsets = [...new Map(all.filter((a) => a.adset_id).map((a) => [String(a.adset_id), { id: String(a.adset_id), name: a.adset_name }])).values()]
            .map((s) => ({ ...s, ads: all.filter((a) => String(a.adset_id) === s.id).length, on: all.filter((a) => String(a.adset_id) === s.id && a.effective_status === 'ACTIVE').length }));
        return { ...t, status: testStatus(t, all), status_saved: t.status, meta_ads: all.length, meta_ads_on: all.filter((a) => a.effective_status === 'ACTIVE').length, adsets, drafts: rows.filter((d) => d.test_id === t.id), results: all.length ? results(all, metrics) : null, counts: Object.fromEntries(['draft', 'in_review', 'changes_requested', 'rejected', 'approved', 'staged', 'live', 'off'].map((s) => [s, list.filter((d) => d.stage === s).length])) };
    }).concat(rows.some((d) => !tests.find((t) => t.id === d.test_id)) ? [{ id: null, title: 'Not in a test', drafts: rows.filter((d) => !tests.find((t) => t.id === d.test_id)), results: null, counts: {} }] : []);
}
export function unreviewedAds({ drafts, ads, since }) {
    const claimed = claimedCreatives(drafts, ads);
    const known = new Set(drafts.flatMap((d) => draftAds(d, ads, claimed).map((a) => String(a.creative_id))));
    const firstSeen = new Map();
    const ms = tms;
    for (const a of ads) {
        const k = String(a.creative_id), t = ms(a.created_time);
        if (!firstSeen.has(k) || t < firstSeen.get(k))
            firstSeen.set(k, t);
    }
    const approvedText = new Set(drafts.filter((d) => d.review?.decision === 'approve').flatMap((d) => textsOf(d).primary));
    const from = ms(since);
    return ads.filter((a) => ms(a.created_time) >= from && firstSeen.get(String(a.creative_id)) >= from && !known.has(String(a.creative_id)) && !approvedText.has(norm(a.primary_text)))
        .map((a) => ({ id: a.id, name: a.name, created_time: a.created_time, adset_name: a.adset_name, page_name: a.page_name, effective_status: a.effective_status, creative_id: a.creative_id }));
}
