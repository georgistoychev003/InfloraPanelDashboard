import Link from "next/link";
import { safeSelect, eur, num, pct, metaDay } from "../lib/data";
import { library, split as splitBy } from "../../lib/shared/winners.mjs";
import { TAXONOMY, MAIN_FAMILY, familyLabel } from "../../lib/shared/creative-tags.mjs";
import { sourcesReport } from "../../lib/shared/sources.mjs";
import { approvers, displayName, APPROVALS_SINCE } from "../lib/drafts";
import { SHARED } from "../../lib/shared/people.mjs";
export const dynamic = "force-dynamic";
type SP = Promise<{
    r?: string;
    angle?: string;
    visual_type?: string;
    message?: string;
    hook_type?: string;
    source?: string;
    made_by?: string;
}>;
const RANGES: Record<string, {
    label: string;
    days: number | null;
}> = { all: { label: "All time", days: null }, "30": { label: "Last 30 days", days: 30 }, "7": { label: "Last 7 days", days: 7 } };
const FILTERS = ["angle", "visual_type", "message", "hook_type", "source", "made_by"] as const;
const DIMS = ["made_by", "angle", "visual_type", "source", "message", "hook_type", "narrator", "format", "length", "page", "source_root", "source_page"] as const;
const LABEL: Record<string, string> = { angle: "Angle", visual_type: "Visual", message: "Message", hook_type: "Hook", narrator: "Narrator", format: "Format", length: "Length", page: "Page", source: "Made from", source_root: "Body traces back to", source_page: "Competitor page", made_by: "Made by" };
const sofiaDay = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Europe/Sofia" });
const shortDay = (d?: string | null) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }) : "–");
export default async function Winners({ searchParams }: {
    searchParams: SP;
}) {
    const sp = await searchParams;
    const rk = sp.r && RANGES[sp.r] ? sp.r : "all";
    const from = RANGES[rk].days ? metaDay(new Date(Date.now() - (RANGES[rk].days! - 1) * 864e5)) : null;
    const [ads, metrics, swipes, drafts] = await Promise.all([safeSelect("ads"), safeSelect("metrics_daily"), safeSelect("swipes"), safeSelect("ad_drafts")]);
    const lib: any = (library as any)({ ads, metrics, drafts, from, dims: [...DIMS] });
    const src: any = (sourcesReport as any)({ creatives: lib.creatives, swipes, drafts, family: MAIN_FAMILY, limit: 15 });
    const famName = familyLabel(MAIN_FAMILY) || "Competitor";
    const active = FILTERS.filter((k) => sp[k]);
    const pool = lib.creatives.filter((c: any) => active.every((k) => String(c[k] || (k === "source" ? "(no record)" : k === "made_by" ? "(not recorded)" : "(untagged)")) === sp[k]));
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
        {active.map((k) => <Link key={k} href={qs({ [k]: null })} className="pill" title="Remove filter">{LABEL[k]}: {k === "made_by" ? displayName(sp[k]!) : sp[k]} ✕</Link>)}
        <span className="muted" style={{ alignSelf: "center", marginLeft: 8 }}>Made by:</span>
        <Link href={qs({ made_by: null })} className="pill" style={!sp.made_by ? { fontWeight: 700, outline: "2px solid currentColor" } : undefined}>Everyone</Link>
        {[...approvers(), SHARED].map((p) => <Link key={p} href={qs({ made_by: p })} className="pill" style={sp.made_by === p ? { fontWeight: 700, outline: "2px solid currentColor" } : undefined}>{displayName(p)}</Link>)}
      </p>
      <p className="muted" style={{ fontSize: 12.5, margin: "-4px 0 12px" }}>Made by follows the Leaderboard: an ad counts for a person only if it was approved on the panel (from {shortDay(sofiaDay(new Date(APPROVALS_SINCE)))}), zombie and scaling copies included. Older ads, and any that skipped the review, count as Both.</p>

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
        {T.unsourced_with_spend ? <> {T.unsourced_with_spend} posts with spend have no source recorded.</> : null}
      </p>

      {DIMS.map((dim, i) => (<details className="more" key={dim} open={i < 2}>
          <summary>{LABEL[dim]}<span className="hint">{dim === "message" ? "top 20 by sales" : dim === "source" ? `swiped from ${famName}, another competitor, carried forward from our own ad, or new` : dim === "source_root" ? "an iteration counts for what its body came from" : dim === "source_page" ? "swiped ads only; share of sales is within them" : (FILTERS as readonly string[]).includes(dim) ? "click a value to see only those posts" : ""}</span></summary>
          <div className="scroll-x"><table>
            <thead><tr><th>{LABEL[dim]}</th><th className="num">Posts</th><th className="num">Tested</th><th className="num">Winners</th><th className="num">Hit rate</th><th className="num">Spend</th><th className="num">Sales</th><th className="num">Share of sales</th><th className="num">€ a sale</th><th className="num">ROAS</th><th>Top winners</th></tr></thead>
            <tbody>{(splits[dim] || []).slice(0, dim === "message" ? 20 : 50).map((r: any) => (<tr key={r.value}>
                <td title={help(dim, r.value)}>{(FILTERS as readonly string[]).includes(dim) ? <Link href={qs({ [dim]: r.value })}>{dim === "made_by" && r.value !== "(not recorded)" ? displayName(r.value) : r.value}</Link> : r.value}</td>
                <td className="num">{r.creatives}</td><td className="num">{r.tested}</td><td className="num">{r.winners}</td>
                <td className="num">{r.hit_rate == null ? "–" : pct(r.hit_rate)}</td><td className="num">{eur(r.spend, 0)}</td><td className="num"><strong>{r.purchases}</strong></td>
                <td className="num">{pct(r.share_of_sales)}</td><td className="num">{r.cpa == null ? "–" : eur(r.cpa)}</td><td className="num">{r.roas == null ? "–" : num(r.roas)}</td>
                <td className="muted" style={{ fontSize: 12, maxWidth: 320 }}>{r.top_winners.slice(0, 3).join(", ")}</td>
              </tr>))}</tbody>
          </table></div>
        </details>))}

      {MAIN_FAMILY && <details className="more">
        <summary>{famName} swipes<span className="hint">{src.used.length} of their ads adapted · {src.unused_not_adapted.length ? `longest-running not adapted yet below` : "none left in the library"}</span></summary>
        <p className="muted" style={{ fontSize: 13 }}>Adapted already: do not adapt these again (no near-variants). Our results are per post, all time.</p>
        <div className="scroll-x"><table>
          <thead><tr><th>Their ad</th><th>Page</th><th className="num">Days live</th><th>Our ads from it</th><th className="num">Spend</th><th className="num">Sales</th></tr></thead>
          <tbody>{src.used.map((u: any) => (<tr key={u.source_ad_id}>
              <td><a href={`https://www.facebook.com/ads/library/?id=${u.source_ad_id}`} target="_blank" rel="noreferrer">{u.source_ad_id}</a></td>
              <td>{u.page || "–"}</td><td className="num">{u.days_live ?? "–"}</td>
              <td className="muted" style={{ fontSize: 12, maxWidth: 360 }}>{u.ours.map((o: any) => `${o.ours}${o.winner ? " ★" : ""}`).join(", ")}</td>
              <td className="num">{eur(u.ours.reduce((n: number, o: any) => n + (o.spend || 0), 0), 0)}</td>
              <td className="num"><strong>{u.ours.reduce((n: number, o: any) => n + (o.purchases || 0), 0)}</strong></td>
            </tr>))}</tbody>
        </table></div>
        <p className="muted" style={{ fontSize: 13, marginTop: 14 }}>Not adapted yet, longest-running first (ads telling the same story as one we used are left out). {src.library.in_scope} of their ads in the swipe library.</p>
        <div className="scroll-x"><table>
          <thead><tr><th>Their ad</th><th>Page</th><th className="num">Days live</th><th>Format</th><th>Opening</th></tr></thead>
          <tbody>{src.unused_not_adapted.map((u: any) => (<tr key={u.source_ad_id}>
              <td><a href={`https://www.facebook.com/ads/library/?id=${u.source_ad_id}`} target="_blank" rel="noreferrer">{u.source_ad_id}</a></td>
              <td>{u.page}</td><td className="num">{u.days_live ?? "–"}</td><td>{u.format || "–"}</td>
              <td className="muted" style={{ fontSize: 12, maxWidth: 480 }}>{u.opening}</td>
            </tr>))}</tbody>
        </table></div>
      </details>}

      <div className="page-head" style={{ marginTop: 28 }}>
        <h1 style={{ fontSize: 24 }}>Winning posts ({winners.length})</h1>
        <span className="sub">Most sales first. Images come fresh from Meta.</span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 14 }}>
        {winners.slice(0, 60).map((c: any) => (<div className="card" key={c.creative_id || c.name} style={{ padding: 10 }}>
            {c.creative_id && <img src={`/api/exec/ad-image/${c.creative_id}?s=360`} alt={c.visual_note || c.name} loading="lazy" style={{ width: "100%", aspectRatio: "1 / 1", objectFit: "cover", borderRadius: 6, background: "#eee" }}/>}
            <div style={{ fontWeight: 600, marginTop: 8, wordBreak: "break-word" }}>{c.name}</div>
            <div className="muted" style={{ fontSize: 12 }}>{c.made_by && c.made_by !== SHARED ? `by ${displayName(c.made_by)} · ` : ""}{c.page} · {c.format} · {c.length.replace(/ \(.*\)$/, "")} · {c.status === "ACTIVE" ? "running" : "off"} · {shortDay(c.first_day)}–{shortDay(c.last_day)} ({c.days_with_spend} days)</div>
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap", margin: "6px 0" }}>
              {(["angle", "visual_type", "message", "hook_type", "source"] as const).map((k) => c[k] ? <Link key={k} href={qs({ [k]: c[k] })} className="pill" style={{ fontSize: 11 }} title={`${LABEL[k]}: ${help(k, c[k])}`}>{c[k]}</Link> : null)}
            </div>
            <div style={{ fontSize: 13 }}><strong>{c.purchases} sales</strong> · {eur(c.cpa)} a sale · ROAS {num(c.roas)} · {eur(c.spend, 0)} spent</div>
            {c.headline && <div style={{ fontSize: 13, marginTop: 4 }}>„{c.headline}“</div>}
            {c.text && <details style={{ marginTop: 4 }}><summary className="muted" style={{ fontSize: 12, cursor: "pointer" }}>Ad text</summary><div style={{ whiteSpace: "pre-wrap", fontSize: 12, marginTop: 4 }}>{c.text.length > 900 ? `${c.text.slice(0, 900)}… (${c.words} words in full)` : c.text}</div></details>}
          </div>))}
      </div>
    </main>);
}
