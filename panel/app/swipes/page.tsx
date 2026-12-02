import { Page, Card, Empty } from "../components/ui";
import { safeSelect } from "../lib/data";
export const dynamic = "force-dynamic";
type SP = Promise<{
    competitor?: string;
    format?: string;
    lane?: string;
    min?: string;
    status?: string;
    q?: string;
    market?: string;
}>;
const isBg = (s: any) => s.language === "bg" || (s.countries || []).includes("BG");
export default async function Swipes({ searchParams }: {
    searchParams: SP;
}) {
    const sp = await searchParams;
    const [all, competitors] = await Promise.all([safeSelect("swipes"), safeSelect("competitors")]);
    const min = Number(sp.min || 0);
    const q = (sp.q || "").toLowerCase();
    const market = sp.market || "intl";
    const rows = all
        .filter((s) => market === "all" || (market === "bg" ? isBg(s) : !isBg(s)))
        .filter((s) => !sp.competitor || s.competitor_id === sp.competitor)
        .filter((s) => !sp.format || s.format === sp.format)
        .filter((s) => !sp.status || s.status === sp.status)
        .filter((s) => !sp.lane || (s.tags?.lanes || []).includes(sp.lane))
        .filter((s) => (s.days_active ?? 0) >= min)
        .filter((s) => !q || `${s.page_name} ${s.primary_text} ${s.headline} ${s.transcript}`.toLowerCase().includes(q))
        .sort((a, b) => (b.winner_score ?? 0) - (a.winner_score ?? 0))
        .slice(0, 300);
    const lanes = [...new Set(all.flatMap((s) => s.tags?.lanes || []))];
    return (<Page title="Swipe library" sub={`${all.filter((s) => !isBg(s)).length} international ads to swipe · ${all.filter(isBg).length} Bulgarian ads as demand intel (never adapted). Ranked by winner score (days active × live variants × impressions rank). Adapt in the terminal: "adapt swipe #<id>".`}>
      <Card>
        <form className="flex flex-wrap items-end gap-2">
          <label className="text-xs">Market<br />
            <select name="market" defaultValue={market}><option value="intl">international (swipe)</option><option value="bg">Bulgaria (intel only)</option><option value="all">all</option></select>
          </label>
          <label className="text-xs">Search<br /><input name="q" defaultValue={sp.q} placeholder="hook, brand, word"/></label>
          <label className="text-xs">Competitor<br />
            <select name="competitor" defaultValue={sp.competitor || ""}><option value="">all</option>{competitors.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          </label>
          <label className="text-xs">Lane<br />
            <select name="lane" defaultValue={sp.lane || ""}><option value="">all</option>{lanes.map((l) => <option key={l}>{l}</option>)}</select>
          </label>
          <label className="text-xs">Format<br />
            <select name="format" defaultValue={sp.format || ""}><option value="">all</option>{["video", "static", "carousel", "dco"].map((f) => <option key={f}>{f}</option>)}</select>
          </label>
          <label className="text-xs">Status<br />
            <select name="status" defaultValue={sp.status || ""}><option value="">all</option>{["new", "picked", "adapting", "adapted", "rejected"].map((f) => <option key={f}>{f}</option>)}</select>
          </label>
          <label className="text-xs">Min days<br /><input name="min" type="number" defaultValue={sp.min} style={{ width: 80 }}/></label>
          <button type="submit">Filter</button>
        </form>
      </Card>
      <Card>
        {rows.length ? (<div className="scroll-x"><table>
            <thead><tr><th>#</th><th>Brand</th><th>Format</th><th className="num">Days</th><th className="num">Var.</th><th className="num">Score</th><th>Hook / text</th><th>Lanes</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {rows.map((s) => (<tr key={s.id}>
                  <td className="num">{s.id}</td>
                  <td>{s.page_name || s.competitor_id || "–"}</td>
                  <td>{s.format}</td>
                  <td className="num">{s.days_active ?? "–"}</td>
                  <td className="num">{s.variant_count ?? 1}</td>
                  <td className="num">{s.winner_score != null ? Number(s.winner_score).toFixed(1) : "–"}</td>
                  <td style={{ maxWidth: 460 }}>
                    {s.headline && <strong>{s.headline} </strong>}
                    <span className="muted">{String(s.transcript || s.primary_text || "").slice(0, 220)}</span>
                  </td>
                  <td>{(s.tags?.lanes || []).map((l: string) => <span key={l} className="pill mr-1">{l}</span>)}</td>
                  <td><span className="pill">{s.status}</span></td>
                  <td>{s.raw?.share_url ? <a href={s.raw.share_url} target="_blank">view</a> : s.ad_library_id ? <a href={`https://www.facebook.com/ads/library/?id=${s.ad_library_id}`} target="_blank">library</a> : null}</td>
                </tr>))}
            </tbody>
          </table></div>) : <Empty>No swipes match.</Empty>}
      </Card>
    </Page>);
}
