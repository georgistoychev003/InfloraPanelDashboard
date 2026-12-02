export function velocity(dailyJars) {
    const avg = (n) => { const s = dailyJars.slice(-n); return s.length ? s.reduce((a, b) => a + b, 0) / s.length : 0; };
    return 0.5 * avg(7) + 0.3 * avg(14) + 0.2 * avg(30);
}
export function dailyJars(orders, today = new Date(), days = 30) {
    const out = Array(days).fill(0);
    const t0 = new Date(today);
    t0.setUTCHours(0, 0, 0, 0);
    for (const o of orders) {
        if (o.cancelled_at)
            continue;
        const c = new Date(o.created_at);
        c.setUTCHours(0, 0, 0, 0);
        const d = Math.round((t0 - c) / 864e5);
        if (d >= 0 && d < days)
            out[days - 1 - d] += o.jars || 0;
    }
    return out;
}
export function currentStock(snapshots = [], batches = [], orders = []) {
    if (snapshots.length) {
        const latest = snapshots.map((r) => r.taken_at).sort().at(-1);
        const rows = snapshots.filter((r) => r.taken_at === latest);
        const wh = [...new Set(rows.map((r) => r.warehouse))].join('+');
        const avail = rows.reduce((s, r) => s + (Number(r.avail_qty) || 0), 0);
        if (wh === 'shopify')
            return { stock: avail, source: 'shopify', takenAt: latest };
        const pending = orders.filter((o) => !o.cancelled_at && o.fulfillment_status === 'unfulfilled').reduce((s, o) => s + (o.jars || 0), 0);
        return { stock: avail - pending, source: `eushipments ${wh}${pending ? ` (${avail} minus ${pending} on unsent orders)` : ''}`, takenAt: latest };
    }
    const booked = batches.filter((b) => b.status === 'booked').reduce((s, b) => s + (Number(b.qty) || 0), 0);
    const out = orders.filter((o) => !o.cancelled_at && !o.refused).reduce((s, o) => s + (o.jars || 0), 0);
    return { stock: booked - out, source: 'estimate: booked batches minus orders', takenAt: null };
}
const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + Math.round(n)); return d.toISOString().slice(0, 10); };
function demandCurve(p) {
    const out = [];
    let v = p.jarsPerDay;
    for (let d = 0; d < p.horizonDays; d++) {
        if (d > 0 && d % 7 === 0)
            v = Math.min(p.maxJarsPerDay, v * (1 + p.growthPerWeek));
        out.push(v);
    }
    return out;
}
export function plan(p) {
    const demand = demandCurve(p);
    const lead = p.leadDays + p.intakeDays;
    let s = p.stock, stockoutDay = null;
    for (let d = 0; d < demand.length; d++) {
        s -= demand[d];
        if (s <= 0) {
            stockoutDay = d;
            break;
        }
    }
    const orderByDay = stockoutDay == null ? null : Math.max(0, stockoutDay - lead - p.bufferDays);
    const options = p.options.map((qty) => simulate(p, demand, qty, orderByDay ?? 0));
    let maxAffordable = 0;
    for (let q = 100; q <= 20000; q += 100) {
        if (simulate(p, demand, q, orderByDay ?? 0).breachesFloor)
            break;
        maxAffordable = q;
    }
    const affordable = maxAffordable ? simulate(p, demand, maxAffordable, orderByDay ?? 0) : null;
    return {
        maxAffordable, affordable: affordable && { ...affordable, curve: undefined },
        stockoutDate: stockoutDay == null ? null : addDays(p.today, stockoutDay),
        orderByDate: orderByDay == null ? null : addDays(p.today, orderByDay),
        arrivalDate: orderByDay == null ? null : addDays(p.today, orderByDay + lead),
        lateAlready: stockoutDay != null && stockoutDay - lead - p.bufferDays < 0,
        velocityNow: round(p.jarsPerDay), velocityAtOrder: round(demand[orderByDay ?? 0] ?? p.jarsPerDay),
        options,
    };
}
function simulate(p, demand, qty, orderDay) {
    const lead = p.leadDays + p.intakeDays;
    const arriveDay = orderDay + lead;
    const completeDay = orderDay + p.leadDays;
    let stock = p.stock, cash = p.cash, minCash = cash, minCashDay = 0, lostJars = 0, coverEndDay = null;
    const pendingCod = new Array(demand.length + p.codLagDays + 1).fill(0);
    const curve = [];
    for (let d = 0; d < demand.length; d++) {
        if (d === orderDay)
            cash -= qty * p.unitCost * p.depositPct;
        if (d === completeDay)
            cash -= qty * p.unitCost * (1 - p.depositPct);
        if (d === arriveDay)
            stock += qty;
        const sold = Math.min(stock, demand[d]);
        lostJars += demand[d] - sold;
        stock -= sold;
        cash -= sold * p.adSpendPerJar;
        pendingCod[d + p.codLagDays] += sold * (p.contributionPerJar + p.unitCost);
        cash += pendingCod[d];
        if (cash < minCash) {
            minCash = cash;
            minCashDay = d;
        }
        if (coverEndDay == null && d > arriveDay && stock <= 0)
            coverEndDay = d;
        curve.push({ day: addDays(p.today, d), stock: Math.round(stock), cash: Math.round(cash) });
    }
    return {
        qty, cost: round(qty * p.unitCost), deposit: round(qty * p.unitCost * p.depositPct),
        depositDate: addDays(p.today, orderDay), balanceDate: addDays(p.today, completeDay), arrivalDate: addDays(p.today, arriveDay),
        minCash: Math.round(minCash), minCashDate: addDays(p.today, minCashDay),
        breachesFloor: minCash < p.cashFloor,
        lostSalesJars: Math.round(lostJars),
        coversUntil: coverEndDay == null ? `beyond ${addDays(p.today, demand.length)}` : addDays(p.today, coverEndDay),
        curve,
    };
}
const round = (x, d = 1) => Math.round(x * 10 ** d) / 10 ** d;
