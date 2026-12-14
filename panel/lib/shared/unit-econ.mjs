const v = (x) => (x && typeof x === 'object' ? Number(x.value ?? 0) : Number(x ?? 0));
export function compute(inputs, overrides = {}) {
    const I = structuredClone(inputs);
    if (overrides.manufacturing != null)
        I.landed_per_jar.manufacturing.value = overrides.manufacturing;
    if (overrides.refusal != null)
        I.refusals.rate.value = overrides.refusal;
    if (overrides.codShare != null)
        I.per_order.cod.share_of_orders.value = overrides.codShare;
    if (overrides.vatRegistered != null)
        I.vat.registered = overrides.vatRegistered;
    if (overrides.mix)
        I.pricing.tiers.forEach((t, i) => (t.mix = overrides.mix[i] ?? t.mix));
    const reg = !!I.vat.registered;
    const rate = I.vat.rate ?? 0.2;
    const cost = (line) => {
        const val = v(line);
        if (reg)
            return line?.vat_included ? val / (1 + rate) : val;
        return line?.vat_included ? val : val * (1 + rate);
    };
    const adFactor = !reg && I.ads?.self_charged_vat_if_unregistered ? 1 + rate : 1;
    const L = I.landed_per_jar;
    const landed = cost(L.manufacturing) + cost(L.label) + cost(L.intake_per_unit) + cost(L.barcoding_per_unit) +
        cost(L.inbound_freight_batch) / Math.max(1, v(L.batch_qty));
    const P = I.per_order;
    const fuel = 1 + v(P.courier.fuel_pct);
    const addrShare = v(P.courier.address_share);
    const courier = (cost(P.courier.base) * (1 - addrShare) + cost(P.courier.address_base ?? P.courier.base) * addrShare) * fuel;
    const r = v(I.refusals.rate);
    const codShare = v(P.cod.share_of_orders);
    const tiers = I.pricing.tiers.map((t) => {
        const grossRev = t.price + (t.customer_shipping || 0);
        const revenue = reg ? grossRev / (1 + rate) : grossRev;
        const cogs = t.jars * landed;
        const extraItems = Math.max(0, t.jars - (P.extra_item.applies_above_items ?? 2));
        const ffLine = { value: v(P.fulfilment) + v(P.fixed_surcharge) + v(P.box_fold) + extraItems * v(P.extra_item), vat_included: false };
        const fulfil = cost(ffLine) + cost(P.boxes[t.box]);
        const codMin = grossRev > 40 ? v(P.cod.min_40_80) : v(P.cod.min);
        const codFee = cost({ value: Math.max(codMin, v(P.cod.pct) * grossRev) * fuel, vat_included: false });
        const cardFee = P.card_fee.pct * grossRev + P.card_fee.fixed;
        const payFee = codShare * codFee + (1 - codShare) * cardFee;
        const delivered = revenue - cogs - fulfil - courier - payFee;
        const refusedCost = 2 * courier + fulfil + cost(I.refusals.reverse_fulfilment);
        const rEff = r * codShare;
        const expected = (1 - rEff) * delivered - rEff * refusedCost;
        const maxCpa = expected / adFactor;
        return {
            id: t.id, jars: t.jars, price: t.price, mix: t.mix, metaValue: grossRev,
            revenue: round(revenue), cogs: round(cogs), fulfil: round(fulfil), courier: round(courier),
            payFee: round(payFee), delivered: round(delivered), refusedCost: round(refusedCost),
            expected: round(expected), maxCpa: round(maxCpa),
            beroas: round(grossRev / maxCpa, 2),
            marginPct: round((expected / revenue) * 100, 1),
        };
    });
    const mixSum = tiers.reduce((s, t) => s + t.mix, 0) || 1;
    const blend = (k) => tiers.reduce((s, t) => s + t[k] * t.mix, 0) / mixSum;
    const aov = blend('metaValue');
    const expected = blend('expected');
    const maxCpa = expected / adFactor;
    const fixedItems = Object.entries(I.fixed_monthly)
        .filter(([k, x]) => !k.startsWith('_') && x && typeof x === 'object')
        .map(([k, x]) => ({ id: k, label: x.label || k, monthly: round(cost(x)), status: x.status || null }));
    const fixed = fixedItems.reduce((s, x) => s + x.monthly, 0);
    return {
        assumptions: {
            vatRegistered: reg, adCostFactor: adFactor, refusalRate: r, codShare,
            manufacturing: v(L.manufacturing), manufacturingStatus: L.manufacturing.status,
            landedPerJar: round(landed), courierPerParcel: round(courier),
        },
        tiers,
        blended: {
            aov: round(aov), expectedContribution: round(expected), maxCpa: round(maxCpa),
            beroas: round(aov / maxCpa, 2),
            targetCpa: [round(maxCpa * 0.5), round(maxCpa * 0.65)],
            fixedMonthly: round(fixed),
        },
        fixedItems,
        profitAt: (orders, cpa) => round(orders * (expected - cpa * adFactor) - fixed),
    };
}
export function orderContribution(inputs, order, opts = {}) {
    const I = inputs;
    const reg = !!I.vat.registered;
    const rate = I.vat.rate ?? 0.2;
    const cost = (line) => {
        const val = v(line);
        if (reg)
            return line?.vat_included ? val / (1 + rate) : val;
        return line?.vat_included ? val : val * (1 + rate);
    };
    const L = I.landed_per_jar, P = I.per_order;
    const landed = cost(L.manufacturing) + cost(L.label) + cost(L.intake_per_unit) + cost(L.barcoding_per_unit) +
        cost(L.inbound_freight_batch) / Math.max(1, v(L.batch_qty));
    const fuel = 1 + v(P.courier.fuel_pct);
    const ship = Number(order.shipping);
    const addrShare = ship >= 5 ? 1 : ship > 0 ? 0 : v(P.courier.address_share);
    const courier = (cost(P.courier.base) * (1 - addrShare) + cost(P.courier.address_base ?? P.courier.base) * addrShare) * fuel;
    const jars = Math.max(1, Number(order.jars) || 1);
    const gross = Number(order.total) || 0;
    const vatFrom = I.vat.from;
    const orderDay = order.created_at ? new Date(order.created_at).toLocaleDateString('sv-SE', { timeZone: 'Europe/Sofia' }) : null;
    const salesVat = reg && (!vatFrom || !orderDay || orderDay >= vatFrom);
    const revenue = salesVat ? gross / (1 + rate) : gross;
    const extraItems = Math.max(0, jars - (P.extra_item.applies_above_items ?? 2));
    const ffLine = { value: v(P.fulfilment) + v(P.fixed_surcharge) + v(P.box_fold) + extraItems * v(P.extra_item), vat_included: false };
    const fulfil = cost(ffLine) + cost(P.boxes[jars === 1 ? 'mini06' : 'mini12']);
    const cod = order.payment === 'cod';
    const codMin = gross > 40 ? v(P.cod.min_40_80) : v(P.cod.min);
    const payFee = cod
        ? cost({ value: Math.max(codMin, v(P.cod.pct) * gross) * fuel, vat_included: false })
        : P.card_fee.pct * gross + P.card_fee.fixed;
    const delivered = revenue - jars * landed - fulfil - courier - payFee;
    const refusedCost = 2 * courier + fulfil + cost(I.refusals.reverse_fulfilment);
    const ds = order.delivery_status;
    const state = order.cancelled_at || ds === 'cancelled' ? 'cancelled'
        : order.refused || ds === 'returned' ? 'refused'
            : ds === 'delivered' || order.financial_status === 'paid' ? 'delivered'
                : 'open';
    const r = cod ? (opts.refusal ?? v(I.refusals.rate)) : 0;
    const contribution = state === 'cancelled' ? 0 : state === 'refused' ? -refusedCost : state === 'delivered' ? delivered
        : (1 - r) * delivered - r * refusedCost;
    const expCogs = state === 'delivered' ? jars * landed : state === 'open' ? (1 - r) * jars * landed : 0;
    const lostShare = state === 'refused' ? 1 : state === 'open' ? r : 0;
    return {
        state, gross, revenue: round(revenue), cogs: round(jars * landed), expCogs: round(expCogs), delivered: round(delivered), refusedCost: round(refusedCost), contribution: round(contribution),
        lost: round(gross * lostShare), lostNet: round(revenue * lostShare),
    };
}
const round = (x, d = 2) => Math.round(x * 10 ** d) / 10 ** d;
