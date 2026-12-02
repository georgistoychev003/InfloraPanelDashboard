import { Page, Card, Grid, Stat } from "../components/ui";
import { economicsInputs, eur, num, pct } from "../lib/data";
import { compute } from "../../lib/shared/unit-econ.mjs";
export const dynamic = "force-dynamic";
type SP = Promise<{
    m?: string;
    r?: string;
    cod?: string;
    vat?: string;
}>;
export default async function Economics({ searchParams }: {
    searchParams: SP;
}) {
    const sp = await searchParams;
    const inputs = economicsInputs();
    const o: Record<string, unknown> = {};
    if (sp.m)
        o.manufacturing = Number(sp.m);
    if (sp.r)
        o.refusal = Number(sp.r) / 100;
    if (sp.cod)
        o.codShare = Number(sp.cod) / 100;
    if (sp.vat)
        o.vatRegistered = sp.vat === "1";
    const ue = compute(inputs, o);
    const A = ue.assumptions, B = ue.blended;
    const unknowns = Object.entries({ ...inputs.landed_per_jar, ...inputs.per_order }).filter(([, v]: any) => v?.status === "unknown" || v?.status === "planning");
    return (<Page title="Unit economics" sub={<>Same code as <code>tools/unit-econ.mjs</code>, fed by <code>ops/economics/inputs.json</code>. Change the what-if fields; nothing is saved.</>}>
      <Card>
        <form className="flex flex-wrap items-end gap-2">
          <label className="text-xs">Manufacturing €/jar<br /><input name="m" type="number" step="0.01" defaultValue={sp.m ?? A.manufacturing} style={{ width: 100 }}/></label>
          <label className="text-xs">Refusals %<br /><input name="r" type="number" defaultValue={sp.r ?? Math.round(A.refusalRate * 100)} style={{ width: 80 }}/></label>
          <label className="text-xs">COD share %<br /><input name="cod" type="number" defaultValue={sp.cod ?? Math.round(A.codShare * 100)} style={{ width: 80 }}/></label>
          <label className="text-xs">VAT-registered<br /><select name="vat" defaultValue={sp.vat ?? (A.vatRegistered ? "1" : "0")}><option value="0">no</option><option value="1">yes</option></select></label>
          <button type="submit">Recompute</button>
        </form>
      </Card>
      <Grid>
        <Stat label="Break-even ROAS" value={num(B.beroas)} hint="Meta-reported"/>
        <Stat label="Max CPA" value={eur(B.maxCpa)} hint={`buy target ${eur(B.targetCpa[0])}–${eur(B.targetCpa[1])}`}/>
        <Stat label="AOV (Meta value)" value={eur(B.aov)}/>
        <Stat label="Expected contribution" value={eur(B.expectedContribution)} hint="per placed order, before ads"/>
      </Grid>
      <Card title="By tier">
        <div className="scroll-x"><table>
          <thead><tr><th>Tier</th><th className="num">Mix</th><th className="num">Meta value</th><th className="num">COGS</th><th className="num">Fulfil+box</th><th className="num">Courier</th><th className="num">COD/card</th><th className="num">Refused cost</th><th className="num">Expected</th><th className="num">Max CPA</th><th className="num">BEROAS</th></tr></thead>
          <tbody>{ue.tiers.map((t: any) => (<tr key={t.id}><td>{t.jars} jar{t.jars > 1 ? "s" : ""}</td><td className="num">{pct(t.mix)}</td><td className="num">{eur(t.metaValue)}</td><td className="num">{eur(t.cogs)}</td><td className="num">{eur(t.fulfil)}</td><td className="num">{eur(t.courier)}</td><td className="num">{eur(t.payFee)}</td><td className="num">{eur(t.refusedCost)}</td><td className="num"><strong>{eur(t.expected)}</strong></td><td className="num">{eur(t.maxCpa)}</td><td className="num">{num(t.beroas)}</td></tr>))}</tbody>
        </table></div>
        <p className="muted mt-2 text-xs">{A.vatRegistered ? "VAT-registered case." : "Not VAT-registered: BG supplier VAT and 20% self-charged VAT on Meta spend (art. 97a) are costs."} Landed {eur(A.landedPerJar)}/jar · courier {eur(A.courierPerParcel)}/parcel.</p>
      </Card>
      <Card title="Inputs still unconfirmed">
        <ul className="list-disc pl-5 space-y-1">{unknowns.map(([k, v]: any) => <li key={k}><strong>{k}</strong> <span className="pill">{v.status}</span> <span className="muted">{v.source}</span></li>)}</ul>
      </Card>
    </Page>);
}
