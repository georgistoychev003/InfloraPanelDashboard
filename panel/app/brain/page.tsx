import { Page, Card, Empty } from "../components/ui";
import { safeSelect, eur, num, pct } from "../lib/data";
import { experimentTotals, byVariable } from "../../lib/shared/brain.mjs";
export const dynamic = "force-dynamic";
export default async function Brain() {
    const [exps, metrics] = await Promise.all([safeSelect("experiments"), safeSelect("metrics_daily")]);
    const totals = experimentTotals(exps, metrics);
    const rows = byVariable(totals);
    const groups = new Map<string, any[]>();
    for (const r of rows)
        groups.set(r.variable, [...(groups.get(r.variable) || []), r]);
    const learnings = totals.filter((t: any) => t.learning).sort((a: any, b: any) => String(b.ended_at || "").localeCompare(String(a.ended_at || "")));
    return (<Page title="Creative brain" sub="Every variable we have tested, across every experiment. Untested = under 1,000 impressions (not a loss). The creative-strategist reads this before every new pick.">
      {!rows.length && <Card><Empty>No experiments yet. The first batch fills this.</Empty></Card>}
      {[...groups.entries()].map(([variable, list]) => (<Card key={variable} title={variable}>
          <div className="scroll-x"><table>
            <thead><tr><th>Value</th><th className="num">Tests</th><th className="num">Wins</th><th className="num">Kills</th><th className="num">Untested</th><th className="num">Win rate</th><th className="num">Spend</th><th className="num">Purch.</th><th className="num">ROAS</th><th className="num">CPA</th><th className="num">Hook rate</th></tr></thead>
            <tbody>{list.map((r) => (<tr key={r.value}>
                <td>{r.value}</td><td className="num">{r.tests}</td><td className="num good">{r.wins}</td><td className="num bad">{r.kills}</td><td className="num muted">{r.untested}</td>
                <td className="num">{pct(r.winRate)}</td><td className="num">{eur(r.spend, 0)}</td><td className="num">{r.purchases}</td><td className="num">{num(r.roas)}</td><td className="num">{eur(r.cpa)}</td><td className="num">{pct(r.hookRate, 1)}</td>
              </tr>))}</tbody>
          </table></div>
        </Card>))}
      <Card title="Learnings (newest first)">
        {learnings.length ? <ul className="list-disc pl-5 space-y-1">{learnings.map((t: any) => <li key={t.id}><strong>{t.id}</strong> <span className="pill">{t.verdict}</span> {t.learning}</li>)}</ul> : <Empty>Postmortems land here when a test is decided.</Empty>}
      </Card>
    </Page>);
}
