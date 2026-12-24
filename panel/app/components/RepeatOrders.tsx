import { eur } from "../lib/data";
import { recordCheck } from "../repeats/actions";
import { SubmitButton } from "./SubmitButton";
import { findRepeats, parcelStage } from "../../lib/shared/repeats.mjs";
const OPEN_DAYS = 14;
const HISTORY_DAYS = 60;
type Order = Record<string, any>;
type Item = {
    order: Order;
    previous: Order[];
    reason: {
        code: string;
        tone: string;
        text: string;
    };
    stage: {
        text: string;
        tone: string;
        stoppable?: boolean;
    };
    check: Record<string, any> | null;
    open: boolean;
    missed?: boolean;
};
const sofia = (iso: string | null | undefined, withTime = true) => iso
    ? new Date(iso).toLocaleString("bg-BG", { timeZone: "Europe/Sofia", day: "numeric", month: "short", ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}) })
    : "–";
const jarsWord = (n: number) => `${n} ${n === 1 ? "jar" : "jars"}`;
const OUTCOME: Record<string, string> = { ok: "Called: real order, shipped", cancel: "Duplicate: not shipped", no_answer: "No answer yet" };
export function RepeatOrders({ orders, checks }: {
    orders: Order[];
    checks: Record<string, any>[];
}) {
    const items = findRepeats(orders, checks) as Item[];
    const now = Date.now();
    const age = (i: Item) => (now - Date.parse(i.order.created_at)) / 864e5;
    const open = items.filter((i) => i.open && age(i) <= OPEN_DAYS);
    const history = items.filter((i) => !open.includes(i) && age(i) <= HISTORY_DAYS);
    const shop = (process.env.MYSHOPIFY_DOMAIN_BG || "").split(".")[0];
    const admin = (o: Order) => shop && String(o.id).startsWith("gid://shopify/Order/") ? `https://admin.shopify.com/store/${shop}/orders/${String(o.id).split("/").pop()}` : null;
    const OrderLink = ({ o }: {
        o: Order;
    }) => {
        const href = admin(o);
        return href ? <a href={href} target="_blank" rel="noreferrer"><strong>{o.name}</strong></a> : <strong>{o.name}</strong>;
    };
    return (<section className="repeats">
      <div className="section-head">
        <h2>Repeat orders to check{open.length ? ` (${open.length})` : ""}</h2>
        <span className="sub">Cash-on-delivery orders from someone who already ordered. Call them before the parcel is packed.</span>
      </div>

      {!open.length ? (<div className="rep rep-none"><span className="dot ok">✓</span>No repeat cash-on-delivery orders waiting.</div>) : open.map((i) => {
            const o = i.order;
            return (<article key={o.id} className={`rep tone-${i.reason.tone}`}>
            <div className="rep-top">
              <span className={`dot ${i.reason.tone}`}>!</span>
              <OrderLink o={o}/>
              <span className="sub">{sofia(o.created_at)} · {jarsWord(o.jars)} · {eur(+o.total)}</span>
              <span className={`pill stage ${i.stage.tone}`}>{i.stage.text}</span>
            </div>
            <p className="rep-why">{i.reason.text}</p>
            <div className="rep-who">
              {o.ship_name || "–"}
              {o.ship_phone && <> · <a href={`tel:${String(o.ship_phone).replace(/[^\d+]/g, "")}`}>{o.ship_phone}</a></>}
              {o.ship_city && <> · {o.ship_city}</>}
            </div>
            <ul className="rep-prev">
              {i.previous.map((p) => {
                    const st = parcelStage(p);
                    return <li key={p.id}><OrderLink o={p}/> · {sofia(p.created_at, false)} · {jarsWord(p.jars)} · {p.payment === "card" ? "card" : "cash on delivery"} · <span className={st.tone}>{st.text}</span></li>;
                })}
            </ul>
            {i.check?.outcome === "no_answer" && <p className="sub">No answer {sofia(i.check.at)}{i.check.note ? `: ${i.check.note}` : ""}</p>}
            <form action={recordCheck} className="rep-act">
              <input type="hidden" name="id" value={o.id}/>
              <input type="hidden" name="name" value={o.name}/>
              <input name="note" placeholder="Note (optional)" maxLength={300} defaultValue={i.check?.note || ""}/>
              <SubmitButton name="outcome" value="ok">Called: ship it</SubmitButton>
              <SubmitButton name="outcome" value="cancel" className="danger">Duplicate: don’t ship</SubmitButton>
              <SubmitButton name="outcome" value="no_answer" className="ghost">No answer</SubmitButton>
            </form>
          </article>);
        })}

      {history.length > 0 && (<details className="more">
          <summary>Checked and older<span className="hint">{history.length} in the last {HISTORY_DAYS} days</span></summary>
          <div className="body scroll-x">
            <table>
              <thead><tr><th>Order</th><th>Ordered</th><th>Why it was flagged</th><th>Parcel now</th><th>Outcome</th><th></th></tr></thead>
              <tbody>{history.map((i) => (<tr key={i.order.id}>
                  <td className="nowrap"><OrderLink o={i.order}/></td>
                  <td className="nowrap">{sofia(i.order.created_at)}</td>
                  <td>{i.reason.text}</td>
                  <td className={i.stage.tone}>{i.stage.text}</td>
                  <td>{i.check?.outcome ? <>{OUTCOME[i.check.outcome]}<span className="sub"> · {sofia(i.check.at)}</span>{i.check.note ? <div className="sub">{i.check.note}</div> : null}</> : <span className="warn">{i.stage.stoppable ? "Never checked" : "Left the warehouse before anyone checked"}</span>}</td>
                  <td>
                    <form action={recordCheck}>
                      <input type="hidden" name="id" value={i.order.id}/>
                      <input type="hidden" name="name" value={i.order.name}/>
                      <SubmitButton name="outcome" value={i.check?.outcome ? "reopen" : "ok"} className="ghost">{i.check?.outcome ? "Reopen" : "Mark checked"}</SubmitButton>
                    </form>
                  </td>
                </tr>))}</tbody>
            </table>
          </div>
        </details>)}
    </section>);
}
