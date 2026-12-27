import Link from "next/link";
import { Empty } from "../components/ui";
import { eur, num } from "../lib/data";
import { displayName } from "../lib/drafts";
export const when = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { timeZone: "Europe/Sofia", day: "numeric", month: "short" }) : "–");
export const STAGE: Record<string, string> = { draft: "draft", in_review: "in review", changes_requested: "changes asked", rejected: "rejected", approved: "approved", staged: "staged", live: "live", off: "off", withdrawn: "withdrawn" };
const STAGE_ORDER: Record<string, number> = { live: 0, staged: 1, approved: 2, in_review: 3, changes_requested: 4, draft: 5, off: 6, rejected: 7 };
const stageRank = (s: string) => STAGE_ORDER[s] ?? 5;
export const visibleDrafts = (t: any) => t.drafts.filter((d: any) => d.stage !== "withdrawn");
export function TestCard({ t }: {
    t: any;
}) {
    const r = t.results;
    const drafts = [...visibleDrafts(t)].sort((a: any, b: any) => stageRank(a.stage) - stageRank(b.stage));
    const sets: any[] = t.adsets || [];
    return (<details className="more" id={t.id || "none"} style={{ scrollMarginTop: 80 }}>
      <summary>
        <span>{t.id ? `${t.id} · ${t.title}` : t.title}</span>
        {t.id && <span className="pill">{t.status}{t.verdict ? ` · ${t.verdict}` : ""}</span>}
        <span className="hint">
          {t.meta_ads ? `${t.meta_ads} ad${t.meta_ads === 1 ? "" : "s"} in Meta · ${t.meta_ads_on} on · ${sets.length} ad set${sets.length === 1 ? "" : "s"}` : `${drafts.length} draft${drafts.length === 1 ? "" : "s"}, nothing in Meta yet`}
          {r ? ` · ${eur(r.spend, 0)} spent · ${r.purchases} sales · ROAS ${num(r.roas)}` : ""}
        </span>
      </summary>
      <div className="body">
        {t.id && (<dl className="kv mb-3">
            <dt>Hypothesis</dt><dd>{t.hypothesis}</dd>
            {t.angle && <><dt>Angle</dt><dd>{t.angle}{t.variable ? ` · changes: ${t.variable}` : ""}</dd></>}
            {t.why && <><dt>Why</dt><dd className="muted">{t.why}</dd></>}
            <dt>Kill</dt><dd>{t.kill_rule}</dd>
            <dt>Scale</dt><dd>{t.scale_rule}</dd>
            {(t.budget_per_day || t.adset_plan) && <><dt>Plan</dt><dd>{t.budget_per_day ? `${eur(t.budget_per_day, 0)}/day` : ""}{t.adset_plan ? ` · ${t.adset_plan}` : ""}</dd></>}
            {sets.length > 0 && <><dt>Ad sets</dt><dd>{sets.map((s: any, i: number) => <span key={s.id}>{i ? " · " : ""}<Link href={`/tests?tab=ads&s=${s.id}`}>{s.name}</Link> <span className="muted">({s.on}/{s.ads} on)</span></span>)}</dd></>}
            {t.status_saved && t.status_saved !== t.status && <><dt>Status</dt><dd className="muted">{t.status} in Meta (saved as {t.status_saved})</dd></>}
            <dt>Opened</dt><dd>{displayName(t.created_by || "")} · {when(t.created_at)}</dd>
            {r && <><dt>So far</dt><dd>{eur(r.spend, 0)} spent · {r.purchases} sales · ROAS {num(r.roas)} · {r.cpa ? `${eur(r.cpa)} a sale` : "no sale yet"}</dd></>}
            {t.learning && <><dt>Learning</dt><dd><b>{t.learning}</b></dd></>}
          </dl>)}
        {t.id && <p className="mb-3"><Link href={`/tests?tab=ads&t=${t.id}`}>Open in the ads table ›</Link></p>}
        {drafts.length ? (<div style={{ overflowX: "auto" }}>
            <table>
              <thead><tr><th>Ad</th><th>Where</th><th>Made by</th><th>Approved by</th><th>In Meta</th><th className="num">Spend</th><th className="num">Sales</th><th className="num">ROAS</th><th className="num">€/sale</th><th>Read</th></tr></thead>
              <tbody>{drafts.map((d: any) => (<tr key={d.id}>
                  <td><Link href={`/review#${d.id}`}>{d.id}</Link> {d.name}<div className="muted text-xs">{d.format} · {d.page_name}</div></td>
                  <td><span className={`pill stage-${d.stage}`}>{STAGE[d.stage] || d.stage}</span></td>
                  <td>{displayName(d.made_by || d.created_by || "")}{d.made_by && d.made_by !== d.created_by ? <div className="muted text-xs">sent by {displayName(d.created_by)}</div> : null}</td>
                  <td>{d.review?.decision === "approve" ? `${displayName(d.review.by)} · ${when(d.review.at)}` : d.review ? <span className="muted">{d.review.decision === "changes" ? "changes asked" : "rejected"} by {displayName(d.review.by)}</span> : "–"}</td>
                  <td>{d.ads.length ? <>{`${d.ads.length} ad${d.ads.length > 1 ? "s" : ""}, ${d.ads.filter((a: any) => a.effective_status === "ACTIVE").length} on`}<div className="muted text-xs">{[...new Set(d.ads.map((a: any) => a.adset_name))].join(" · ")}</div></> : "–"}</td>
                  <td className="num">{d.results ? eur(d.results.spend, 0) : "–"}</td>
                  <td className="num">{d.results ? d.results.purchases : "–"}</td>
                  <td className="num">{d.results ? num(d.results.roas) : "–"}</td>
                  <td className="num">{d.results?.cpa ? eur(d.results.cpa) : "–"}</td>
                  <td className={d.hint?.tone || ""}>{d.verdict ? <b>{d.verdict}</b> : d.hint?.text || ""}</td>
                </tr>))}</tbody>
            </table>
          </div>) : <Empty>No ads in this test yet.</Empty>}
      </div>
    </details>);
}
