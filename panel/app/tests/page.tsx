import Link from "next/link";
import { Page, Card, Empty, Grid, Stat } from "../components/ui";
import { safeSelect, eur, num } from "../lib/data";
import { APPROVALS_SINCE, approvers, displayName } from "../lib/drafts";
import { experimentTotals } from "../../lib/shared/brain.mjs";
import { board, unreviewedAds } from "../../lib/shared/approvals.mjs";
export const dynamic = "force-dynamic";
const when = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { timeZone: "Europe/Sofia", day: "numeric", month: "short" }) : "–");
const STAGE: Record<string, string> = { draft: "draft", in_review: "in review", changes_requested: "changes asked", rejected: "rejected", approved: "approved", staged: "staged", live: "live", off: "off", withdrawn: "withdrawn" };
const STAGE_ORDER: Record<string, number> = { live: 0, staged: 1, approved: 2, in_review: 3, changes_requested: 4, draft: 5, off: 6, rejected: 7 };
const stageRank = (s: string) => STAGE_ORDER[s] ?? 5;
const visibleDrafts = (t: any) => t.drafts.filter((d: any) => d.stage !== "withdrawn");
const liveCount = (t: any) => visibleDrafts(t).filter((d: any) => d.stage === "live").length;
function TestCard({ t }: {
    t: any;
}) {
    const r = t.results;
    const drafts = [...visibleDrafts(t)].sort((a: any, b: any) => stageRank(a.stage) - stageRank(b.stage));
    const on = drafts.filter((d: any) => d.stage === "live").length, off = drafts.filter((d: any) => d.stage === "off").length;
    return (<details className="more" id={t.id || "none"} style={{ scrollMarginTop: 80 }}>
      <summary>
        <span>{t.id ? `${t.id} · ${t.title}` : t.title}</span>
        {t.id && <span className="pill">{t.status}{t.verdict ? ` · ${t.verdict}` : ""}</span>}
        <span className="hint">
          {drafts.length} ad{drafts.length === 1 ? "" : "s"} · {on} live{off ? ` · ${off} off` : ""}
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
          <dt>Opened</dt><dd>{displayName(t.created_by || "")} · {when(t.created_at)}</dd>
          {r && <><dt>So far</dt><dd>{eur(r.spend, 0)} spent · {r.purchases} sales · ROAS {num(r.roas)} · {r.cpa ? `${eur(r.cpa)} a sale` : "no sale yet"}</dd></>}
          {t.learning && <><dt>Learning</dt><dd><b>{t.learning}</b></dd></>}
        </dl>)}
      {drafts.length ? (<div style={{ overflowX: "auto" }}>
          <table>
            <thead><tr><th>Ad</th><th>Where</th><th>Made by</th><th>Approved by</th><th>In Meta</th><th className="num">Spend</th><th className="num">Sales</th><th className="num">ROAS</th><th className="num">€/sale</th><th>Read</th></tr></thead>
            <tbody>{drafts.map((d: any) => (<tr key={d.id}>
                <td><Link href={`/review#${d.id}`}>{d.id}</Link> {d.name}<div className="muted text-xs">{d.format} · {d.page_name}</div></td>
                <td><span className={`pill stage-${d.stage}`}>{STAGE[d.stage] || d.stage}</span></td>
                <td>{displayName(d.made_by || d.created_by || "")}{d.made_by && d.made_by !== d.created_by ? <div className="muted text-xs">sent by {displayName(d.created_by)}</div> : null}</td>
                <td>{d.review?.decision === "approve" ? `${displayName(d.review.by)} · ${when(d.review.at)}` : d.review ? <span className="muted">{d.review.decision === "changes" ? "changes asked" : "rejected"} by {displayName(d.review.by)}</span> : "–"}</td>
                <td>{d.ads.length ? `${d.ads.length} ad${d.ads.length > 1 ? "s" : ""}, ${d.ads.filter((a: any) => a.effective_status === "ACTIVE").length} on` : "–"}</td>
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
export default async function Tests({ searchParams }: {
    searchParams: Promise<{
        by?: string;
    }>;
}) {
    const sp = await searchParams;
    const people = approvers();
    const by = sp.by && people.includes(sp.by) ? sp.by : null;
    const maker = (d: any) => d.made_by || d.created_by;
    const [tests, drafts, ads, metrics, batches, exps, proposals] = await Promise.all([
        safeSelect("tests"), safeSelect("ad_drafts"), safeSelect("ads"), safeSelect("metrics_daily"),
        safeSelect("batches"), safeSelect("experiments"), safeSelect("gate_proposals", { order: "created_at.desc", limit: 100 }),
    ]);
    const full: any[] = (board as any)({ tests: [...tests].sort((a: any, b: any) => String(b.created_at).localeCompare(String(a.created_at))), drafts, ads, metrics });
    const everyAd = full.flatMap((t) => t.drafts).filter((d: any) => d.stage !== "withdrawn");
    const perPerson = people.map((p) => {
        const mine = everyAd.filter((d: any) => maker(d) === p), res = mine.map((d: any) => d.results).filter(Boolean);
        const spend = res.reduce((n: number, r: any) => n + (r.spend || 0), 0), sales = res.reduce((n: number, r: any) => n + (r.purchases || 0), 0);
        return { p, ads: mine.length, waiting: mine.filter((d: any) => ["in_review", "approved"].includes(d.stage)).length, live: mine.filter((d: any) => d.stage === "live").length, spend, sales };
    });
    const list = by ? full.map((t) => ({ ...t, drafts: t.drafts.filter((d: any) => maker(d) === by) })).filter((t) => t.drafts.length) : full;
    const open = list.filter((t) => t.status !== "decided").sort((a, b) => Number(liveCount(b) > 0) - Number(liveCount(a) > 0));
    const decided = list.filter((t) => t.status === "decided");
    const all = list.flatMap((t) => t.drafts);
    const unreviewed: any[] = (unreviewedAds as any)({ drafts, ads, since: APPROVALS_SINCE });
    const waiting = all.filter((d) => d.stage === "in_review").length, toStage = all.filter((d) => d.stage === "approved").length, live = all.filter((d) => d.stage === "live").length;
    const totals = experimentTotals(exps, metrics);
    const pending = proposals.filter((p) => p.status === "proposed");
    return (<Page title="Tests" sub="Each test: what we believe, how we judge it, and every ad in it from draft to verdict. New ads are made with test_create and draft_submit from either Claude, approved on Review, and staged only by the operator's Claude Code.">
      <Grid>
        <Stat label="Waiting for review" value={<Link href="/review">{waiting}</Link>} tone={waiting ? "warn" : undefined}/>
        <Stat label="Approved, not staged" value={toStage}/>
        <Stat label="Live ads from tests" value={live} tone={live ? "good" : undefined}/>
        <Stat label="Live without approval" value={unreviewed.length} tone={unreviewed.length ? "bad" : "good"} hint={`new posts since ${when(APPROVALS_SINCE)}`}/>
      </Grid>

      <Card title="Who made what" right={<span style={{ display: "flex", gap: 6 }}>
        <Link href="/tests" className="pill" style={!by ? { fontWeight: 700, outline: "2px solid currentColor" } : undefined}>Everyone</Link>
        {people.map((p) => <Link key={p} href={`/tests?by=${encodeURIComponent(p)}`} className="pill" style={by === p ? { fontWeight: 700, outline: "2px solid currentColor" } : undefined}>{displayName(p)}</Link>)}
      </span>}>
        <table><thead><tr><th>Made by</th><th className="num">Ads</th><th className="num">Waiting</th><th className="num">Live</th><th className="num">Spend</th><th className="num">Sales</th><th className="num">€/sale</th></tr></thead>
          <tbody>{perPerson.map((r) => <tr key={r.p}><td><Link href={`/tests?by=${encodeURIComponent(r.p)}`}>{displayName(r.p)}</Link></td><td className="num">{r.ads}</td><td className="num">{r.waiting}</td><td className="num">{r.live}</td><td className="num">{eur(r.spend, 0)}</td><td className="num">{r.sales}</td><td className="num">{r.sales ? eur(r.spend / r.sales) : "–"}</td></tr>)}</tbody></table>
        <p className="muted text-xs mt-2">Ads that went through Review (since {when(APPROVALS_SINCE)}). Winners “Made by” uses the same rule; older ads count as Both.{by ? ` Showing only ${displayName(by)}'s ads below.` : ""}</p>
      </Card>

      {unreviewed.length > 0 && (<Card title="Ads that went live without an approved draft">
          <p className="muted text-xs mb-2">New posts in Meta that match no approved draft. Check them, then submit them as drafts so they get read and tracked.</p>
          <table><thead><tr><th>Ad</th><th>Ad set</th><th>Page</th><th>Status</th><th>Made</th></tr></thead>
            <tbody>{unreviewed.map((a) => <tr key={a.id}><td>{a.name}</td><td>{a.adset_name}</td><td>{a.page_name}</td><td>{a.effective_status}</td><td>{when(a.created_time)}</td></tr>)}</tbody></table>
        </Card>)}

      {!open.length && <Card><Empty>No open tests. Ask either Claude to open one (test_create) with a hypothesis and the ads for it.</Empty></Card>}
      <div className="space-y-3">{open.map((t) => <TestCard key={t.id || "none"} t={t}/>)}</div>

      {decided.length > 0 && (<details className="card">
          <summary className="font-semibold">Decided tests ({decided.length})</summary>
          <div className="mt-3 space-y-3">{decided.map((t) => <TestCard key={t.id} t={t}/>)}</div>
        </details>)}

      {(batches.length > 0 || pending.length > 0) && (<details className="card">
          <summary className="font-semibold">Old tracker: batches, experiments and gate proposals</summary>
          {pending.length > 0 && <table className="mt-3"><thead><tr><th>When</th><th>Action</th><th>Target</th><th>Reason</th><th>Approve in terminal</th></tr></thead>
            <tbody>{pending.map((p) => <tr key={p.id}><td>{new Date(p.created_at).toLocaleString("bg-BG")}</td><td><span className="pill">{p.action}</span></td><td>{p.level} {p.meta_id}</td><td>{p.reason}</td><td><code>node tools/gates.mjs approve {p.id}</code></td></tr>)}</tbody></table>}
          {batches.map((b) => {
                const rows = totals.filter((x: any) => x.batch_id === b.id);
                return <div key={b.id} className="mt-3"><b>{b.id}</b> · {b.adset_name} <span className="muted">({rows.length} experiments)</span></div>;
            })}
        </details>)}
    </Page>);
}
