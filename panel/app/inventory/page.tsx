import { economicsInputs, eur, num } from "../lib/data";
import { isExec } from "../lib/auth";
import { loadStock } from "../lib/stock";
import { safeSelect } from "../lib/data";
import { recordBoxes } from "./actions";
import { boxStock, BOX_LABEL } from "../../lib/shared/boxes.mjs";
import { compute } from "../../lib/shared/unit-econ.mjs";
import { plan } from "../../lib/shared/batch-plan.mjs";
export const dynamic = "force-dynamic";
type SP = Promise<{
    cash?: string;
    growth?: string;
    max?: string;
    cpa?: string;
    jpd?: string;
    options?: string;
    blead?: string;
    bcover?: string;
}>;
const day = (d?: string | null): string => {
    if (!d)
        return "–";
    const iso = String(d).match(/\d{4}-\d{2}-\d{2}/)?.[0];
    if (!iso)
        return String(d);
    const txt = new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
    return String(d).startsWith("beyond") ? `after ${txt}` : txt;
};
export default async function Inventory({ searchParams }: {
    searchParams: SP;
}) {
    const sp = await searchParams;
    const exec = await isExec();
    const S = await loadStock();
    const { stock, takenAt, batches } = S;
    const v = sp.jpd ? Number(sp.jpd) : S.pace;
    const inputs = economicsInputs();
    const ue = compute(inputs);
    const jpo = ue.tiers.reduce((s: number, t: any) => s + t.jars * t.mix, 0);
    const T = inputs.production_terms, L = inputs.landed_per_jar;
    const unitCost = (L.manufacturing.value + L.label.value) * (inputs.vat.registered ? 1 : 1 + inputs.vat.rate);
    const cpa = Number(sp.cpa || 15);
    const cash = Number(sp.cash || 5000);
    const r = plan({
        today: new Date().toISOString().slice(0, 10), stock, jarsPerDay: Math.max(v, 0.1), growthPerWeek: Number(sp.growth ?? 25) / 100,
        maxJarsPerDay: Number(sp.max || 60), leadDays: T.lead_days_max, intakeDays: T.warehouse_intake_days, bufferDays: 7,
        unitCost, depositPct: T.deposit_pct, cash, cashFloor: 1500,
        contributionPerJar: ue.blended.expectedContribution / jpo - unitCost, adSpendPerJar: (cpa * ue.assumptions.adCostFactor) / jpo,
        codLagDays: 3, horizonDays: 90, options: String(sp.options || "1500,2500,4000").split(",").map(Number),
    });
    const daysLeft = v > 0 ? stock / v : null;
    const arrival = T.lead_days_max + T.warehouse_intake_days;
    const options = [...r.options, ...(r.affordable ? [{ ...r.affordable, max: true }] : [])];
    const ledger = await safeSelect("box_ledger");
    const B: any = (boxStock as any)({ ledger, orders: S.orders, leadDays: Number(sp.blead || 3), coverDays: Number(sp.bcover || 30) });
    const boxKinds = ["small", "large"] as const;
    const late = boxKinds.filter((k) => B[k].orderNow);
    return (<main className="page">
      <div className="page-head">
        <h1>Inventory</h1>
        <span className="sub">Stock at the eushipments warehouse{takenAt ? `, counted ${new Date(takenAt).toLocaleString("bg-BG", { timeZone: "Europe/Sofia", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : ""}.</span>
      </div>

      <section className="headline">
        <div className="hl">
          <div className="hl-label">Jars ready to sell</div>
          <div className="hl-value">{stock.toLocaleString("bg-BG")}</div>
          <div className="hl-note">Enough for about <strong>{daysLeft == null ? "–" : Math.round(daysLeft)} days</strong> at today’s pace.</div>
        </div>
        <div className="hl"><div className="hl-label">Selling</div><div className="hl-value">{num(v, 0)}</div><div className="hl-note">jars a day (last 7 days)</div></div>
        <div className="hl"><div className="hl-label">Runs out around</div><div className={`hl-value ${r.lateAlready ? "bad" : ""}`} style={{ fontSize: 22 }}>{r.stockoutDate ? day(r.stockoutDate) : "90+ days"}</div><div className="hl-note">if we order nothing (sales keep growing)</div></div>
        <div className="hl"><div className="hl-label">Order the next batch by</div><div className={`hl-value ${r.lateAlready ? "bad" : ""}`} style={{ fontSize: 22 }}>{r.lateAlready ? "Now" : day(r.orderByDate)}</div><div className="hl-note">{r.lateAlready ? "already past the safe date" : r.arrivalDate ? `it would land ${day(r.arrivalDate)}` : ""}</div></div>
      </section>

      <p className="say">
        A new batch takes about <strong>{arrival} days</strong> to reach the warehouse ({T.lead_days_max} days production + {T.warehouse_intake_days} days intake).
        {r.lateAlready
            ? <> At the current pace we will run out before it arrives, so <strong className="bad">order now</strong> and expect a few days without stock.</>
            : r.orderByDate ? <> To never run out, place the order by <strong>{day(r.orderByDate)}</strong>.</> : null}
        {" "}The factory takes half the money when you order and half when the batch is done.
      </p>

      <div className="page-head" style={{ marginTop: 28 }}>
        <h1 style={{ fontSize: 24 }}>Boxes</h1>
        <span className="sub">The warehouse does not count them. 1 jar goes in a small box, 2-3 jars in a big box; every order takes its box off the total.</span>
      </div>

      {!B.counted ? (<p className="say"><strong className="bad">No box count yet.</strong> Ask the warehouse to count both boxes and enter the numbers below; from then on every order is taken off automatically.</p>) : (<>
          <section className="headline">
            {boxKinds.map((k) => (<div className="hl" key={k}>
                <div className="hl-label">{BOX_LABEL[k]}</div>
                <div className={`hl-value ${B[k].left <= 0 || B[k].orderNow ? "bad" : ""}`}>{Math.round(B[k].left).toLocaleString("bg-BG")}</div>
                <div className="hl-note">
                  {num(B[k].pace, 0)} a day · {B[k].daysLeft == null ? "no recent use" : B[k].left <= 0 ? "none left" : <>about <strong>{Math.round(B[k].daysLeft)} days</strong>, runs out {day(B[k].runsOut)}</>}
                  {B[k].pending ? <> · {B[k].pending} owed to orders not packed yet</> : null}
                </div>
                <div className="hl-note">{B[k].orderNow ? <strong className="bad">Order now</strong> : <>Order by <strong>{day(B[k].orderBy)}</strong></>} · suggested {B[k].suggest.toLocaleString("bg-BG")} ({B.coverDays} days)</div>
              </div>))}
          </section>
          <p className="say">
            {late.length
                ? <><strong className="bad">Order {late.map((k) => (k === "small" ? "small" : "big")).join(" and ")} boxes now.</strong> </>
                : null}
            Reorder point = {B.leadDays} days delivery + {B.safetyDays} days cushion. Counted {day(B.since)}; since then {B.small.received + B.large.received} boxes arrived and orders used {B.small.used} small + {B.large.used} big.
          </p>
        </>)}

      <details className="more" open={!B.counted}>
        <summary>Record boxes<span className="hint">a delivery or a warehouse count</span></summary>
        <div className="body">
          <form action={recordBoxes} className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="kind" value="receipt"/>
            <strong style={{ width: "100%" }}>Boxes arrived</strong>
            <label className="sub">Small<br /><input name="small" type="number" min="0" style={{ width: 90 }}/></label>
            <label className="sub">Big<br /><input name="large" type="number" min="0" style={{ width: 90 }}/></label>
            <label className="sub">From<br /><input name="supplier" placeholder="Pakit / Unipack" style={{ width: 140 }}/></label>
            <label className="sub">Note<br /><input name="note" style={{ width: 180 }}/></label>
            <button type="submit">Add</button>
          </form>
          <form action={recordBoxes} className="flex flex-wrap items-end gap-2" style={{ marginTop: 16 }}>
            <input type="hidden" name="kind" value="count"/>
            <strong style={{ width: "100%" }}>Counted at the warehouse</strong>
            <label className="sub">Small on the shelf<br /><input name="small" type="number" min="0" required style={{ width: 90 }}/></label>
            <label className="sub">Big on the shelf<br /><input name="large" type="number" min="0" required style={{ width: 90 }}/></label>
            <label className="sub">Note<br /><input name="note" style={{ width: 180 }}/></label>
            <button type="submit">Save count</button>
          </form>
          <p className="sub" style={{ marginTop: 10 }}>A count replaces the total (it fixes breakage and mistakes). Boxes for orders not packed yet are taken off automatically.</p>
          {ledger.length ? (<div className="scroll-x" style={{ marginTop: 12 }}><table>
              <thead><tr><th>Date</th><th>What</th><th className="num">Small</th><th className="num">Big</th><th>Note</th></tr></thead>
              <tbody>{[...ledger].sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 12).map((e) => (<tr key={e.id}><td>{day(e.at)}</td><td>{e.kind === "count" ? "Count" : `Arrived${e.supplier ? `, ${e.supplier}` : ""}`}</td><td className="num">{e.small}</td><td className="num">{e.large}</td><td>{e.note || ""}</td></tr>))}</tbody>
            </table></div>) : null}
        </div>
      </details>

      {exec && (<details className="more" open>
          <summary>How big should the next batch be?<span className="hint">based on {eur(cash, 0)} cash today</span></summary>
          <div className="body">
            <div className="scroll-x"><table>
              <thead><tr><th className="num">Jars</th><th className="num">Total cost</th><th>Pay half when you order</th><th>Pay the rest</th><th>Arrives</th><th>Lasts until</th><th className="num">Lowest cash</th></tr></thead>
              <tbody>{options.map((o: any) => (<tr key={`${o.qty}${o.max ? "m" : ""}`}>
                  <td className="num">{o.qty.toLocaleString("bg-BG")}{o.max ? <div className="sub">most you can afford</div> : null}</td>
                  <td className="num">{eur(o.cost, 0)}</td>
                  <td>{eur(o.deposit, 0)} on {day(o.depositDate)}</td>
                  <td>{eur(o.deposit, 0)} on {day(o.balanceDate)}</td>
                  <td>{day(o.arrivalDate)}</td>
                  <td>{day(o.coversUntil)}</td>
                  <td className={`num ${o.breachesFloor ? "bad" : ""}`}>{eur(o.minCash, 0)}{o.breachesFloor ? <div className="sub">below the 1 500 € safety line</div> : null}</td>
                </tr>))}</tbody>
            </table></div>
            <p className="sub" style={{ marginTop: 10 }}>
              “Lowest cash” = the least money you would have in the bank on the way, counting ad spend and cash-on-delivery money coming in 3 days late.
              Jar price {eur(unitCost)} from the factory.
            </p>
            <details style={{ marginTop: 12 }}>
              <summary className="sub" style={{ cursor: "pointer" }}>Change the assumptions</summary>
              <form className="flex flex-wrap items-end gap-2" style={{ marginTop: 10 }}>
                <label className="sub">Cash today €<br /><input name="cash" type="number" defaultValue={cash} style={{ width: 110 }}/></label>
                <label className="sub">Jars a day<br /><input name="jpd" type="number" step="0.5" defaultValue={sp.jpd} placeholder={num(v, 1)} style={{ width: 90 }}/></label>
                <label className="sub">Sales growth % a week<br /><input name="growth" type="number" defaultValue={sp.growth ?? 25} style={{ width: 90 }}/></label>
                <label className="sub">Max jars a day<br /><input name="max" type="number" defaultValue={sp.max || 60} style={{ width: 90 }}/></label>
                <label className="sub">Ad cost per order €<br /><input name="cpa" type="number" defaultValue={cpa} style={{ width: 90 }}/></label>
                <label className="sub">Batch sizes<br /><input name="options" defaultValue={sp.options || "1500,2500,4000"} style={{ width: 140 }}/></label>
                <button type="submit">Recalculate</button>
              </form>
            </details>
          </div>
        </details>)}

      <details className="more">
        <summary>Batches made so far<span className="hint">{batches.length}</span></summary>
        <div className="body">
          {batches.length ? (<table>
              <thead><tr><th>Lot</th><th className="num">Jars</th><th>Status</th><th>Best before</th></tr></thead>
              <tbody>{batches.map((b) => <tr key={b.id}><td>{b.id}</td><td className="num">{b.qty}</td><td>{b.status}</td><td>{b.expiry}</td></tr>)}</tbody>
            </table>) : <p className="empty">No batches recorded.</p>}
        </div>
      </details>
    </main>);
}
