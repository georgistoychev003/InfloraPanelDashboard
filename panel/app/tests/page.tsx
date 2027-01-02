import Link from "next/link";
import type { ReactNode } from "react";
import { Empty } from "../components/ui";
import { safeSelect, eur, num, metaDay } from "../lib/data";
import { APPROVALS_SINCE, approvers, displayName } from "../lib/drafts";
import { board, unreviewedAds } from "../../lib/shared/approvals.mjs";
import { adsManager, totals } from "../../lib/shared/ads-manager.mjs";
import { TestCard, STAGE, when, visibleDrafts } from "./TestCard";
import { AdThumb } from "./AdThumb";
export const dynamic = "force-dynamic";
type Tab = "campaigns" | "adsets" | "ads" | "drafts";
type SP = Promise<{
    tab?: string;
    c?: string;
    s?: string;
    t?: string;
    r?: string;
    show?: string;
    q?: string;
    by?: string;
    sort?: string;
    dir?: string;
}>;
const shortDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const RANGES: Record<string, {
    label: string;
    back: number | null;
    end?: number;
}> = {
    today: { label: "Today", back: 0 },
    yesterday: { label: "Yesterday", back: 1, end: 1 },
    "3": { label: "Last 3 days", back: 2 },
    "7": { label: "Last 7 days", back: 6 },
    "14": { label: "Last 14 days", back: 13 },
    "30": { label: "Last 30 days", back: 29 },
    life: { label: "Lifetime", back: null },
};
const SHOW: Record<string, string> = { delivered: "On or spent", on: "Active only", all: "All" };
const int = (x: number | null | undefined) => (x == null ? "–" : new Intl.NumberFormat("bg-BG").format(x));
const pctx = (x: number | null | undefined) => (x == null ? "–" : `${num(x)}%`);
type Col = {
    k: string;
    label: string;
    levels: Tab[];
    num?: boolean;
    cell: (r: any) => ReactNode;
    sort?: (r: any) => number | string | null;
};
const COLS: Col[] = [
    { k: "delivery", label: "Delivery", levels: ["campaigns", "adsets", "ads"], cell: (r) => <Delivery r={r}/>, sort: (r) => (r.delivery === "Active" ? 0 : 1) },
    { k: "test", label: "Test", levels: ["adsets", "ads"], cell: (r) => <TestChips ids={r.test_ids}/>, sort: (r) => r.test_ids?.[0] || "~" },
    { k: "budget", label: "Budget", levels: ["campaigns", "adsets"], num: true, cell: (r) => <Budget r={r}/>, sort: (r) => r.daily_budget ?? r.adset_budgets ?? 0 },
    { k: "purchases", label: "Results", levels: ["campaigns", "adsets", "ads"], num: true, cell: (r) => <>{r.purchases ? <b>{r.purchases}</b> : <span className="muted">–</span>}<div className="am-sub">Purchases</div></>, sort: (r) => r.purchases },
    { k: "cpa", label: "Cost per result", levels: ["campaigns", "adsets", "ads"], num: true, cell: (r) => (r.cpa != null ? eur(r.cpa) : <span className="muted">–</span>), sort: (r) => r.cpa ?? 1e9 },
    { k: "spend", label: "Amount spent", levels: ["campaigns", "adsets", "ads"], num: true, cell: (r) => eur(r.spend), sort: (r) => r.spend },
    { k: "roas", label: "ROAS", levels: ["campaigns", "adsets", "ads"], num: true, cell: (r) => <span className={r.roas == null ? "muted" : r.roas >= 2.12 ? "good" : ""}>{num(r.roas)}</span>, sort: (r) => r.roas ?? -1 },
    { k: "revenue", label: "Purchases value", levels: ["campaigns", "adsets", "ads"], num: true, cell: (r) => eur(r.revenue), sort: (r) => r.revenue },
    { k: "impressions", label: "Impressions", levels: ["campaigns", "adsets", "ads"], num: true, cell: (r) => int(r.impressions), sort: (r) => r.impressions },
    { k: "cpm", label: "CPM", levels: ["campaigns", "adsets", "ads"], num: true, cell: (r) => eur(r.cpm), sort: (r) => r.cpm ?? 0 },
    { k: "link_clicks", label: "Link clicks", levels: ["campaigns", "adsets", "ads"], num: true, cell: (r) => int(r.link_clicks), sort: (r) => r.link_clicks },
    { k: "ctr", label: "CTR (link)", levels: ["campaigns", "adsets", "ads"], num: true, cell: (r) => pctx(r.ctr), sort: (r) => r.ctr ?? 0 },
    { k: "cpc", label: "CPC (link)", levels: ["campaigns", "adsets", "ads"], num: true, cell: (r) => eur(r.cpc), sort: (r) => r.cpc ?? 1e9 },
    { k: "atc", label: "Adds to cart", levels: ["campaigns", "adsets", "ads"], num: true, cell: (r) => int(r.atc), sort: (r) => r.atc },
    { k: "hook_rate", label: "Hook rate", levels: ["ads"], num: true, cell: (r) => (r.hook_rate == null ? <span className="muted">–</span> : `${num(r.hook_rate * 100, 0)}%`), sort: (r) => r.hook_rate ?? -1 },
    { k: "rule", label: "Rule check (lifetime)", levels: ["adsets", "ads"], cell: (r) => (r.hint ? <span className={r.hint.tone}>{r.hint.text}</span> : <span className="muted">no spend yet</span>), sort: (r) => (r.hint?.tone === "bad" ? 0 : r.hint?.tone === "good" ? 1 : 2) },
];
function Delivery({ r }: {
    r: any;
}) {
    const tone = r.delivery === "Active" ? "on" : r.delivery === "Rejected" || r.delivery === "Error" ? "bad" : r.delivery === "In review" || r.delivery === "Processing" ? "warn" : "off";
    const sub = r.level === "campaign" ? `${r.active_adsets}/${r.adset_count} ad sets` : r.level === "adset" ? `${r.active_ads}/${r.ad_count} ads on` : r.days_with_spend ? `${r.days_with_spend} day${r.days_with_spend > 1 ? "s" : ""} spending` : null;
    return <><span className={`am-deliv ${tone}`}><i />{r.delivery}</span>{sub && <div className="am-sub">{sub}</div>}</>;
}
function Budget({ r }: {
    r: any;
}) {
    if (r.level === "campaign")
        return r.budget_kind === "campaign" ? <>{eur(r.daily_budget)}<div className="am-sub">Daily</div></> : <><span className="muted">Using ad set budget</span>{r.adset_budgets ? <div className="am-sub">{eur(r.adset_budgets)}/day on</div> : null}</>;
    return r.daily_budget ? <>{eur(r.daily_budget)}<div className="am-sub">Daily</div></> : <span className="muted">Using campaign budget</span>;
}
function TestChips({ ids }: {
    ids: string[];
}) {
    if (!ids?.length)
        return <span className="muted">–</span>;
    return <span className="am-chips">{ids.map((id) => <Link key={id} href={`/tests?tab=ads&t=${id}`} className="am-chip">{id}</Link>)}</span>;
}
function Strip({ r }: {
    r: any;
}) {
    const list: any[] = r.previews || [];
    if (!list.length)
        return null;
    return (<span className="am-strip">
      {list.map((p, i) => <AdThumb key={p.creative_id || i} cid={p.creative_id} fallback={p.thumbnail_url} video={p.format === "VIDEO"} off={!p.on} size="sm" title={`${p.name}${p.on ? "" : " (off)"}`}/>)}
      {r.previews_more ? <span className="am-strip-more">+{r.previews_more}</span> : null}
    </span>);
}
export default async function Tests({ searchParams }: {
    searchParams: SP;
}) {
    const sp = await searchParams;
    const tab: Tab = (["campaigns", "adsets", "ads", "drafts"] as Tab[]).includes(sp.tab as Tab) ? (sp.tab as Tab) : sp.s || sp.t ? "ads" : "adsets";
    const rk = sp.r && RANGES[sp.r] ? sp.r : "7";
    const show = sp.show && SHOW[sp.show] ? sp.show : "delivered";
    const people = approvers();
    const by = sp.by && people.includes(sp.by) ? sp.by : null;
    const q = (sp.q || "").trim().toLowerCase();
    const R = RANGES[rk], now = Date.now();
    const to = R.back == null ? null : metaDay(new Date(now - (R.end || 0) * 864e5));
    const from = R.back == null ? null : metaDay(new Date(now - R.back * 864e5));
    const [tests, drafts, ads, metrics] = await Promise.all([safeSelect("tests"), safeSelect("ad_drafts"), safeSelect("ads"), safeSelect("metrics_daily")]);
    const model: any = (adsManager as any)({ ads, metrics, tests, drafts, from, to });
    const full: any[] = (board as any)({ tests: [...tests].sort((a: any, b: any) => String(b.created_at).localeCompare(String(a.created_at))), drafts, ads, metrics });
    const testById = new Map<string, any>(full.filter((t) => t.id).map((t) => [t.id, t]));
    const unreviewed: any[] = (unreviewedAds as any)({ drafts, ads, since: APPROVALS_SINCE });
    const camp = sp.c ? model.campaigns.find((x: any) => x.id === sp.c) : null;
    const set = sp.s ? model.adsets.find((x: any) => x.id === sp.s) : null;
    const test = sp.t ? testById.get(sp.t) : null;
    const cId = set?.campaign_id || camp?.id || null;
    const base: any[] = tab === "campaigns" ? model.campaigns : tab === "adsets" ? model.adsets : tab === "ads" ? model.ads : [];
    const selected = base.filter((r) => (tab === "campaigns" || !cId || r.campaign_id === cId) && (tab !== "ads" || !set || r.adset_id === set.id) && (!test || tab === "campaigns" || r.test_ids?.includes(test.id)));
    const visible = (r: any) => show === "all" || r.delivery === "Active" || (show === "delivered" && r.spend > 0);
    const maker = (r: any) => !by || (tab === "ads" ? r.made_by === by : tab === "adsets" ? r.makers?.includes(by) : true);
    const matches = (r: any) => !q || [r.name, r.draft?.draft_id, ...(r.test_ids || [])].some((v) => String(v || "").toLowerCase().includes(q));
    const filtered = selected.filter((r) => maker(r) && matches(r));
    const rows = set || test ? filtered : filtered.filter(visible);
    const hidden = filtered.length - rows.length;
    const col = COLS.find((c) => c.k === sp.sort && c.levels.includes(tab));
    const dir = sp.dir === "asc" ? 1 : -1;
    const sorted = [...rows].sort((a, b) => {
        if (sp.sort === "name")
            return String(a.name).localeCompare(String(b.name)) * (sp.dir === "asc" ? -1 : 1);
        if (col?.sort) {
            const x = col.sort(a) as any, y = col.sort(b) as any;
            return (x < y ? -1 : x > y ? 1 : 0) * dir;
        }
        return Number(b.delivery === "Active") - Number(a.delivery === "Active") || (b.spend || 0) - (a.spend || 0) || String(a.name).localeCompare(String(b.name));
    });
    const tot = (totals as any)(rows);
    const qs = (patch: Record<string, string | null | undefined>) => {
        const cur: Record<string, string | undefined> = { tab, c: sp.c, s: sp.s, t: sp.t, r: rk === "7" ? undefined : rk, show: show === "delivered" ? undefined : show, q: sp.q, by: by || undefined, sort: sp.sort, dir: sp.dir };
        const u = new URLSearchParams();
        for (const [k, v] of Object.entries({ ...cur, ...patch }))
            if (v)
                u.set(k, v);
        return `/tests?${u.toString()}`;
    };
    const acct = process.env.META_AD_ACCOUNT_ID;
    const amLink = (level: Tab, id: string) => (acct && level !== "drafts" ? `https://adsmanager.facebook.com/adsmanager/manage/${level}?act=${acct}&selected_${level === "campaigns" ? "campaign" : level === "adsets" ? "adset" : "ad"}_ids=${id}` : null);
    const pipeline = full.flatMap((t) => visibleDrafts(t).map((d: any) => ({ ...d, test: t.id ? t : null })))
        .filter((d: any) => ["draft", "in_review", "changes_requested", "approved", "staged"].includes(d.stage))
        .filter((d: any) => !by || (d.made_by || d.created_by) === by)
        .filter((d: any) => !test || d.test?.id === test.id)
        .filter((d: any) => !q || [d.id, d.name, d.test?.id, d.test?.title].some((v) => String(v || "").toLowerCase().includes(q)));
    const ORDER: Record<string, number> = { approved: 0, staged: 1, in_review: 2, changes_requested: 3, draft: 4 };
    pipeline.sort((a: any, b: any) => (ORDER[a.stage] ?? 9) - (ORDER[b.stage] ?? 9) || String(a.test?.id || "~").localeCompare(String(b.test?.id || "~")));
    const waitingAll = full.flatMap((t) => visibleDrafts(t)).filter((d: any) => d.stage === "in_review" || d.stage === "approved").length;
    const pinned: any[] = test ? [test] : set ? set.test_ids.map((id: string) => testById.get(id)).filter(Boolean) : [];
    const tabLabel = (t: Tab) => t === "campaigns" ? "Campaigns"
        : t === "adsets" ? (cId ? "Ad sets for 1 campaign" : test ? `Ad sets for ${test.id}` : "Ad sets")
            : t === "ads" ? (set ? "Ads for 1 ad set" : test ? `Ads for ${test.id}` : cId ? "Ads for 1 campaign" : "Ads")
                : "Drafts";
    const ICON: Record<Tab, string> = { campaigns: "▤", adsets: "▦", ads: "▭", drafts: "✎" };
    const levelCols = COLS.filter((c) => c.levels.includes(tab));
    const sortHref = (k: string) => qs({ sort: k, dir: sp.sort === k && sp.dir !== "asc" ? "asc" : undefined });
    const noun = tab === "campaigns" ? "campaign" : tab === "adsets" ? "ad set" : "ad";
    return (<main className="am-page">
      <div className="am-head">
        <div>
          <h1>Tests</h1>
          <p className="muted text-sm">Like Ads Manager, read-only. Click a campaign to see its ad sets, an ad set to see its ads and its test. Rule checks read lifetime numbers. Days are Facebook's (Los Angeles time, a day starts 10:00 in Bulgaria), the same days Ads Manager shows.</p>
        </div>
        <details className="am-drop">
          <summary>📅 {R.label}{from ? <span className="muted"> · {from === to ? shortDay(from) : `${shortDay(from)} – ${shortDay(to!)}`}</span> : null}</summary>
          <div className="am-menu">{Object.entries(RANGES).map(([k, v]) => <Link key={k} href={qs({ r: k === "7" ? null : k })} className={k === rk ? "on" : ""}>{v.label}</Link>)}</div>
        </details>
      </div>

      {unreviewed.length > 0 && (<div className="am-alert">
          <b>{unreviewed.length} ad{unreviewed.length > 1 ? "s" : ""} went live without an approved draft.</b>{" "}
          {unreviewed.slice(0, 6).map((a) => a.name).join(", ")}{unreviewed.length > 6 ? "…" : ""}. Check them, then submit them as drafts so they get read and tracked.
        </div>)}

      <nav className="am-crumbs" aria-label="Selection">
        <Link href={qs({ tab: "campaigns", c: null, s: null, t: null })}>All campaigns</Link>
        {cId && <><span>›</span><Link href={qs({ tab: "adsets", c: cId, s: null, t: null })}>{set?.campaign_name || camp?.name}</Link></>}
        {set && <><span>›</span><b>{set.name}</b></>}
        {test && <><span>›</span><b>{test.id} · {test.title}</b></>}
        {(cId || test) && <Link href={qs({ c: null, s: null, t: null })} className="am-clear" title="Clear selection">✕ Clear</Link>}
      </nav>

      <div className="am-box">
        <div className="am-tabs" role="tablist">
          {(["campaigns", "adsets", "ads", "drafts"] as Tab[]).map((t) => (<Link key={t} role="tab" aria-selected={tab === t} href={qs({ tab: t, sort: null, dir: null, ...(t === "campaigns" ? { c: null, s: null, t: null } : t === "adsets" ? { s: null } : {}) })} className={tab === t ? "on" : ""}>
              <span aria-hidden>{ICON[t]}</span> {tabLabel(t)}
              {t === "drafts" && waitingAll ? <span className="am-count" title="In review or approved, not staged">{waitingAll}</span> : null}
            </Link>))}
        </div>

        <form className="am-filters" action="/tests">
          {Object.entries({ tab, c: sp.c, s: sp.s, t: sp.t, r: rk === "7" ? undefined : rk, by: by || undefined }).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v}/> : null))}
          <input name="q" defaultValue={sp.q || ""} placeholder={tab === "drafts" ? "Search drafts, D-…, T-…" : "Search by name, D-… or T-…"} aria-label="Search"/>
          {tab !== "drafts" && <select name="show" defaultValue={show} aria-label="Show">{Object.entries(SHOW).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}
          <button type="submit" className="ghost">Apply</button>
          <span className="am-people">
            <Link href={qs({ by: null })} className={!by ? "on" : ""}>Everyone</Link>
            {people.map((p) => <Link key={p} href={qs({ by: p })} className={by === p ? "on" : ""}>{displayName(p)}</Link>)}
          </span>
        </form>

        {pinned.map((t) => <PinnedTest key={t.id} t={t} open={pinned.length === 1}/>)}

        {tab === "drafts" ? (<div className="am-scroll">
            <table className="am-table">
              <thead><tr><th className="am-name">Draft</th><th>Test</th><th>Stage</th><th>Made by</th><th>Page</th><th>Format</th><th>Sent</th><th>Planned ad set</th></tr></thead>
              <tbody>
                {pipeline.map((d: any) => (<tr key={d.id}>
                    <td className="am-name"><Link href={`/review#${d.id}`}><b>{d.id}</b> {d.name}</Link>{d.review?.note && d.stage === "changes_requested" ? <div className="am-sub bad">“{String(d.review.note).slice(0, 120)}”</div> : null}</td>
                    <td>{d.test ? <Link href={qs({ tab: "ads", t: d.test.id, c: null, s: null })} title={d.test.title} className="am-chip">{d.test.id}</Link> : <span className="muted">–</span>}</td>
                    <td><span className={`pill stage-${d.stage}`}>{STAGE[d.stage] || d.stage}</span></td>
                    <td>{displayName(d.made_by || d.created_by || "")}</td>
                    <td>{d.page_name}</td>
                    <td>{d.format}</td>
                    <td className="nowrap">{when(d.submitted_at || d.created_at)}</td>
                    <td className="am-plan">{d.test?.adset_plan ? String(d.test.adset_plan).slice(0, 140) + (String(d.test.adset_plan).length > 140 ? "…" : "") : <span className="muted">–</span>}</td>
                  </tr>))}
              </tbody>
            </table>
            {!pipeline.length && <Empty>No drafts waiting. New ads come in with test_create and draft_submit from either Claude.</Empty>}
          </div>) : (<div className="am-scroll">
            <table className="am-table">
              <thead>
                <tr>
                  <th className="am-dotcol" aria-label="On / off"/>
                  <th className="am-name"><Link href={sortHref("name")}>{tab === "campaigns" ? "Campaign" : tab === "adsets" ? "Ad set" : "Ad"}</Link></th>
                  {levelCols.map((c) => <th key={c.k} className={c.num ? "num" : ""}><Link href={sortHref(c.k)}>{c.label}{sp.sort === c.k ? (sp.dir === "asc" ? " ↑" : " ↓") : ""}</Link></th>)}
                </tr>
              </thead>
              <tbody>
                {sorted.map((r) => (<tr key={r.id} className={r.delivery === "Active" ? "" : "am-dim"}>
                    <td className="am-dotcol"><span className={`am-dot ${r.on ? "on" : ""}`} title={r.on ? "On (switch it in Ads Manager)" : "Off (switch it in Ads Manager)"}/></td>
                    <td className="am-name">
                      <div className="am-namewrap">
                        {tab === "ads" && <AdThumb cid={r.creative_id} fallback={r.thumbnail_url} video={r.format === "VIDEO"} off={!r.on} title={r.name}/>}
                        <div>
                          {tab === "campaigns" ? <Link href={qs({ tab: "adsets", c: r.id, s: null, t: null, sort: null, dir: null })}>{r.name}</Link>
                    : tab === "adsets" ? <Link href={qs({ tab: "ads", c: r.campaign_id, s: r.id, t: null, sort: null, dir: null })}>{r.name}</Link>
                        : r.draft ? <Link href={`/review#${r.draft.draft_id}`} title="Open the approved draft">{r.name}</Link> : <span>{r.name}</span>}
                          {tab === "ads" && r.hook && <div className="am-hook" title={r.hook}>“{r.hook}”</div>}
                          {tab !== "ads" && <Strip r={r}/>}
                          <div className="am-sub">
                            {tab === "campaigns" && `${r.active_ads}/${r.ad_count} ads on`}
                            {tab === "adsets" && <>{!cId && <>{r.campaign_name} · </>}{r.makers?.length ? r.makers.map((m: string) => displayName(m)).join(" + ") : "maker not recorded"}</>}
                            {tab === "ads" && <>{r.draft ? `${r.draft.draft_id} · ${displayName(r.made_by || "")}` : "no draft"} · {r.page_name}{!set && <> · <Link href={qs({ tab: "ads", c: r.campaign_id, s: r.adset_id, t: null })}>{r.adset_name}</Link></>}</>}
                            {amLink(tab, r.id) && <> <a href={amLink(tab, r.id)!} target="_blank" rel="noreferrer" title="Open in Meta Ads Manager" className="am-ext">↗</a></>}
                          </div>
                        </div>
                      </div>
                    </td>
                    {levelCols.map((c) => <td key={c.k} className={c.num ? "num" : ""}>{c.cell(r)}</td>)}
                  </tr>))}
              </tbody>
              {rows.length > 0 && (<tfoot>
                  <tr>
                    <td className="am-dotcol"/>
                    <td className="am-name"><b>Results from {rows.length} {noun}{rows.length > 1 ? "s" : ""}</b><div className="am-sub">{R.label}{hidden ? ` · ${hidden} hidden by “${SHOW[show]}”` : ""}</div></td>
                    {levelCols.map((c) => (<td key={c.k} className={c.num ? "num" : ""}>
                        {c.k === "delivery" || c.k === "test" || c.k === "rule" ? null
                        : c.k === "budget" ? (tab === "adsets" ? <>{eur(rows.filter((r) => r.delivery === "Active").reduce((x, r) => x + (Number(r.daily_budget) || 0), 0))}<div className="am-sub">on, per day</div></> : null)
                            : c.cell({ ...tot, level: "total" })}
                      </td>))}
                  </tr>
                </tfoot>)}
            </table>
            {!rows.length && <Empty>No {noun}s {show === "all" ? "" : `${SHOW[show].toLowerCase()} `}in {R.label.toLowerCase()}.{show !== "all" ? <> <Link href={qs({ show: "all" })}>Show all</Link></> : null}</Empty>}
            {rows.length > 0 && hidden > 0 && <p className="am-more"><Link href={qs({ show: "all" })}>Show {hidden} more (off, no spend in {R.label.toLowerCase()})</Link></p>}
          </div>)}
      </div>

      <WhoMadeWhat full={full} people={people} by={by} qs={qs}/>

      <details className="more">
        <summary>All tests: hypotheses, rules and verdicts <span className="hint">{full.filter((t) => t.id && t.status !== "decided").length} open · {full.filter((t) => t.status === "decided").length} decided</span></summary>
        <div className="body space-y-3">{full.map((t) => <TestCard key={t.id || "none"} t={t}/>)}</div>
      </details>
    </main>);
}
function PinnedTest({ t, open }: {
    t: any;
    open: boolean;
}) {
    const r = t.results;
    return (<details className="am-pin" open={open}>
      <summary className="am-pin-top">
        <b>{t.id} · {t.title}</b>
        <span className="pill">{t.status}{t.verdict ? ` · ${t.verdict}` : ""}</span>
        <span className="muted text-xs">opened by {displayName(t.created_by || "")} · {when(t.created_at)}</span>
        <span className="am-pin-res">{r ? <>Lifetime, zombie copies included: <b>{eur(r.spend, 0)}</b> spent · <b>{r.purchases}</b> sale{r.purchases === 1 ? "" : "s"} · ROAS <b>{num(r.roas)}</b>{r.cpa ? ` · ${eur(r.cpa)} a sale` : ""}</> : <span className="muted">No spend yet</span>}</span>
      </summary>
      <dl className="kv">
        <dt>Hypothesis</dt><dd>{t.hypothesis}</dd>
        {t.angle && <><dt>Angle</dt><dd>{t.angle}{t.variable ? ` · changes: ${t.variable}` : ""}</dd></>}
        <dt>Kill</dt><dd>{t.kill_rule || <span className="muted">house rule</span>}</dd>
        <dt>Scale</dt><dd>{t.scale_rule || <span className="muted">house rule</span>}</dd>
        {t.learning && <><dt>Learning</dt><dd><b>{t.learning}</b></dd></>}
      </dl>
      <Link href={`/tests?tab=drafts&t=${t.id}`} className="text-sm">Drafts in this test ›</Link>
    </details>);
}
function WhoMadeWhat({ full, people, by, qs }: {
    full: any[];
    people: string[];
    by: string | null;
    qs: (p: Record<string, string | null>) => string;
}) {
    const maker = (d: any) => d.made_by || d.created_by;
    const everyAd = full.flatMap((t) => t.drafts).filter((d: any) => d.stage !== "withdrawn");
    const rows = people.map((p) => {
        const mine = everyAd.filter((d: any) => maker(d) === p), res = mine.map((d: any) => d.results).filter(Boolean);
        const spend = res.reduce((n: number, r: any) => n + (r.spend || 0), 0), sales = res.reduce((n: number, r: any) => n + (r.purchases || 0), 0);
        return { p, ads: mine.length, waiting: mine.filter((d: any) => ["in_review", "approved"].includes(d.stage)).length, live: mine.filter((d: any) => d.stage === "live").length, spend, sales };
    });
    return (<details className="more">
      <summary>Who made what <span className="hint">ads that went through Review since {when(APPROVALS_SINCE)}, lifetime</span></summary>
      <div className="body">
        <table><thead><tr><th>Made by</th><th className="num">Ads</th><th className="num">Waiting</th><th className="num">Live</th><th className="num">Spend</th><th className="num">Sales</th><th className="num">€/sale</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.p}><td><Link href={qs({ by: r.p })} style={by === r.p ? { fontWeight: 700 } : undefined}>{displayName(r.p)}</Link></td><td className="num">{r.ads}</td><td className="num">{r.waiting}</td><td className="num">{r.live}</td><td className="num">{eur(r.spend, 0)}</td><td className="num">{r.sales}</td><td className="num">{r.sales ? eur(r.spend / r.sales) : "–"}</td></tr>)}</tbody></table>
      </div>
    </details>);
}
