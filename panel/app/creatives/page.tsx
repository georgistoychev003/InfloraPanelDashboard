import { Page, Card, Empty } from "../components/ui";
import { safeSelect } from "../lib/data";
export const dynamic = "force-dynamic";
const COLUMNS = ["draft", "staged", "approved", "live", "scale", "zombie", "second-chance", "killed"];
export default async function Creatives() {
    const exps = await safeSelect("experiments", { order: "id.desc" });
    return (<Page title="Creative pipeline" sub="Every creative is an experiment with a written hypothesis. Draft → staged (files in creative/<batch>/) → approved (operator) → live → scale / zombie / second-chance / killed.">
      {!exps.length && <Card><Empty>No creatives yet. Adapt a swipe in the terminal to create the first one.</Empty></Card>}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
        {COLUMNS.filter((c) => exps.some((e) => e.status === c)).map((c) => (<Card key={c} title={`${c} (${exps.filter((e) => e.status === c).length})`}>
            <ul className="space-y-3">
              {exps.filter((e) => e.status === c).map((e) => (<li key={e.id} className="border-b pb-2" style={{ borderColor: "var(--line)" }}>
                  <div className="flex items-center justify-between gap-2"><strong>{e.id}</strong><span className="pill">{e.variables?.format || "?"}</span></div>
                  <div className="text-xs muted">{e.batch_id || "no batch"} · {e.angle_id || "no angle"} · {e.variables?.hook_type || "?"}</div>
                  <p className="mt-1 text-sm">{String(e.hypothesis).slice(0, 180)}</p>
                  {e.verdict && <p className="mt-1 text-xs"><span className="pill">{e.verdict}</span> {e.learning}</p>}
                </li>))}
            </ul>
          </Card>))}
      </div>
    </Page>);
}
