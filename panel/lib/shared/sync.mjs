const EUS_AVAILS = 'https://api1.inout.bg/api/v1/fulfilment/get-prod-avails';
const EUS_HISTORY = 'https://api1.inout.bg/api/v1/fulfilment/orders-history';
const GRAPH = 'https://graph.facebook.com/v21.0';
export async function shopifyClient(env) {
    const domain = env.MYSHOPIFY_DOMAIN_BG, id = env.SHOPIFY_CLIENT_ID_BG, secret = env.SHOPIFY_CLIENT_SECRET_BG;
    if (!domain || !id || !secret)
        throw new Error('missing MYSHOPIFY_DOMAIN_BG / SHOPIFY_CLIENT_ID_BG / SHOPIFY_CLIENT_SECRET_BG');
    const tr = await fetch(`https://${domain}/admin/oauth/access_token`, {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: secret }),
    });
    const token = (await tr.json().catch(() => ({}))).access_token;
    if (!token)
        throw new Error(`Shopify token exchange failed (HTTP ${tr.status})`);
    const endpoint = `https://${domain}/admin/api/${env.SHOPIFY_API_VERSION || '2026-01'}/graphql.json`;
    return async (query, variables) => {
        const r = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': token }, body: JSON.stringify({ query, variables }) });
        const j = await r.json();
        if (j.errors)
            throw new Error(`Shopify: ${JSON.stringify(j.errors).slice(0, 300)}`);
        return j.data;
    };
}
const ORDERS_Q = `query($q:String,$a:String){orders(first:100,after:$a,query:$q,sortKey:CREATED_AT){
  pageInfo{hasNextPage endCursor}
  nodes{id name createdAt cancelledAt closed tags displayFinancialStatus displayFulfillmentStatus paymentGatewayNames
    email phone customer{id} shippingAddress{name phone city address1}
    totalPriceSet{shopMoney{amount currencyCode}} subtotalPriceSet{shopMoney{amount}}
    totalShippingPriceSet{shopMoney{amount}} totalDiscountsSet{shopMoney{amount}}
    customerJourneySummary{lastVisit{landingPage utmParameters{source campaign content}}}
    transactions(first:10){kind status createdAt}
    lineItems(first:30){nodes{quantity sku}}}}}`;
