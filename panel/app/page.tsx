import Link from "next/link";
import type { ReactNode } from "react";
import { DailyChart } from "./components/DailyChart";
import { Sparkline } from "./components/Sparkline";
import { eur, num, pct } from "./lib/data";
import { isExec } from "./lib/auth";
import { loadDaily, sumRows, yesterday, shiftDay, fmtDay, periodRange, type Day, type Period } from "./lib/daily";
import { loadStock } from "./lib/stock";
import { safeSelect } from "./lib/data";
import { RepeatOrders } from "./components/RepeatOrders";
import { CodMoney } from "./components/CodMoney";
export const dynamic = "force-dynamic";
const ARRIVAL_DAYS = 24;
const SAFETY_DAYS = 5;
const PICKUP_GOAL = 0.05;
const PERIODS: {
    id: Period;
    label: string;
}[] = [
    { id: "day", label: "Day" }, { id: "week", label: "Week" }, { id: "month", label: "Month" }, { id: "all", label: "All time" },
];
const PHRASE: Record<Period, string> = { day: "this day", week: "this week", month: "this month", all: "overall" };
type Metric = {
    key: string;
    label: string;
    plain: string;
    up: boolean;
    fmt: (v: number | null | undefined) => string;
};
const METRICS: Metric[] = [
    { key: "mer", label: "ROAS", plain: "Sales for every 1 € of ads", up: true, fmt: (v) => num(v, 2) },
    { key: "cpa", label: "Cost per order", plain: "Ad spend ÷ orders (CPA)", up: false, fmt: (v) => eur(v) },
    { key: "cpm", label: "CPM", plain: "Cost to show the ad 1,000 times", up: false, fmt: (v) => eur(v) },
    { key: "ctr", label: "Click rate", plain: "Share of views that tapped through (CTR)", up: true, fmt: (v) => pct(v, 2) },
    { key: "lpv_cvr", label: "Page conversion", plain: "Page visitors who ordered", up: true, fmt: (v) => pct(v, 1) },
    { key: "aov", label: "Average order", plain: "What one order is worth (AOV)", up: true, fmt: (v) => eur(v) },
];
const e0 = (x: number | null | undefined) => eur(x, 0);
const whole = (x: number) => Math.round(x).toLocaleString("bg-BG");
const when = (iso: string | null | undefined) => iso ? new Date(iso).toLocaleString("bg-BG", { timeZone: "Europe/Sofia", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "never";
const plusMinus = (x: number) => (x > 0 ? "+" : x < 0 ? "−" : "") + e0(Math.abs(x));
function More({ title, hint, children, open = false }: {
    title: string;
    hint?: ReactNode;
    children: ReactNode;
    open?: boolean;
}) {
    return (<details className="more" open={open}>
      <summary>{title}{hint && <span className="hint">{hint}</span>}</summary>
      <div className="body">{children}</div>
    </details>);
}
function Row({ label, value, ex, tone }: {
    label: ReactNode;
    value: ReactNode;
    ex?: ReactNode;
    tone?: string;
}) {
    return <div><dt>{label}</dt><dd className={tone}>{value}</dd>{ex && <span className="ex">{ex}</span>}</div>;
}
export default async function Profit({ searchParams }: {
    searchParams: Promise<{
        p?: string;
        d?: string;
        refusal?: string;
    }>;
}) {
    const sp = await searchParams;
    const exec = await isExec();
    const measured = sp.refusal !== "planning";
    const [D, S, checks, payouts] = await Promise.all([loadDaily({ measured }), loadStock(), safeSelect("order_checks"), safeSelect("cod_payouts")]);
    const rows: Day[] = D.rows;
    const last = yesterday();
    const period: Period = (["day", "week", "month", "all"] as const).includes(sp.p as Period) ? (sp.p as Period) : "day";
    const anchor = sp.d && /^\d{4}-\d{2}-\d{2}$/.test(sp.d) && sp.d <= last ? sp.d : last;
    const first = rows.find((r) => r.spend > 0 || r.orders > 0)?.date ?? last;
    const R = periodRange(period, anchor, first, last);
    const inRange = rows.filter((r) => r.date >= R.from && r.date <= R.to);
    const s = sumRows(inRange);
    const prevRows = period === "all" ? [] : rows.filter((r) => r.date >= shiftDay(R.from, -R.days) && r.date < R.from);
    const prev = prevRows.length ? sumRows(prevRows) : null;
    const be = D.unit.blended.beroas as number, maxCpa = D.unit.blended.maxCpa as number;
    const link = (p: Period, d?: string | null) => `/?p=${p}${d ? `&d=${d}` : ""}${measured ? "" : "&refusal=planning"}`;
    const byDate = new Map(rows.map((r) => [r.date, r]));
    const chartFrom = period === "day" ? shiftDay(anchor, -13) : period === "week" ? shiftDay(R.from, -21) : R.from;
    const chartDays = Math.round((Date.parse(R.to) - Date.parse(chartFrom < first ? first : chartFrom)) / 864e5) + 1;
    const chartDates = Array.from({ length: Math.max(1, chartDays) }, (_, i) => shiftDay(chartFrom < first ? first : chartFrom, i));
    const chartRows = chartDates.map((d) => {
        const r = byDate.get(d);
        return { date: d, spend: r?.spend ?? 0, profit: r?.net_profit ?? 0, orders: r?.orders ?? 0, gross: r?.gross ?? 0, sel: d >= R.from && d <= R.to };
    });
    const series = (key: string) => chartDates.map((d) => ({ date: d, v: (byDate.get(d)?.[key] ?? null) as number | null, sel: d >= R.from && d <= R.to }));
    const refFor: Record<string, number> = { mer: be, cpa: maxCpa };
    const prevWord = period === "day" ? "the day before" : `the ${period} before`;
    const all = sumRows(rows);
    const jpd = S.pace;
    const cover = S.daysLeft;
    const orderInDays = cover == null ? null : Math.floor(cover - ARRIVAL_DAYS - SAFETY_DAYS);
    const onTheWay = D.courier.in_transit + D.courier.not_booked;
    const npu = (D.refusal.rate as number | null) ?? all.not_picked_up;
    const planRate = D.unit.assumptions.refusalRate as number;
    const fixedItems = (D.unit.fixedItems ?? []) as {
        id: string;
        label: string;
        monthly: number;
        status: string | null;
    }[];
    const fixedMonthly = D.unit.blended.fixedMonthly as number;
    const profitable = s.mer != null && s.mer >= be;
    return (<main className="page">
      
      <RepeatOrders orders={S.orders} checks={checks}/>

      <div className="page-head">
        <h1>Profit</h1>
        <nav className="tabs" aria-label="Period">
          {PERIODS.map((p) => <Link key={p.id} href={link(p.id, period === "all" ? null : anchor)} className={period === p.id ? "on" : ""}>{p.label}</Link>)}
        </nav>
      </div>

      {period !== "all" && (<div className="pager">
          {R.prev ? <Link href={link(period, R.prev)} aria-label="Previous">‹</Link> : <span className="off">‹</span>}
          <strong>{R.label}{period === "day" && anchor === last ? " · yesterday" : ""}</strong>
          {R.next ? <Link href={link(period, R.next)} aria-label="Next">›</Link> : <span className="off">›</span>}
          {R.partial && <span className="sub">so far</span>}
        </div>)}

      {!inRange.length ? (<>
          <div className="card empty">No numbers for {R.label} yet.</div>
          <CodMoney orders={S.orders} payouts={payouts}/>
        </>) : (<>
          
          <section className="headline">
            {exec && (<div className="hl">
                <div className="hl-label">Clean profit</div>
                <div className={`hl-value ${s.net_profit >= 0 ? "good" : "bad"}`}>{e0(s.net_profit)}</div>
                <div className="hl-note">
                  After everything: VAT, parcels not picked up, jars, delivery, ads, subscriptions and 10% profit tax.
                  {prev && <> <span className={`change ${s.net_profit >= prev.net_profit ? "good" : "bad"}`}>{plusMinus(s.net_profit - prev.net_profit)}</span> vs the {period === "day" ? "day" : period} before.</>}
                </div>
              </div>)}
            <div className="hl"><div className="hl-label">Sales</div><div className="hl-value">{e0(s.gross)}</div><div className="hl-note">What customers paid.</div></div>
            {exec && <div className="hl"><div className="hl-label">Ad spend</div><div className="hl-value">{e0(s.spend)}</div><div className="hl-note">{s.spend_est > 1 ? <>Includes ≈{e0(s.spend_est)} estimated until Facebook's hourly numbers come in.</> : "Paid to Facebook, on Bulgarian days."}</div></div>}
            <div className="hl"><div className="hl-label">Orders</div><div className="hl-value">{s.orders}</div><div className="hl-note">{s.jars} jars{period !== "day" ? ` · ${num(s.orders / Math.max(1, R.days), 1)} a day` : ""}</div></div>
          </section>

          {exec && s.spend > 0 && (<p className="say">
              Every <strong>1 €</strong> spent on ads brought <strong>{eur(s.mer)}</strong> in sales.
              You need at least {eur(be)} to break even, so {PHRASE[period]} <strong className={profitable ? "good" : "bad"}>{profitable ? "made money" : "lost money"}</strong>.
            </p>)}

          
          <CodMoney orders={S.orders} payouts={payouts}/>

          {exec && chartRows.length > 1 && (<div className="card">
              <div className="sub" style={{ marginBottom: 8 }}>Profit per day{period === "day" || period === "week" ? " (the selected days are highlighted)" : ""}. Hover a bar for details.</div>
              <DailyChart rows={chartRows}/>
            </div>)}

          {exec && s.spend > 0 && (<section>
              <div className="section-head">
                <h2>Ad numbers</h2>
                <span className="sub">
                  {prev ? `Change vs ${prevWord}. ` : ""}Line = each day{period === "day" || period === "week" ? ", selected days dark" : ""}{" "}
                  · dashed = break-even / max. Hover for the exact day.
                </span>
              </div>
              <div className="trends">
                {METRICS.map((m) => {
                    const cur = s[m.key] as number | null, before = prev ? (prev[m.key] as number | null) : null;
                    const ch = cur != null && before ? cur / before - 1 : null;
                    const flat = ch != null && Math.abs(ch) < 0.01;
                    const tone = ch == null || flat ? "muted" : (ch > 0) === m.up ? "good" : "bad";
                    const ref = refFor[m.key];
                    const refBad = ref != null && cur != null && (m.up ? cur < ref : cur > ref);
                    return (<div key={m.key} className="trend">
                      <div className="trend-label">{m.label}</div>
                      <div className="trend-plain">{m.plain}</div>
                      <div className={`trend-value ${ref != null && cur != null ? (refBad ? "bad" : "good") : ""}`}>{m.fmt(cur)}</div>
                      <div className="trend-change">
                        {ch == null ? <span className="muted">{prev ? "no number before" : " "}</span>
                            : <span className={tone}>{flat ? "≈ same" : `${ch > 0 ? "▲" : "▼"} ${pct(Math.abs(ch))}`}</span>}
                        {before != null && <span className="muted"> · was {m.fmt(before)}</span>}
                        {ref != null && <span className="muted"> · {m.key === "mer" ? "break-even" : "max"} {m.fmt(ref)}</span>}
                      </div>
                      <Sparkline points={series(m.key)} refLine={ref} fmt={(v) => m.fmt(v)} label={m.label}/>
                    </div>);
                })}
              </div>
            </section>)}
        </>)}

      
      <section className="checks">
        {exec && (<div className="check">
            <div className="check-top"><span className={`dot ${s.mer == null ? "mid" : profitable ? "ok" : "no"}`}>{profitable ? "✓" : "!"}</span>Ads paying off</div>
            <div className="check-value">{s.mer == null ? "–" : `${eur(s.mer)} per 1 €`}</div>
            <p>Break-even is {eur(be)}. Each order cost {eur(s.cpa)} in ads; the most we can afford is {eur(maxCpa)}.</p>
          </div>)}
        <div className="check">
          <div className="check-top"><span className={`dot ${npu == null ? "mid" : npu <= PICKUP_GOAL ? "ok" : "no"}`}>{npu == null ? "?" : npu <= PICKUP_GOAL ? "✓" : "!"}</span>Parcels not picked up</div>
          <div className="check-value">{npu == null ? "–" : pct(npu)} <span className="sub">goal 5% or less</span></div>
          <p>
            {D.refusal.cohort >= 30
            ? <>Of {D.refusal.cohort} cash-on-delivery orders placed {D.refusal.min_age}+ days ago, {D.refusal.back} came back and {D.refusal.stuck} are still not picked up after the office hold, so they will most likely come back too.</>
            : <>Of {all.final_cod} finished cash-on-delivery parcels, {all.final_cod - all.refused} were picked up and paid and {all.refused} were not picked up and came back.</>}
            {npu != null && npu > PICKUP_GOAL ? " Above goal: worth working on unclaimed orders." : ""}
            {` Right now ${D.courier.at_office ?? 0} ${D.courier.at_office === 1 ? "parcel is" : "parcels are"} waiting at a courier office to be picked up and ${Math.max(0, onTheWay - (D.courier.at_office ?? 0))} ${onTheWay - (D.courier.at_office ?? 0) === 1 ? "is" : "are"} still at the warehouse or travelling.`}
          </p>
        </div>
        <div className="check">
          <div className="check-top"><span className={`dot ${orderInDays == null ? "mid" : orderInDays <= 0 ? "no" : orderInDays <= 7 ? "mid" : "ok"}`}>{orderInDays != null && orderInDays > 7 ? "✓" : "!"}</span>Stock</div>
          <div className="check-value">{cover == null ? "–" : `${Math.round(cover)} days left`}</div>
          <p>
            {S.stock} jars ready to sell, selling about {Math.round(jpd)} a day. A new batch takes about {ARRIVAL_DAYS} days to arrive,{" "}
            {orderInDays == null ? "" : orderInDays <= 0 ? <strong className="bad">so order it now.</strong> : <>so order within <strong>{orderInDays} days</strong>.</>}
          </p>
        </div>
      </section>

      
      {exec && inRange.length > 0 && (<>
          <More title="Card vs cash on delivery" hint={`${pct(s.card_share)} of orders paid by card`}>
            <dl className="rows">
              <Row label="Orders paid by card" value={`${s.card_orders} of ${s.orders} (${pct(s.card_share)})`} ex="The rest pay the courier cash on delivery."/>
              <Row label="Share of sales" value={`${e0(s.card_gross)} (${pct(s.card_rev_share)})`} ex="Card orders as a part of everything customers paid."/>
              <Row label="Profit before ads from card orders" value={`${e0(s.card_contribution)} (${pct(s.contribution ? s.card_contribution / s.contribution : null)})`} ex="Card orders are never refused at the door, so each one is worth a bit more."/>
              <Row label="Cash-on-delivery parcels not picked up" value={s.final_cod ? `${s.refused} of ${s.final_cod} (${pct(s.not_picked_up)})` : "none finished yet"} ex={`Sent back, of the parcels from this period that already finished. Reads low while parcels are still out: picked-up ones finish in about 4 days, unclaimed ones only come back after about 9. Goal: 5% or less.`} tone={s.not_picked_up != null && s.not_picked_up > PICKUP_GOAL ? "bad" : undefined}/>
            </dl>
          </More>

          <More title="Where the money went" hint={`${e0(s.gross)} in sales`}>
            <div className="split" role="img" aria-label="Split of sales">
              {[["m-lost", s.lost, "Not picked up"], ["m-vat", s.vat, "VAT"], ["m-product", s.product, "Product"], ["m-ship", s.shipping_fees, "Delivery & fees"], ["m-fixed", s.fixed, "Subscriptions & warehouse"], ["m-ads", s.adCost, "Ads"], ["m-tax", s.tax, "Profit tax"], ["m-profit", s.net_profit, "Clean profit"]]
                .filter(([, v]) => (v as number) > 0.5)
                .map(([c, v, l]) => <span key={l as string} className={`seg ${c}`} style={{ flexGrow: (v as number) / Math.max(1, s.gross) }}><title>{`${l}: ${e0(v as number)}`}</title></span>)}
            </div>
            <dl className="rows">
              <Row label="Sales" value={e0(s.gross)} ex="Everything customers ordered (cancelled orders left out)."/>
              <Row label={<><i className="sw m-lost"/> − Parcels not picked up</>} value={e0(s.lost)} ex={`Orders that came back, plus the share of parcels still out that will likely come back (${pct(measured ? D.refusal.rate : planRate)}). That money never arrives.`}/>
              <Row label={<><i className="sw m-vat"/> − VAT</>} value={e0(s.vat)} ex="20% to the state on what customers actually paid."/>
              <Row label={<><i className="sw m-product"/> − Product (jars)</>} value={e0(s.product)} ex="Making the jar, freight to the warehouse, intake. Jars that come back go back on the shelf."/>
              <Row label={<><i className="sw m-ship"/> − Delivery & fees</>} value={e0(s.shipping_fees)} ex="Warehouse packing, box, courier, cash-on-delivery fee, and the courier both ways on parcels that come back."/>
              <Row label={<><i className="sw m-ads"/> − Ads</>} value={e0(s.adCost)} ex="Facebook spend (before VAT registration on 16.11 with the 20% VAT we had to pay on it)."/>
              <Row label={<><i className="sw m-fixed"/> − Subscriptions & warehouse</>} value={e0(s.fixed)} ex={`Monthly costs spread over every day: ${eur(fixedMonthly / 30.4)} a day. List under "Fixed costs".`}/>
              <Row label="= Profit before tax" value={e0(s.profit)}/>
              <Row label={<><i className="sw m-tax"/> − Profit tax (10%)</>} value={e0(s.tax)} ex="Corporate tax, put aside from every day's profit (a loss day gives some back). The 5% tax on paying money out to us comes only when it is paid out."/>
              <Row label={<><i className="sw m-profit"/> = Clean profit</>} value={<strong className={s.net_profit >= 0 ? "good" : "bad"}>{e0(s.net_profit)}</strong>}/>
            </dl>
            <p className="sub" style={{ marginTop: 12 }}>
              Parcels not picked up yet are counted as {measured ? `${pct(D.refusal.rate)} coming back (our real rate right now, it updates by itself)` : `${pct(planRate)} coming back (the planning rate)`}.{" "}
              <Link href={`/?p=${period}${period === "all" ? "" : `&d=${anchor}`}${measured ? "&refusal=planning" : ""}`}>{measured ? `Use the ${pct(planRate)} planning rate` : `Use our real rate (${pct(D.refusal.rate)})`}</Link>
            </p>
          </More>

          <More title="Fixed costs" hint={`${e0(fixedMonthly)} a month · ${eur(fixedMonthly / 30.4)} a day`}>
            <dl className="rows">
              {fixedItems.map((f) => (<Row key={f.id} label={f.label} value={f.status === "unknown" ? "not entered yet" : `${eur(f.monthly)} / month`} ex={f.status === "planning" ? "Estimate, waiting for the real bill." : f.status === "unknown" ? "Missing: profit is a bit too high until it is filled in." : undefined}/>))}
              <Row label="Total" value={<strong>{eur(fixedMonthly)} / month</strong>} ex={`Taken off profit every day: ${eur(fixedMonthly / 30.4)}. Without VAT (Shopify, its apps and Klaviyo are reverse-charged).`}/>
            </dl>
          </More>

          <More title="Ad funnel" hint={`${whole(s.impressions)} views → ${s.orders} orders`}>
            <dl className="rows">
              <Row label="Ad views" value={whole(s.impressions)}/>
              <Row label="Clicks to the page" value={whole(s.link_clicks)} ex={`${pct(s.ctr, 2)} of views.`}/>
              <Row label="Page visits" value={whole(s.lpv)} ex="Clicks that waited for the page to load."/>
              <Row label="Added to cart" value={whole(s.atc)} ex={s.lpv ? `${pct(s.atc / s.lpv, 1)} of page visits.` : undefined}/>
              <Row label="Orders (shop)" value={s.orders} ex={`${pct(s.lpv_cvr, 1)} of page visits.`}/>
              <Row label="Orders Facebook saw" value={`${whole(s.meta_purchases)} of ${s.orders}`} ex={`Facebook's own ROAS: ${num(s.meta_roas, 2)}. It tracks fewer orders than the shop gets; the shop number is the true one.`}/>
            </dl>
          </More>

          <More title="Day by day" hint={period === "day" ? "last 14 days" : `${inRange.length} days`}>
            <div className="scroll-x"><table>
              <thead><tr><th>Day</th><th className="num">Sales</th><th className="num">Ad spend</th><th className="num">Orders</th><th className="num">ROAS</th><th className="num">Cost / order</th><th className="num">CPM</th><th className="num">Click rate</th><th className="num">Clean profit</th></tr></thead>
              <tbody>{(period === "day" ? rows.filter((r) => r.date <= anchor).slice(-14) : inRange).slice().reverse().map((r) => (<tr key={r.date}>
                  <td className="nowrap"><Link href={link("day", r.date)}>{fmtDay(r.date)}</Link></td>
                  <td className="num">{e0(r.gross)}</td><td className="num">{e0(r.spend)}</td><td className="num">{r.orders}</td>
                  <td className={`num ${r.mer == null ? "" : r.mer >= be ? "good" : "bad"}`}>{num(r.mer, 2)}</td>
                  <td className={`num ${r.cpa != null && r.cpa > maxCpa ? "bad" : ""}`}>{eur(r.cpa, 0)}</td>
                  <td className="num">{eur(r.cpm)}</td><td className="num">{pct(r.ctr, 2)}</td>
                  <td className={`num ${r.net_profit >= 0 ? "good" : "bad"}`}><strong>{e0(r.net_profit)}</strong></td>
                </tr>))}</tbody>
            </table></div>
          </More>
        </>)}

      <p className="sub foot">
        Days are Bulgarian days. Sales and orders come from the shop, ad spend from Facebook. Profit settles as customers pick up and pay for their parcels.
        Orders, deliveries and stock update by themselves every 30 minutes (07:00 to 23:00), or with the ↻ button at the top.
        Last pulled: shop {when(D.freshness.shopify)} · Facebook {when(D.freshness.meta)}.
      </p>
    </main>);
}
