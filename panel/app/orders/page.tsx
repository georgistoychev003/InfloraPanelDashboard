import { Page, Card, Empty } from "../components/ui";
import { safeSelect, eur } from "../lib/data";
import { parcelStage } from "../../lib/shared/repeats.mjs";
export const dynamic = "force-dynamic";
export default async function Orders() {
    const orders = await safeSelect("orders", { order: "created_at.desc", limit: 200 });
    const refused = orders.filter((o) => o.refused).length;
    const cod = orders.filter((o) => o.payment === "cod").length;
    return (<Page title="Orders" sub="Shopify BG (hourly sync) + eushipments delivery status. COD refusals feed the unit economics refusal rate.">
      <Card>
        {orders.length ? (<>
            <p className="mb-2 text-sm">{orders.length} orders · COD {cod} · refused {refused} ({orders.length ? Math.round((refused / Math.max(1, cod)) * 100) : 0}% of COD)</p>
            <div className="scroll-x"><table><thead><tr><th>Order</th><th>Date</th><th className="num">Total</th><th className="num">Jars</th><th>Pay</th><th>Delivery</th><th>Campaign</th></tr></thead>
              <tbody>{orders.map((o) => <tr key={o.id}><td>{o.name}</td><td>{new Date(o.created_at).toLocaleString("bg-BG")}</td><td className="num">{eur(+o.total)}</td><td className="num">{o.jars}</td><td>{o.payment}</td><td>{(() => { const st = parcelStage(o); return <span className={st.tone}>{st.text}</span>; })()}</td><td className="muted">{o.utm_campaign || "–"}</td></tr>)}</tbody></table></div>
          </>) : <Empty>No orders synced yet. Shopify sync arrives in Phase 5 (<code>tools/sync-shopify.mjs</code>).</Empty>}
      </Card>
    </Page>);
}
