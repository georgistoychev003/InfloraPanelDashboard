import Link from "next/link";
import { Page, Card, Empty } from "../components/ui";
import { safeSelect } from "../lib/data";
import { approvers, displayName, withNames } from "../lib/drafts";
import { ReviewCard } from "./ReviewCard";
import { setMaker } from "./actions";
import { contentHash, copyWarnings, isCleared } from "../../lib/shared/approvals.mjs";
export const dynamic = "force-dynamic";
const when = (iso?: string | null) => (iso ? new Date(iso).toLocaleString("en-GB", { timeZone: "Europe/Sofia", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "–");
const STATUS: Record<string, string> = { draft: "draft", in_review: "waiting for review", changes_requested: "changes requested", rejected: "rejected", approved: "approved, not staged yet", staged: "staged", withdrawn: "withdrawn" };
function MakerForm({ d, people }: {
    d: any;
    people: {
        id: string;
        label: string;
    }[];
}) {
    return (<form key={d.made_by || d.created_by} action={setMaker} style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
      <input type="hidden" name="id" value={d.id}/>
      <select name="made_by" defaultValue={d.made_by || d.created_by} aria-label="Who made this ad">{people.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>
      <button className="btn-ghost" type="submit">Save</button>
    </form>);
}
function DraftBlock({ d, test, decide, people }: {
    d: any;
    test: any;
    decide: boolean;
    people: {
        id: string;
        label: string;
    }[];
}) {
    const full = withNames(d);
    const tags = d.tags ? Object.entries(d.tags).filter(([, v]) => v) : [];
    const last = d.review || (d.reviews || []).at(-1);
    const warnings: string[] = (copyWarnings as any)(d);
    return (<Card title={`${d.id} · ${d.name}`} right={<span className={`pill stage-${d.status}`}>{STATUS[d.status] || d.status}</span>}>
      <div id={d.id} style={{ scrollMarginTop: 80 }}/>
      <dl className="kv mb-4">
        <dt>Test</dt><dd>{test ? <><Link href={`/tests#${test.id}`}>{test.id} · {test.title}</Link><div className="muted">{test.hypothesis}</div></> : d.test_id || "–"}</dd>
        <dt>Made by</dt><dd>
          <MakerForm d={d} people={people}/>
          <div className="muted">{(d.made_by || d.created_by) !== d.created_by ? `sent in by ${displayName(d.created_by)}'s Claude · ` : ""}{when(d.created_at)}{d.submitted_at ? ` · sent for review ${when(d.submitted_at)}` : ""}</div>
        </dd>
        {tags.length > 0 && <><dt>Tags</dt><dd>{tags.map(([k, v]) => <span key={k} className="pill" style={{ marginRight: 4 }}>{k.replace("_type", "")}: {String(v)}</span>)}</dd></>}
        {d.source && <><dt>Source</dt><dd>{d.source}</dd></>}
        {d.notes && <><dt>Notes</dt><dd style={{ whiteSpace: "pre-wrap" }}>{d.notes}</dd></>}
        {last && <><dt>Last review</dt><dd>{displayName(last.by)} · {last.decision === "approve" ? "approved" : last.decision === "changes" ? "asked for changes" : "rejected"} · {when(last.at)}{last.note ? <div style={{ whiteSpace: "pre-wrap" }}>“{last.note}”</div> : null}{last.decision === "approve" && !isCleared(d) && d.status !== "staged" ? <div className="warn">Changed since this approval.</div> : null}</dd></>}
        {warnings.length > 0 && <><dt>Check</dt><dd className="warn">{warnings.join(" · ")}</dd></>}
        {d.staged && <><dt>Staged</dt><dd>{when(d.staged.at)} · creatives {(d.staged.creative_ids || []).join(", ") || "–"}</dd></>}
      </dl>
      <ReviewCard decide={decide} approvers={people} d={{ id: d.id, page_name: d.page_name, primary_texts: d.primary_texts || [], headlines: d.headlines || [], descriptions: d.descriptions || [], link_url: d.link_url || "", media: full.media, hash: (contentHash as any)(d), status: d.status }}/>
      {!["staged", "withdrawn"].includes(d.status) && (<details className="mt-3">
          <summary className="muted text-xs">Add or remove a file (sends it back to review)</summary>
          <form method="post" action={`/api/draft-media/${d.id}`} encType="multipart/form-data" className="mt-2 flex flex-wrap items-center gap-2">
            <input type="file" name="file" multiple accept="image/jpeg,image/png,image/gif,image/webp,video/mp4,video/quicktime" required/>
            <button type="submit" className="btn-ghost">Upload</button>
          </form>
          {full.media.map((m: any) => (<form key={m.file} method="post" action={`/api/draft-media/${d.id}?remove=${m.file}`} encType="multipart/form-data" className="mt-1 text-xs">
              <span className="muted">{m.kind} · {(m.bytes / 1048576).toFixed(1)} MB · {m.upload_name}</span>{" "}
              <button type="submit" className="btn-ghost" style={{ padding: "2px 10px", fontSize: 12 }}>Remove</button>
            </form>))}
        </details>)}
    </Card>);
}
export default async function Review() {
    const [drafts, tests] = await Promise.all([safeSelect("ad_drafts"), safeSelect("tests")]);
    const people = approvers().map((id) => ({ id, label: displayName(id) }));
    const testOf = (d: any) => tests.find((t: any) => t.id === d.test_id);
    const by = (s: string[]) => drafts.filter((d: any) => s.includes(d.status)).sort((a: any, b: any) => String(a.submitted_at || a.created_at).localeCompare(String(b.submitted_at || b.created_at)));
    const waiting = by(["in_review"]), fix = by(["changes_requested", "draft"]), ready = by(["approved"]);
    const done = drafts.filter((d: any) => ["staged", "rejected"].includes(d.status)).sort((a: any, b: any) => String(b.updated_at).localeCompare(String(a.updated_at))).slice(0, 20);
    return (<Page title="Review" sub="Every new ad waits here until one of you reads the whole copy and watches the video. Approve unlocks only then. Only approved, unchanged ads can be staged in Meta; any edit sends the ad back here.">
      <Card title={`Waiting for review (${waiting.length})`}>
        {!waiting.length && <Empty>Nothing waiting. New ads arrive from either Claude with draft_submit.</Empty>}
      </Card>
      {waiting.map((d: any) => <DraftBlock key={d.id} d={d} test={testOf(d)} decide people={people}/>)}

      {ready.length > 0 && (<details open className="card">
          <summary className="font-semibold">Approved, waiting to be staged ({ready.length})</summary>
          <p className="muted text-xs mt-1">The operator's Claude Code stages these (draft_get gives the files and exact names).</p>
          <div className="mt-3 space-y-4">{ready.map((d: any) => <DraftBlock key={d.id} d={d} test={testOf(d)} decide={false} people={people}/>)}</div>
        </details>)}
      {fix.length > 0 && (<details open className="card">
          <summary className="font-semibold">Being fixed or not sent yet ({fix.length})</summary>
          <p className="muted text-xs mt-1">An ad waiting only for its image or video: upload the file under "Add or remove a file" and it goes to review by itself.</p>
          <div className="mt-3 space-y-4">{fix.map((d: any) => <DraftBlock key={d.id} d={d} test={testOf(d)} decide={false} people={people}/>)}</div>
        </details>)}
      {done.length > 0 && (<details className="card">
          <summary className="font-semibold">Recently decided ({done.length})</summary>
          <p className="muted text-xs mt-1">Wrong maker? Pick the right person and Save: the ad's Meta ads are corrected too.</p>
          <table className="mt-3"><thead><tr><th>Ad</th><th>Status</th><th>Made by</th><th>Reviewed by</th><th>When</th><th>Note</th></tr></thead>
            <tbody>{done.map((d: any) => <tr key={d.id}><td>{d.id} · {d.name}</td><td><span className={`pill stage-${d.status}`}>{STATUS[d.status]}</span></td><td><MakerForm d={d} people={people}/></td><td>{d.review ? displayName(d.review.by) : "–"}</td><td>{when(d.review?.at)}</td><td style={{ maxWidth: 320 }}>{d.review?.note || ""}</td></tr>)}</tbody></table>
        </details>)}
    </Page>);
}
