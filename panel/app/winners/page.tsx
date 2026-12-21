import Link from "next/link";
import { safeSelect, eur, num, pct } from "../lib/data";
import { library, split as splitBy } from "../../lib/shared/winners.mjs";
import { TAXONOMY } from "../../lib/shared/creative-tags.mjs";
export const dynamic = "force-dynamic";
type SP = Promise<{
    r?: string;
    angle?: string;
    visual_type?: string;
    message?: string;
    hook_type?: string;
}>;
const RANGES: Record<string, {
    label: string;
    days: number | null;
}> = { all: { label: "All time", days: null }, "30": { label: "Last 30 days", days: 30 }, "7": { label: "Last 7 days", days: 7 } };
const FILTERS = ["angle", "visual_type", "message", "hook_type"] as const;
const LABEL: Record<string, string> = { angle: "Angle", visual_type: "Visual", message: "Message", hook_type: "Hook", narrator: "Narrator", format: "Format", length: "Length", page: "Page" };
const sofiaDay = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Europe/Sofia" });
const shortDay = (d?: string | null) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }) : "–");
export default async function Winners({ searchParams }: {
    searchParams: SP;
}) {
    const sp = await searchParams;
    const rk = sp.r && RANGES[sp.r] ? sp.r : "all";
    const from = RANGES[rk].days ? sofiaDay(new Date(Date.now() - (RANGES[rk].days! - 1) * 864e5)) : null;
    const [ads, metrics] = await Promise.all([safeSelect("ads"), safeSelect("metrics_daily")]);
    const lib: any = (library as any)({ ads, metrics, from, dims: ["angle", "visual_type", "message", "hook_type", "narrator", "format", "length", "page"] });
    const active = FILTERS.filter((k) => sp[k]);
    const pool = lib.creatives.filter((c: any) => active.every((k) => String(c[k] || "(untagged)") === sp[k]));
    const splits: Record<string, any[]> = active.length ? Object.fromEntries(Object.keys(lib.splits).map((d) => [d, (splitBy as any)(pool, d)])) : lib.splits;
    const winners = pool.filter((c: any) => c.winner);
    const T = lib.totals;
    const qs = (patch: Record<string, string | null>) => {
        const q = new URLSearchParams();
        const base: Record<string, string | undefined> = { r: rk === "all" ? undefined : rk, ...Object.fromEntries(FILTERS.map((k) => [k, sp[k]])) };
        for (const [k, v] of Object.entries({ ...base, ...patch }))
            if (v)
                q.set(k, v);
        const s = q.toString();
        return s ? `/winners?${s}` : "/winners";
    };
    const best = (rows: any[], minTested = 3) => rows.filter((r) => r.value !== "(untagged)" && r.tested >= minTested).sort((a, b) => b.purchases - a.purchases)[0];
    const bA = best(splits.angle || []), bV = best(splits.visual_type || []), bM = best(splits.message || [], 2);
    const help = (dim: string, v: string) => (TAXONOMY as any)[dim]?.values?.[v] || "";
    return (<main className="page">
      <div className="page-head">
        <h1>Winners</h1>
        <span className="sub">
          Which messages and visuals sell. One row per Facebook post (zombie copies added together). Winner = 2+ sales at ROAS 2,12 or better; tested = €5+ spent. Meta-reported sales.
        </span>
      </div>
      <p style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "0 0 12px" }}>
        {Object.entries(RANGES).map(([k, v]) => <Link key={k} href={qs({ r: k === "all" ? null : k })} className="pill" style={k === rk ? { fontWeight: 700, outline: "2px solid currentColor" } : undefined}>{v.label}</Link>)}
        {active.map((k) => <Link key={k} href={qs({ [k]: null })} className="pill" title="Remove filter">{LABEL[k]}: {sp[k]} ✕</Link>)}
      </p>

      <section className="headline">
        <div className="hl"><div className="hl-label">Posts tested</div><div className="hl-value">{active.length ? pool.filter((c: any) => c.tested).length : T.tested}</div><div className="hl-note">€5+ spent{from ? ` since ${shortDay(from)}` : ""}</div></div>
        <div className="hl"><div className="hl-label">Winners</div><div className="hl-value">{winners.length}</div><div className="hl-note">2+ sales, ROAS ≥ 2,12</div></div>
        <div className="hl"><div className="hl-label">Hit rate</div><div className="hl-value">{(() => { const t = pool.filter((c: any) => c.tested).length; return t ? pct(winners.length / t) : "–"; })()}</div><div className="hl-note">winners ÷ tested</div></div>
        <div className="hl"><div className="hl-label">Sales</div><div className="hl-value">{pool.reduce((s: number, c: any) => s + c.purchases, 0)}</div><div className="hl-note">{eur(pool.reduce((s: number, c: any) => s + (c.spend || 0), 0), 0)} spent</div></div>
      </section>

      <p className="say">
        {bA ? <>Best angle: <strong>{bA.value}</strong> ({bA.purchases} sales, {bA.winners} of {bA.tested} posts won, {eur(bA.cpa)} a sale). </> : null}
        {bV ? <>Best visual: <strong>{bV.value}</strong> ({bV.purchases} sales, hit rate {pct(bV.hit_rate)}). </> : null}
        {bM ? <>Best message: <strong>{bM.value}</strong> ({bM.purchases} sales, {eur(bM.cpa)} a sale).</> : null}
        {T.untagged_with_spend ? <> <strong className="bad">{T.untagged_with_spend} posts with spend are not tagged yet</strong> (they show as “(untagged)”).</> : null}
      </p>

      {(["angle", "visual_type", "message", "hook_type", "narrator", "format", "length", "page"] as const).map((dim, i) => (<details className="more" key={dim} open={i < 2}>
          <summary>{LABEL[dim]}<span className="hint">{dim === "message" ? "top 20 by sales" : "click a value to see only those posts"}</span></summary>
          <div className="scroll-x"><table>
            <thead><tr><th>{LABEL[dim]}</th><th className="num">Posts</th><th className="num">Tested</th><th className="num">Winners</th><th className="num">Hit rate</th><th className="num">Spend</th><th className="num">Sales</th><th className="num">Share of sales</th><th className="num">€ a sale</th><th className="num">ROAS</th><th>Top winners</th></tr></thead>
            <tbody>{(splits[dim] || []).slice(0, dim === "message" ? 20 : 50).map((r: any) => (<tr key={r.value}>
                <td title={help(dim, r.value)}>{(FILTERS as readonly string[]).includes(dim) ? <Link href={qs({ [dim]: r.value })}>{r.value}</Link> : r.value}</td>
                <td className="num">{r.creatives}</td><td className="num">{r.tested}</td><td className="num">{r.winners}</td>
                <td className="num">{r.hit_rate == null ? "–" : pct(r.hit_rate)}</td><td className="num">{eur(r.spend, 0)}</td><td className="num"><strong>{r.purchases}</strong></td>
                <td className="num">{pct(r.share_of_sales)}</td><td className="num">{r.cpa == null ? "–" : eur(r.cpa)}</td><td className="num">{r.roas == null ? "–" : num(r.roas)}</td>
                <td className="muted" style={{ fontSize: 12, maxWidth: 320 }}>{r.top_winners.slice(0, 3).join(", ")}</td>
              </tr>))}</tbody>
          </table></div>
        </details>))}

      <div className="page-head" style={{ marginTop: 28 }}>
        <h1 style={{ fontSize: 24 }}>Winning posts ({winners.length})</h1>
        <span className="sub">Most sales first. Images come fresh from Meta.</span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 14 }}>
        {winners.slice(0, 60).map((c: any) => (<div className="card" key={c.creative_id || c.name} style={{ padding: 10 }}>
            {c.creative_id && <img src={`/api/exec/ad-image/${c.creative_id}?s=360`} alt={c.visual_note || c.name} loading="lazy" style={{ width: "100%", aspectRatio: "1 / 1", objectFit: "cover", borderRadius: 6, background: "#eee" }}/>}
            <div style={{ fontWeight: 600, marginTop: 8, wordBreak: "break-word" }}>{c.name}</div>
            <div className="muted" style={{ fontSize: 12 }}>{c.page} · {c.format} · {c.length.replace(/ \(.*\)$/, "")} · {c.status === "ACTIVE" ? "running" : "off"} · {shortDay(c.first_day)}–{shortDay(c.last_day)} ({c.days_with_spend} days)</div>
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap", margin: "6px 0" }}>
              {(["angle", "visual_type", "message", "hook_type"] as const).map((k) => c[k] ? <Link key={k} href={qs({ [k]: c[k] })} className="pill" style={{ fontSize: 11 }} title={`${LABEL[k]}: ${help(k, c[k])}`}>{c[k]}</Link> : null)}
            </div>
            <div style={{ fontSize: 13 }}><strong>{c.purchases} sales</strong> · {eur(c.cpa)} a sale · ROAS {num(c.roas)} · {eur(c.spend, 0)} spent</div>
            {c.headline && <div style={{ fontSize: 13, marginTop: 4 }}>„{c.headline}“</div>}
            {c.text && <details style={{ marginTop: 4 }}><summary className="muted" style={{ fontSize: 12, cursor: "pointer" }}>Ad text</summary><div style={{ whiteSpace: "pre-wrap", fontSize: 12, marginTop: 4 }}>{c.text.length > 900 ? `${c.text.slice(0, 900)}… (${c.words} words in full)` : c.text}</div></details>}
          </div>))}
      </div>
    </main>);
}
