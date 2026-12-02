const EUS_AVAILS = 'https://api1.inout.bg/api/v1/fulfilment/get-prod-avails';
const EUS_HISTORY = 'https://api1.inout.bg/api/v1/fulfilment/orders-history';
const GRAPH = 'https://graph.facebook.com/v21.0';
async function shopifyClient(env) {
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
async function courierStatus(token, names) {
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
            out.set(name, { status, last: top?.STATUS ?? null, at: top?.DATE ?? null });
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
        graphAll(`${GRAPH}/act_${ACCOUNT}/insights?${q({ fields: 'spend,impressions,inline_link_clicks', breakdowns: 'hourly_stats_aggregated_by_audience_time_zone' })}`),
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
    const hourRows = hourly.map((h) => ({
        account_id: ACCOUNT, date: h.date_start, hour: Number.parseInt(String(h.hourly_stats_aggregated_by_audience_time_zone), 10),
        spend: n(h.spend), impressions: n(h.impressions), link_clicks: n(h.inline_link_clicks), synced_at: now,
    })).filter((r) => Number.isInteger(r.hour));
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
