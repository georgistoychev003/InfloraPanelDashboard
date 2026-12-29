import { eur, pct } from "../lib/data";
import { codMoney, LATE_DAYS } from "../../lib/shared/cod-money.mjs";
import { parcelStage } from "../../lib/shared/repeats.mjs";
type Order = Record<string, any>;
type Money = {
    confirmed: {
        count: number;
        eur: number;
        weekCount: number;
        weekEur: number;
    };
    pickedUp: {
        count: number;
        eur: number;
        late: {
            order: Order;
            days: number;
        }[];
    };
    out: {
        count: number;
        eur: number;
        officeCount: number;
        officeEur: number;
        expectedEur: number | null;
        rate: number | null;
    };
    back: {
        count: number;
        eur: number;
        list: Order[];
    };
    byCourier: {
        courier: string;
        payer: string;
        paidCount: number;
        paidEur: number;
        waitingCount: number;
        waitingEur: number;
        lateCount: number;
        lateEur: number;
        oldestWaitingDays: number | null;
        outCount: number;
        outEur: number;
        medianDaysToBank: number | null;
        maxDaysToBank: number | null;
        measured: number;
    }[];
    payouts: {
        count: number;
        readAt: string | null;
    };
};
const e0 = (x: number | null | undefined) => eur(x, 0);
const parcels = (n: number) => `${n} ${n === 1 ? "parcel" : "parcels"}`;
const day = (s: string | null | undefined) => s
    ? new Date(`${String(s).replace(" ", "T")}+02:00`).toLocaleDateString("bg-BG", { timeZone: "Europe/Sofia", day: "numeric", month: "short" })
    : "–";
