import { Page, Card, Empty } from "../components/ui";
import { safeSelect, eur, num } from "../lib/data";
import { experimentTotals } from "../../lib/shared/brain.mjs";
export const dynamic = "force-dynamic";
export default async function Tests() {
    const [batches, exps, metrics, proposals] = await Promise.all([
        safeSelect("batches"), safeSelect("experiments"), safeSelect("metrics_daily"), safeSelect("gate_proposals", { order: "created_at.desc", limit: 100 }),
    ]);
    const totals = experimentTotals(exps, metrics);
    const open = proposals.filter((p) => p.status === "proposed");
    return (<Page title="Tests" sub="ABO testing (one ad set per concept) · ZOMBIE CBO graveyard with cost cap · SECOND-CHANCE CBO for no-spend ads. Gates are pre-committed per batch; proposals are approved by the operator, never auto-executed.">
      <Card title={`Gate proposals awaiting approval (${open.length})`}>
        {open.length ? <table><thead><tr><th>When</th><th>Action</th><th>Target</th><th>Reason</th><th>Approve in terminal</th></tr></thead>
          <tbody>{open.map((p) => <tr key={p.id}><td>{new Date(p.created_at).toLocaleString("bg-BG")}</td><td><span className="pill">{p.action}</span></td><td>{p.level} {p.meta_id} {p.experiment_id ? `(${p.experiment_id})` : ""}</td><td>{p.reason}</td><td><code>node tools/gates.mjs approve {p.id}</code></td></tr>)}</tbody></table>
            : <Empty>Nothing to decide.</Empty>}
      </Card>
      {!batches.length && <Card><Empty>No batches yet. <code>node tools/experiments.mjs batch --id=... --theme=...</code></Empty></Card>}
      {batches.map((b) => {
            const list = totals.filter((t: any) => t.batch_id === b.id);
            const g = b.gates || {};
            return (<Card key={b.id} title={`${b.id} · ${b.adset_name || ""}`} right={<span className="pill">{b.campaign_role} · {b.status}</span>}>
            <p className="muted text-xs mb-2">Kill: {eur(g.kill?.spend_no_purchase)} spend with 0 purchases, or ROAS &lt; {num(g.kill?.roas_below)} after {g.kill?.roas_min_purchases} purchases · Scale: ROAS ≥ {num(g.scale?.roas_at_least)} with ≥ {g.scale?.min_purchases} purchases · window {g.window_days} d · budget {eur(b.daily_budget, 0)}/day</p>
            {list.length ? <table><thead><tr><th>Exp</th><th>Hypothesis</th><th>Status</th><th className="num">Spend</th><th className="num">Impr.</th><th className="num">Purch.</th><th className="num">ROAS</th><th className="num">CPA</th><th>Verdict</th></tr></thead>
              <tbody>{list.map((t: any) => <tr key={t.id}><td>{t.id}</td><td style={{ maxWidth: 380 }}>{String(t.hypothesis).slice(0, 140)}</td><td><span className="pill">{t.status}</span></td><td className="num">{eur(t.spend, 0)}</td><td className="num">{t.impressions}</td><td className="num">{t.purchases}</td><td className="num">{num(t.roas)}</td><td className="num">{eur(t.cpa)}</td><td>{t.verdict || "–"}</td></tr>)}</tbody></table>
                    : <Empty>No experiments in this batch.</Empty>}
          </Card>);
        })}
    </Page>);
}
