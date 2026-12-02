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
};
const e0 = (x: number | null | undefined) => eur(x, 0);
const parcels = (n: number) => `${n} ${n === 1 ? "parcel" : "parcels"}`;
const day = (s: string | null | undefined) => s
    ? new Date(`${String(s).replace(" ", "T")}+02:00`).toLocaleDateString("bg-BG", { timeZone: "Europe/Sofia", day: "numeric", month: "short" })
    : "–";
export function CodMoney({ orders }: {
    orders: Order[];
}) {
    const m = codMoney(orders) as Money;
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
          <div className="hl-label">Paid, confirmed by eushipments</div>
          <div className="hl-value good">{e0(m.confirmed.eur)}</div>
          <div className="hl-note">{parcels(m.confirmed.count)} · {e0(m.confirmed.weekEur)} of it confirmed in the last 7 days. eushipments marks these paid in Shopify.</div>
        </div>
        <div className="hl">
          <div className="hl-label">Picked up, waiting for confirmation</div>
          <div className={`hl-value ${m.pickedUp.late.length ? "warn" : ""}`}>{e0(m.pickedUp.eur)}</div>
          <div className="hl-note">
            {parcels(m.pickedUp.count)}. The customer paid the courier; eushipments usually confirms within 1 to 4 days.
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

      {m.pickedUp.late.length > 0 && (<details className="more" open>
          <summary>Picked up {LATE_DAYS}+ days ago, still not confirmed<span className="hint">ask eushipments about these</span></summary>
          <div className="body scroll-x">
            <table>
              <thead><tr><th>Order</th><th>Picked up</th><th>Days</th><th className="num">Amount</th></tr></thead>
              <tbody>{m.pickedUp.late.map(({ order: o, days }) => (<tr key={o.id}><td className="nowrap"><OrderLink o={o}/></td><td>{day(o.courier_at)}</td><td className="warn">{days}</td><td className="num">{eur(+o.total)}</td></tr>))}</tbody>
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
