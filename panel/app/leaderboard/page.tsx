import Link from "next/link";
import { safeSelect, eur, num } from "../lib/data";
import { creativeResults } from "../../lib/shared/winners.mjs";
import { approvers, displayName, APPROVALS_SINCE } from "../lib/drafts";
export const dynamic = "force-dynamic";
const BE_ROAS = 2.12;
type SP = Promise<{
    r?: string;
}>;
const RANGES: Record<string, string> = { week: "This week", last: "Last week", all: "All weeks" };
const sofiaDay = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Europe/Sofia" });
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const monday = (day: string) => addDays(day, -((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7));
const shortDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const profitOf = (c: {
    revenue?: number | null;
    spend?: number | null;
}) => (c.revenue || 0) / BE_ROAS - (c.spend || 0);
type Row = {
    key: string;
    profit: number;
    spend: number;
    revenue: number;
    sales: number;
    posts: number;
    winners: number;
    best: any;
};
function board(ads: any[], metrics: any[], people: string[], maker: Map<string, string>, from: string | null, to: string | null): Row[] {
    const cs: any[] = (creativeResults as any)({ ads, metrics, from, to, product: null });
    return people.map((key) => {
        const mine = cs.filter((c) => c.creative_id && maker.get(String(c.creative_id)) === key && (c.spend || 0) > 0);
        const best = [...mine].sort((a, b) => profitOf(b) - profitOf(a))[0];
        return {
            key, best: best && best.purchases > 0 ? best : null, posts: mine.length,
            profit: mine.reduce((s, c) => s + profitOf(c), 0), spend: mine.reduce((s, c) => s + (c.spend || 0), 0),
            revenue: mine.reduce((s, c) => s + (c.revenue || 0), 0), sales: mine.reduce((s, c) => s + c.purchases, 0),
            winners: mine.filter((c) => c.winner).length,
        };
    }).sort((a, b) => b.profit - a.profit);
}
export default async function Leaderboard({ searchParams }: {
    searchParams: SP;
}) {
    const sp = await searchParams;
    const today = sofiaDay(new Date()), thisMon = monday(today);
    const START = sofiaDay(new Date(APPROVALS_SINCE));
    const ranges = Object.entries(RANGES).filter(([k]) => k !== "last" || addDays(thisMon, -1) >= START);
    const rk = sp.r && ranges.some(([k]) => k === sp.r) ? sp.r : "week";
    const later = (d: string) => (d > START ? d : START);
    const [from, to] = rk === "week" ? [later(thisMon), null] : rk === "last" ? [later(addDays(thisMon, -7)), addDays(thisMon, -1)] : [START, null];
    const [ads, metrics, drafts] = await Promise.all([safeSelect("ads"), safeSelect("metrics_daily"), safeSelect("ad_drafts")]);
    const people = approvers();
    const maker = new Map<string, string>();
    for (const d of drafts)
        for (const cid of d.staged?.creative_ids || [])
            maker.set(String(cid), d.made_by || d.created_by);
    const rows = board(ads, metrics, people, maker, from, to);
    const inRange = (iso?: string) => { if (!iso)
        return false; const d = sofiaDay(new Date(iso)); return d >= (from || START) && (!to || d <= to); };
    const made = Object.fromEntries(people.map((p) => {
        const mine = drafts.filter((d: any) => (d.made_by || d.created_by) === p && d.status !== "withdrawn" && inRange(d.created_at));
        return [p, { made: mine.length, live: mine.filter((d: any) => d.staged?.creative_ids?.length).length }];
    }));
    const [lead, next] = rows;
    const gap = lead && next ? lead.profit - next.profit : 0;
    const MIN_ROAS_SPEND = 30;
    const roasKing = rows.filter((r) => r.spend >= MIN_ROAS_SPEND).sort((a, b) => b.revenue / b.spend - a.revenue / a.spend)[0];
    const weeks: {
        mon: string;
        rows: Row[];
    }[] = [];
    for (let w = monday(START); w <= thisMon; w = addDays(w, 7))
        weeks.unshift({ mon: w, rows: board(ads, metrics, people, maker, later(w), addDays(w, 6)) });
    const finished = weeks.filter((w) => w.mon < thisMon);
    const wins = Object.fromEntries(people.map((p) => [p, finished.filter((w) => w.rows[0]?.key === p && w.rows[0].profit > (w.rows[1]?.profit ?? -Infinity)).length]));
    return (<main className="page">
      <div className="page-head">
        <h1>Leaderboard</h1>
        <span className="sub">Who made the company more money with their ads. Score = profit your ads made after their own ad spend (Meta sales ÷ break-even ROAS {num(BE_ROAS)}, minus spend). A new race every Monday. Only ads approved on the panel count, from {shortDay(START)}.</span>
      </div>
      <p style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "0 0 12px" }}>
        {ranges.map(([k, v]) => <Link key={k} href={k === "week" ? "/leaderboard" : `/leaderboard?r=${k}`} className="pill" style={k === rk ? { fontWeight: 700, outline: "2px solid currentColor" } : undefined}>{v}</Link>)}
        <span className="muted" style={{ alignSelf: "center", marginLeft: 8 }}>Weeks won: {people.map((p) => `${displayName(p)} ${wins[p]}`).join(" · ")}</span>
      </p>

      <p className="say" style={{ fontSize: 17 }}>
        {!lead || (lead.spend === 0 && (!next || next.spend === 0)) ? <>No spend yet {from ? `since ${shortDay(from)}` : ""}. The race is open.</>
            : gap < 1 ? <>Dead heat. Next sale takes the lead.</>
                : <><strong>{displayName(lead.key)}</strong> leads by <strong className="good">{eur(gap, 0)}</strong> {rk === "all" ? `since ${shortDay(START)}` : RANGES[rk].toLowerCase()}.</>}
        {roasKing && rows.filter((r) => r.spend >= MIN_ROAS_SPEND).length > 1 ? <> Best ROAS: <strong>{displayName(roasKing.key)}</strong> ({num(roasKing.revenue / roasKing.spend)}).</> : null}
      </p>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 14, margin: "12px 0 24px" }}>
        {rows.map((r, i) => (<div className="card" key={r.key} style={i === 0 && gap >= 1 ? { outline: "2px solid var(--accent)" } : undefined}>
            <div style={{ fontSize: 18, fontWeight: 600 }}>{i === 0 && gap >= 1 ? "🏆 " : ""}{displayName(r.key)}</div>
            <div style={{ fontSize: 40, fontWeight: 700, fontFamily: "var(--font-serif), Georgia, serif", margin: "4px 0" }} className={r.profit < 0 ? "bad" : undefined}>{eur(r.profit, 0)}</div>
            <div className="muted" style={{ fontSize: 13 }}>profit made after ad spend · <strong style={{ color: "var(--ink)" }}>{made[r.key]?.made ?? 0}</strong> ads made, {made[r.key]?.live ?? 0} live</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8, marginTop: 14, fontSize: 13 }}>
              <div><div className="muted">ROAS</div><strong>{r.spend ? num(r.revenue / r.spend) : "–"}</strong></div>
              <div><div className="muted">Sales</div><strong>{r.sales}</strong></div>
              <div><div className="muted">Spend</div><strong>{eur(r.spend, 0)}</strong></div>
              <div><div className="muted">Winners</div><strong>{r.winners}</strong></div>
            </div>
            {r.best && (<div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--line)" }}>
                {r.best.creative_id && <img src={`/api/exec/ad-image/${r.best.creative_id}?s=120`} alt="" loading="lazy" style={{ width: 56, height: 56, objectFit: "cover", borderRadius: 6, background: "#eee" }}/>}
                <div style={{ fontSize: 12.5, minWidth: 0 }}>
                  <div className="muted">Best ad</div>
                  <div style={{ fontWeight: 600, wordBreak: "break-word" }}>{r.best.name}</div>
                  <div>{eur(profitOf(r.best), 0)} profit · {r.best.purchases} sales · ROAS {num(r.best.roas)}</div>
                </div>
              </div>)}
          </div>))}
      </div>

      <details className="more">
        <summary>Every week<span className="hint">finished weeks count toward “weeks won”</span></summary>
        <div className="scroll-x"><table>
          <thead><tr><th>Week</th>{people.map((p) => <th key={p} className="num">{displayName(p)}</th>)}<th>Winner</th></tr></thead>
          <tbody>{weeks.map((w) => {
            const top = w.rows[0], tie = !top || top.profit - (w.rows[1]?.profit ?? -Infinity) < 1;
            return (<tr key={w.mon}>
                <td>{shortDay(w.mon)}–{shortDay(addDays(w.mon, 6))}{w.mon === thisMon ? " (now)" : ""}</td>
                {people.map((p) => { const r = w.rows.find((x) => x.key === p)!; return <td key={p} className="num">{eur(r.profit, 0)} <span className="muted" style={{ fontSize: 12 }}>· ROAS {r.spend ? num(r.revenue / r.spend) : "–"}</span></td>; })}
                <td>{tie ? "–" : `${w.mon === thisMon ? "leading: " : "🏆 "}${displayName(top.key)}`}</td>
              </tr>);
        })}</tbody>
        </table></div>
        <p className="muted" style={{ fontSize: 12.5 }}>Meta-reported sales, so it can differ a little from Shopify. Only ads approved on /review count: each post an approved draft became, credited to the draft’s maker, zombie and scaling copies included. Older ads and ads that skipped the review are left out.</p>
      </details>
    </main>);
}