const isCod = (g) => !g.length || g.some((x) => /cash|delivery|cod|нал|manual|наложен/i.test(String(x)));
const isCard = (g) => g.some((x) => /shopify_payments|card|stripe|paypal/i.test(String(x)));
export const phoneKey = (p) => {
    const d = String(p ?? '').replace(/\D/g, '').replace(/^00/, '').replace(/^359/, '').replace(/^0+/, '');
    return d.length >= 8 ? d.slice(-9) : null;
};
const RETURN_ST = new Set(['Returned', 'Returned to Client', 'Returned to Warehouse', 'Rejected by courier', 'Product returned to stock']);
const DELIVERED_ST = new Set(['Delivered', 'COD paid']);
const FINAL_OTHER_ST = new Set(['Canceled', 'Deleted', 'Lost shipment', 'Claim opened', 'Damaged shipment', 'Destroyed']);
const canonRef = (s) => { const m = String(s ?? '').match(/^#?(\d+)/); return m ? `#${m[1]}` : String(s); };
const newest = (hist) => [...hist].sort((a, b) => String(b.DATE).localeCompare(String(a.DATE)))[0];
export function classifyParcel(hist) {
    if (!hist.length)
        return 'not_booked';
    const latest = newest(hist).STATUS;
    if (DELIVERED_ST.has(latest))
        return 'delivered';
    if (hist.some((s) => RETURN_ST.has(s.STATUS)))
        return 'returned';
    if (FINAL_OTHER_ST.has(latest))
        return 'other_final';
    return 'in_transit';
}
export async function courierStatus(token, names) {
    const out = new Map();
    for (let i = 0; i < names.length; i += 100) {
        const r = await fetch(EUS_HISTORY, {
            method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ testMode: 0, orders: names.slice(i, i + 100).map((n) => ({ refNum: n })) }),
        });
        if (!r.ok)
            throw new Error(`eushipments orders-history HTTP ${r.status}`);
        for (const row of await r.json()) {
            const hist = row.statusesHistory || [];
            const status = classifyParcel(hist);
            const name = canonRef(row.refNum);
            if (out.has(name) && status === 'not_booked')
                continue;
            const top = hist.length ? newest(hist) : null;
            out.set(name, { status, last: top?.STATUS ?? null, at: top?.DATE ?? null,
                courier: row.lastMileCourier ?? null, awb: row.awb || row.trackingNumber || null });
        }
    }
    return out;
}
export const RETURNED_TAG = 'Върната пратка';
async function markReturned(gql, rows, shop, log) {
    const todo = rows.filter((r) => r.delivery_status === 'returned' && !r.cancelled_at && r.financial_status !== 'paid'
        && shop.has(r.id) && (!shop.get(r.id).tags.includes(RETURNED_TAG) || !shop.get(r.id).closed));
    const done = [], failed = [];
    for (const r of todo) {
        try {
            const s = shop.get(r.id);
            if (!s.tags.includes(RETURNED_TAG)) {
                const t = await gql('mutation($id:ID!,$tags:[String!]!){tagsAdd(id:$id,tags:$tags){userErrors{message}}}', { id: r.id, tags: [RETURNED_TAG] });
                if (t.tagsAdd.userErrors.length)
                    throw new Error(t.tagsAdd.userErrors[0].message);
            }
            if (!s.closed) {
                const c = await gql('mutation($input:OrderCloseInput!){orderClose(input:$input){order{closed} userErrors{message}}}', { input: { id: r.id } });
                if (c.orderClose.userErrors.length)
                    throw new Error(c.orderClose.userErrors[0].message);
            }
            done.push(r.name);
        }
        catch (e) {
            failed.push(`${r.name} (${e.message.slice(0, 80)})`);
        }
    }
    if (done.length || failed.length)
        log(`returns written to Shopify: ${done.length ? done.join(', ') : 'none'}${failed.length ? ` | failed: ${failed.join(', ')}` : ''}`);
}
export async function syncStock({ env, db, since, sku, refs, dry = false, log = () => { } }) {
    const SINCE = since || env.SYNC_SINCE || '2026-10-20';
    const SKU = sku || env.INFLORA_SKU || 'INF-VP';
    const REFS = new Set(refs || (env.INFLORA_STOCK_REFS || SKU).split(',').map((s) => s.trim()).filter(Boolean));
    const gql = await shopifyClient(env);
    const rows = [];
    const shop = new Map();
    let after = null;
    do {
        const d = await gql(ORDERS_Q, { q: `created_at:>=${SINCE} -test:true`, a: after });
        for (const o of d.orders.nodes) {
            const jars = o.lineItems.nodes.filter((l) => l.sku === SKU).reduce((s, l) => s + l.quantity, 0);
            const g = o.paymentGatewayNames || [];
            const utm = o.customerJourneySummary?.lastVisit?.utmParameters;
            const ship = o.shippingAddress;
            shop.set(o.id, { tags: o.tags || [], closed: !!o.closed });
            rows.push({
                id: o.id, name: o.name, created_at: o.createdAt,
                total: Number(o.totalPriceSet.shopMoney.amount), currency: o.totalPriceSet.shopMoney.currencyCode,
                subtotal: Number(o.subtotalPriceSet?.shopMoney.amount ?? 0), shipping: Number(o.totalShippingPriceSet?.shopMoney.amount ?? 0),
                discounts: Number(o.totalDiscountsSet?.shopMoney.amount ?? 0),
                jars, tier: jars >= 1 && jars <= 3 ? `t${jars}` : 'other',
                payment: isCard(g) ? 'card' : isCod(g) ? 'cod' : 'other',
                financial_status: o.displayFinancialStatus?.toLowerCase(), fulfillment_status: o.displayFulfillmentStatus?.toLowerCase(),
                cancelled_at: o.cancelledAt,
                paid_at: (o.transactions || []).filter((t) => t.status === 'SUCCESS' && (t.kind === 'SALE' || t.kind === 'CAPTURE'))
                    .map((t) => t.createdAt).sort().pop() ?? null,
                customer_id: o.customer?.id ?? null, email: o.email ? String(o.email).trim().toLowerCase() : null,
                phone: phoneKey(ship?.phone || o.phone), ship_name: ship?.name ?? null, ship_phone: ship?.phone || o.phone || null,
                ship_city: ship?.city ?? null, ship_address: ship?.address1 ?? null,
                utm_source: utm?.source ?? null, utm_campaign: utm?.campaign ?? null, utm_content: utm?.content ?? null,
                landing_site: o.customerJourneySummary?.lastVisit?.landingPage ?? null,
                synced_at: new Date().toISOString(),
            });
        }
        after = d.orders.pageInfo.hasNextPage ? d.orders.pageInfo.endCursor : null;
    } while (after);
    const live = rows.filter((r) => !r.cancelled_at);
    log(`orders: ${rows.length} since ${SINCE} (${live.length} live, ${live.reduce((s, r) => s + r.jars, 0)} jars)`);
    const eus = env.EUSHIPMENT_API_TOKEN;
    if (eus) {
        const courier = await courierStatus(eus, live.map((r) => r.name));
        const tally = {};
        for (const r of rows) {
            const c = courier.get(r.name);
            r.delivery_status = r.cancelled_at ? 'cancelled' : c?.status ?? 'not_booked';
            r.refused = c?.status === 'returned';
            r.courier_last = c?.last ?? null;
            r.courier_at = c?.at ?? null;
            r.courier = c?.courier ?? null;
            r.awb = c?.awb ?? null;
            tally[r.delivery_status] = (tally[r.delivery_status] || 0) + 1;
        }
        const ref = rows.filter((r) => r.refused);
        log(`courier: ${Object.entries(tally).map(([k, v]) => `${k} ${v}`).join(', ')}${ref.length ? ` | refused: ${ref.map((r) => `${r.name} (${r.jars} jars)`).join(', ')}` : ''}`);
    }
    if (eus && !dry && env.SHOPIFY_MARK_RETURNS !== '0')
        await markReturned(gql, rows, shop, log);
    if (!dry && rows.length)
        await db.upsert('orders', rows, 'id');
    let snap;
    if (eus) {
        const r = await fetch(EUS_AVAILS, { headers: { Authorization: `Bearer ${eus}` } });
        if (!r.ok)
            throw new Error(`eushipments HTTP ${r.status}`);
        const data = await r.json();
        if (!Array.isArray(data))
            throw new Error('eushipments returned a non-array');
        const hit = data.filter((x) => REFS.has(String(x.REFERENCE_NUMBER)));
        if (!hit.length)
            throw new Error(`no eushipments row matches INFLORA_STOCK_REFS (${[...REFS].join(', ')})`);
        snap = hit.map((x) => ({ sku: String(x.REFERENCE_NUMBER), name: x.ART_NAME ?? null, warehouse: 'ruse', avail_qty: Number(x.AVAIL_QTY) || 0 }));
    }
    else {
        const d = await gql(`query($q:String){productVariants(first:5,query:$q){nodes{sku title product{title}
      inventoryItem{inventoryLevels(first:10){nodes{quantities(names:["available"]){quantity}}}}}}}`, { q: `sku:${SKU}` });
        const v = d.productVariants.nodes.find((n) => n.sku === SKU);
        if (!v)
            throw new Error(`no Shopify variant with SKU ${SKU}`);
        snap = [{ sku: SKU, name: v.product.title, warehouse: 'shopify', avail_qty: v.inventoryItem.inventoryLevels.nodes.reduce((s, l) => s + l.quantities[0].quantity, 0) }];
    }
    const jars = snap.reduce((s, r) => s + r.avail_qty, 0);
    log(`stock: ${jars} jars from ${eus ? 'eushipments' : 'Shopify (stand-in, no EUSHIPMENT_API_TOKEN)'} (${snap.map((r) => `${r.sku}=${r.avail_qty}`).join(', ')})`);
    const taken_at = new Date().toISOString();
    if (!dry)
        await db.insert('inventory_snapshots', snap.map((r) => ({ ...r, taken_at })));
    return { orders: rows.length, live: live.length, stock: jars, courier: !!eus };
}
const n = (x) => (x == null || x === '' ? 0 : Number(typeof x === 'object' ? x.value ?? 0 : x));
async function graphAll(url) {
    const out = [];
    let next = url;
    while (next) {
        const j = await fetch(next).then((r) => r.json());
        if (j.error)
            throw new Error(`Meta: ${j.error.message}${/permission|ads_read/i.test(j.error.message) ? ' (the token needs ads_read on the ad account)' : ''}`);
        out.push(...(j.data || []));
        next = j.paging?.next || null;
    }
    return out;
}
export const metaToken = (env) => env.META_ADS_TOKEN || null;
const tzOffsetH = (tz, d) => {
    const t = new Date(`${d}T12:00:00Z`);
    return (Date.parse(`${t.toLocaleString('sv-SE', { timeZone: tz }).replace(' ', 'T')}Z`) - t.getTime()) / 36e5;
};
export async function syncMeta({ env, db, days = 14, account, dry = false, log = () => { } }) {
    const token = metaToken(env);
    const ACCOUNT = account || env.META_AD_ACCOUNT_ID;
    if (!token)
        throw new Error('META_ADS_TOKEN not set (a system-user token with ads_read)');
    if (!ACCOUNT)
        throw new Error('META_AD_ACCOUNT_ID not set');
    const range = JSON.stringify({ since: new Date(Date.now() - days * 864e5).toISOString().slice(0, 10), until: new Date().toISOString().slice(0, 10) });
    const q = (extra) => new URLSearchParams({ access_token: token, level: 'account', time_increment: '1', time_range: range, limit: '500', ...extra });
    const [daily, hourly, acc] = await Promise.all([
        graphAll(`${GRAPH}/act_${ACCOUNT}/insights?${q({ fields: 'spend,impressions,inline_link_clicks,actions,action_values,account_currency' })}`),
        graphAll(`${GRAPH}/act_${ACCOUNT}/insights?${q({ fields: 'spend,impressions,inline_link_clicks', breakdowns: 'hourly_stats_aggregated_by_advertiser_time_zone' })}`),
        fetch(`${GRAPH}/act_${ACCOUNT}?fields=timezone_name&access_token=${token}`).then((r) => r.json()),
    ]);
    if (acc.error)
        throw new Error(`Meta: ${acc.error.message}`);
    const act = (list, t) => n((list || []).find((a) => a.action_type === t)?.value);
    const now = new Date().toISOString();
    const dayRows = daily.map((d) => ({
        account_id: ACCOUNT, date: d.date_start, timezone: acc.timezone_name || null, currency: d.account_currency || 'EUR',
        spend: n(d.spend), impressions: n(d.impressions), link_clicks: n(d.inline_link_clicks),
        lpv: act(d.actions, 'landing_page_view'), atc: act(d.actions, 'omni_add_to_cart'), ic: act(d.actions, 'omni_initiated_checkout'),
        purchases: act(d.actions, 'omni_purchase'), purchase_value: act(d.action_values, 'omni_purchase'), synced_at: now,
    }));
    const accTz = acc.timezone_name || 'America/Los_Angeles', viewTz = env.PANEL_TZ || 'Europe/Sofia';
    const hourRows = hourly.map((h) => {
        const ah = Number.parseInt(String(h.hourly_stats_aggregated_by_advertiser_time_zone), 10);
        const off = ((tzOffsetH(viewTz, h.date_start) - tzOffsetH(accTz, h.date_start)) % 24 + 24) % 24;
        return {
            account_id: ACCOUNT, date: h.date_start, hour: Number.isInteger(ah) ? (ah + off) % 24 : NaN,
            spend: n(h.spend), impressions: n(h.impressions), link_clicks: n(h.inline_link_clicks), synced_at: now,
        };
    }).filter((r) => Number.isInteger(r.hour));
    if (daily.some((d) => n(d.spend) > 0) && !hourRows.length)
        log('meta: WARNING hourly breakdown came back empty');
    if (!dry) {
        if (dayRows.length)
            await db.upsert('ad_account_daily', dayRows, 'account_id,date');
        if (hourRows.length)
            await db.upsert('ad_account_hourly', hourRows, 'account_id,date,hour');
    }
    const last = dayRows.at(-1);
    log(`meta: ${dayRows.length} days + ${hourRows.length} hours; last day ${last?.date} spend ${last?.spend?.toFixed(2)} €`);
    return { days: dayRows.length, hours: hourRows.length };
}
const actOf = (list, ...types) => {
    for (const t of types) {
        const a = (list || []).find((x) => x.action_type === t);
        if (a)
            return n(a.value);
    }
    return 0;
};
const nameCode = (name) => { const m = String(name || '').replace(/^([A-Z]{1,3} \| )+/, '').match(/^([a-z]+\d*[a-z]?)-/i); return m ? m[1].toLowerCase() : null; };
function creativeText(c = {}) {
    const s = c.object_story_spec || {}, link = s.link_data || {}, video = s.video_data || {}, feed = c.asset_feed_spec || {};
    return {
        primary_text: c.body || link.message || video.message || feed.bodies?.[0]?.text || null,
        headline: c.title || link.name || video.title || feed.titles?.[0]?.text || null,
        link_url: link.link || video.call_to_action?.value?.link || feed.link_urls?.[0]?.website_url || null,
        page_id: s.page_id || String(c.effective_object_story_id || c.object_story_id || '').split('_')[0] || null,
        format: c.object_type || (video.video_id ? 'VIDEO' : link.child_attachments ? 'CAROUSEL' : null),
    };
}
export async function syncMetaAds({ env, db, days = 7, account, dry = false, log = () => { } }) {
    const token = metaToken(env);
    const ACCOUNT = account || env.META_AD_ACCOUNT_ID;
    if (!token)
        throw new Error('META_ADS_TOKEN not set (a token with ads_read)');
    if (!ACCOUNT)
        throw new Error('META_AD_ACCOUNT_ID not set');
    const now = new Date().toISOString();
    const range = JSON.stringify({ since: new Date(Date.now() - days * 864e5).toISOString().slice(0, 10), until: now.slice(0, 10) });
    const url = (edge, p) => `${GRAPH}/${edge}?${new URLSearchParams({ access_token: token, limit: '500', ...p })}`;
    const ins = await graphAll(url(`act_${ACCOUNT}/insights`, {
        level: 'ad', time_increment: '1', time_range: range,
        fields: 'ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,spend,impressions,reach,frequency,cpm,inline_link_clicks,inline_link_click_ctr,cost_per_inline_link_click,actions,action_values,video_thruplay_watched_actions',
    }));
    const exps = new Map((await db.select('experiments')).filter((e) => e.meta_ad_id).map((e) => [String(e.meta_ad_id), e.id]));
    const metricRows = ins.map((r) => {
        const spend = n(r.spend), impressions = n(r.impressions);
        const purchases = actOf(r.actions, 'omni_purchase', 'offsite_conversion.fb_pixel_purchase');
        const revenue = actOf(r.action_values, 'omni_purchase', 'offsite_conversion.fb_pixel_purchase');
        const v3 = actOf(r.actions, 'video_view') || null;
        const thru = actOf(r.video_thruplay_watched_actions, 'video_view') || null;
        return {
            ad_id: String(r.ad_id), date: r.date_start, experiment_id: exps.get(String(r.ad_id)) ?? null,
            adset_id: r.adset_id || null, campaign_id: r.campaign_id || null,
            spend, impressions, reach: n(r.reach), frequency: n(r.frequency), cpm: n(r.cpm),
            link_clicks: n(r.inline_link_clicks), ctr_link: n(r.inline_link_click_ctr), cpc_link: n(r.cost_per_inline_link_click),
            lpv: actOf(r.actions, 'omni_landing_page_view', 'landing_page_view'), atc: actOf(r.actions, 'omni_add_to_cart', 'add_to_cart'),
            ic: actOf(r.actions, 'omni_initiated_checkout', 'initiate_checkout'), purchases, revenue,
            roas: spend > 0 ? revenue / spend : null, video_3s: v3, thruplay: thru,
            hook_rate: v3 != null && impressions ? v3 / impressions : null, hold_rate: thru != null && v3 ? thru / v3 : null,
            synced_at: now,
        };
    });
    const [adList, adsets, campaigns] = await Promise.all([
        graphAll(url(`act_${ACCOUNT}/ads`, { fields: 'id,name,status,effective_status,created_time,updated_time,adset_id,campaign_id,creative{id}' })),
        graphAll(url(`act_${ACCOUNT}/adsets`, { fields: 'id,name,status,effective_status,daily_budget,campaign_id' })),
        graphAll(url(`act_${ACCOUNT}/campaigns`, { fields: 'id,name,status,effective_status,objective,daily_budget' })),
    ]);
    const AS = new Map(adsets.map((a) => [a.id, a])), CA = new Map(campaigns.map((c) => [c.id, c]));
    const known = new Map((await db.select('ads')).map((a) => [String(a.id), a]));
    const needText = adList.filter((a) => a.creative?.id && known.get(a.id)?.creative_id !== a.creative.id).map((a) => a.id);
    const texts = new Map();
    for (let i = 0; i < needText.length; i += 50) {
        const chunk = needText.slice(i, i + 50);
        const got = await graphAll(url(`act_${ACCOUNT}/ads`, {
            limit: '50', filtering: JSON.stringify([{ field: 'id', operator: 'IN', value: chunk }]),
            fields: 'id,creative{id,title,body,thumbnail_url,image_url,object_story_id,effective_object_story_id,video_id,object_type,object_story_spec,asset_feed_spec}',
        }));
        for (const a of got)
            texts.set(a.id, a.creative || {});
    }
    const pageIds = [...new Set([...texts.values()].map((c) => creativeText(c).page_id).filter(Boolean))]
        .filter((p) => ![...known.values()].some((a) => a.page_id === p && a.page_name));
    const pageNames = new Map([...known.values()].filter((a) => a.page_id && a.page_name).map((a) => [a.page_id, a.page_name]));
    for (const p of pageIds) {
        const j = await fetch(url(p, { fields: 'name', limit: '1' })).then((r) => r.json()).catch(() => ({}));
        if (j.name)
            pageNames.set(p, String(j.name).trim());
    }
    const adRows = adList.map((a) => {
        const s = AS.get(a.adset_id) || {}, c = CA.get(a.campaign_id) || {};
        const row = {
            id: String(a.id), name: a.name, code: nameCode(a.name), status: a.status, effective_status: a.effective_status,
            created_time: a.created_time, updated_time: a.updated_time, creative_id: a.creative?.id || null,
            adset_id: a.adset_id || null, adset_name: s.name || null, adset_status: s.effective_status || null,
            adset_daily_budget: s.daily_budget ? n(s.daily_budget) / 100 : null,
            campaign_id: a.campaign_id || null, campaign_name: c.name || null, campaign_status: c.effective_status || null,
            campaign_daily_budget: c.daily_budget ? n(c.daily_budget) / 100 : null,
            experiment_id: exps.get(String(a.id)) ?? null, synced_at: now,
        };
        const cr = texts.get(a.id);
        if (cr) {
            const t = creativeText(cr);
            Object.assign(row, t, {
                page_name: t.page_id ? pageNames.get(t.page_id) || null : null,
                thumbnail_url: cr.thumbnail_url || null, image_url: cr.image_url || null, video_id: cr.video_id || null,
                post_id: cr.effective_object_story_id || cr.object_story_id || null,
            });
        }
        return row;
    });
    if (!dry) {
        if (metricRows.length)
            await db.upsert('metrics_daily', metricRows, 'ad_id,date');
        if (adRows.length)
            await db.upsert('ads', adRows, 'id');
    }
    const spend = metricRows.reduce((s, r) => s + r.spend, 0);
    log(`ads: ${metricRows.length} ad-days (${new Set(metricRows.map((r) => r.ad_id)).size} ads, ${spend.toFixed(2)} €) over ${days} d · catalog ${adRows.length} ads, ${texts.size} new creatives`);
    return { adDays: metricRows.length, ads: adRows.length, newCreatives: texts.size };
}