const dayCount = (n: number | null) => (n == null ? "–" : n === 0 ? "same day" : `${n} ${n === 1 ? "day" : "days"}`);
export function CodMoney({ orders, payouts = [] }: {
    orders: Order[];
    payouts?: Record<string, any>[];
}) {
    const m = codMoney(orders, payouts) as Money;
    const econt = m.byCourier.find((c) => c.courier === "Econt");
    const econtStale = !!econt && (econt.waitingCount > 0 || econt.outCount > 0)
        && (!m.payouts.readAt || Date.now() - Date.parse(m.payouts.readAt) > 2 * 864e5);
    const shop = (process.env.MYSHOPIFY_DOMAIN_BG || "").split(".")[0];
    const OrderLink = ({ o }: {
        o: Order;
    }) => shop && String(o.id).startsWith("gid://shopify/Order/")
        ? <a href={`https://admin.shopify.com/store/${shop}/orders/${String(o.id).split("/").pop()}`} target="_blank" rel="noreferrer"><strong>{o.name}</strong></a>
        : <strong>{o.name}</strong>;
    return (<section className="cash">
      <div className="section-head">
        <h2>Cash-on-delivery money</h2>
        <span className="sub">Where the cash from every cash-on-delivery order is right now. Card orders are paid upfront and not counted here.</span>
      </div>

      <div className="headline">
        <div className="hl">
          <div className="hl-label">Paid out to the bank</div>
          <div className="hl-value good">{e0(m.confirmed.eur)}</div>
          <div className="hl-note">{parcels(m.confirmed.count)} · {e0(m.confirmed.weekEur)} of it in the last 7 days. Speedy and Pigeon money comes through eushipments; Econt pays the bank directly.</div>
        </div>
        <div className="hl">
          <div className="hl-label">Picked up, money not here yet</div>
          <div className={`hl-value ${m.pickedUp.late.length ? "warn" : ""}`}>{e0(m.pickedUp.eur)}</div>
          <div className="hl-note">
            {parcels(m.pickedUp.count)}. The customer paid the courier; see below how fast each courier pays.
            {m.pickedUp.late.length > 0 && <> <strong className="warn">{m.pickedUp.late.length} waiting {LATE_DAYS}+ days.</strong></>}
          </div>
        </div>
        <div className="hl">
          <div className="hl-label">Still with the courier</div>
          <div className="hl-value">{e0(m.out.eur)}</div>
          <div className="hl-note">
            {parcels(m.out.count)}, {m.out.officeCount} of them ({e0(m.out.officeEur)}) waiting at a courier office.
            {m.out.expectedEur != null && <> Expect about {e0(m.out.expectedEur)} if {pct(m.out.rate)} get picked up, like so far.</>}
          </div>
        </div>
        <div className="hl">
          <div className="hl-label">Came back, no money</div>
          <div className={`hl-value ${m.back.count ? "bad" : ""}`}>{e0(m.back.eur)}</div>
          <div className="hl-note">{parcels(m.back.count)} not picked up and sent back. Tagged „Върната пратка“ and archived in Shopify by the sync.</div>
        </div>
      </div>

      {econtStale && (<p className="sub warn">Econt payouts last read {m.payouts.readAt ? new Date(m.payouts.readAt).toLocaleDateString("bg-BG", { timeZone: "Europe/Sofia", day: "numeric", month: "short" }) : "never"}: Econt money paid since then still shows as waiting. Run tools/econt-payouts.mjs.</p>)}

      {m.byCourier.length > 0 && (<details className="more" open>
          <summary>How fast each courier pays<span className="hint">days from the customer picking up to money in the bank</span></summary>
          <div className="body scroll-x">
            <table>
              <thead><tr><th>Courier</th><th>Paid by</th><th className="num">Usually</th><th className="num">Slowest</th><th className="num">Waiting now</th><th className="num">{LATE_DAYS}+ days</th><th className="num">Still out</th></tr></thead>
              <tbody>{m.byCourier.map((c) => (<tr key={c.courier}>
                  <td className="nowrap"><strong>{c.courier}</strong></td><td>{c.payer}</td>
                  <td className="num">{dayCount(c.medianDaysToBank)}</td><td className="num">{dayCount(c.maxDaysToBank)}</td>
                  <td className="num">{c.waitingCount ? `${e0(c.waitingEur)} · ${c.waitingCount}` : "–"}</td>
                  <td className={`num ${c.lateCount ? "warn" : ""}`}>{c.lateCount ? `${e0(c.lateEur)} · ${c.lateCount}` : "–"}</td>
                  <td className="num">{c.outCount ? `${e0(c.outEur)} · ${c.outCount}` : "–"}</td>
                </tr>))}</tbody>
            </table>
            <p className="sub">Usually = median over {m.byCourier.reduce((s, c) => s + c.measured, 0)} paid parcels. Calendar days: weekends and holidays add to them.</p>
          </div>
        </details>)}

      {m.pickedUp.late.length > 0 && (<details className="more" open>
          <summary>Picked up {LATE_DAYS}+ days ago, money not here yet<span className="hint">ask whoever pays that courier</span></summary>
          <div className="body scroll-x">
            <table>
              <thead><tr><th>Order</th><th>Courier</th><th>Picked up</th><th>Days</th><th className="num">Amount</th></tr></thead>
              <tbody>{m.pickedUp.late.map(({ order: o, days }) => (<tr key={o.id}><td className="nowrap"><OrderLink o={o}/></td><td>{o.courier || "–"}</td><td>{day(o.courier_at)}</td><td className="warn">{days}</td><td className="num">{eur(+o.total)}</td></tr>))}</tbody>
            </table>
          </div>
        </details>)}

      {m.back.count > 0 && (<details className="more">
          <summary>Parcels that came back<span className="hint">{parcels(m.back.count)} · {e0(m.back.eur)}</span></summary>
          <div className="body scroll-x">
            <table>
              <thead><tr><th>Order</th><th>Came back</th><th>What happened</th><th className="num">Amount</th></tr></thead>
              <tbody>{m.back.list.map((o) => (<tr key={o.id}><td className="nowrap"><OrderLink o={o}/></td><td>{day(o.courier_at)}</td><td>{parcelStage(o).text}</td><td className="num">{eur(+o.total)}</td></tr>))}</tbody>
            </table>
          </div>
        </details>)}
    </section>);
}
