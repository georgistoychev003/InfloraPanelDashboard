import { loadSupport, SUPPORT_DIR } from "../lib/support";
import { num, pct } from "../lib/data";
import { Inbox } from "./Inbox";
export const dynamic = "force-dynamic";
const CHANNEL: Record<string, string> = { fb_comment: "Comment", messenger: "Messenger", ig_comment: "Instagram" };
const OUTCOME: Record<string, string> = { reply: "Replied", like_reply: "Liked + replied", like: "Liked", private_reply: "Private message", reply_private: "Replied + private message", message: "Message sent", hide: "Hidden", delete: "Deleted" };
const when = (iso?: string) => (iso ? new Date(String(iso).replace("+0000", "Z")).toLocaleString("bg-BG", { timeZone: "Europe/Sofia", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "–");
export default async function Support() {
    const s = loadSupport();
    return (<main className="page">
      <div className="page-head">
        <h1>Support</h1>
        <span className="sub">Comments and messages on the Inflora pages. Nothing goes out until you approve and press Send.</span>
      </div>

      {s ? <Inbox /> : (<div className="card empty">Support files not found at <code>{SUPPORT_DIR}</code>.</div>)}

      {s && (<>
          <details className="more">
            <summary>Recently answered<span className="hint">{s.log.length} handled</span></summary>
            <div className="body">
              {s.log.length ? (<div className="scroll-x"><table>
                  <thead><tr><th>When</th><th>Customer wrote</th><th>What we did</th></tr></thead>
                  <tbody>{s.log.slice(0, 30).map((r: any) => (<tr key={r.id + (r.decided_at || "")}>
                      <td className="nowrap sub">{when(r.sent_at || r.decided_at)}<br />{CHANNEL[r.channel] ?? r.channel} · {r.page_name}</td>
                      <td style={{ maxWidth: 380 }}>{r.text}</td>
                      <td style={{ maxWidth: 380 }}>
                        {r.status === "sent" ? <strong>{OUTCOME[r.final_action] ?? r.final_action}</strong> : <span className="sub">No reply</span>}
                        {(r.final_text || r.final_private) && <div className="sub">“{r.final_text || r.final_private}”</div>}
                      </td>
                    </tr>))}</tbody>
                </table></div>) : <p className="empty">Nothing answered yet.</p>}
            </div>
          </details>

          <details className="more">
            <summary>When can the AI answer on its own?<span className="hint">all topics still need your approval</span></summary>
            <div className="body">
              <p className="sub" style={{ marginBottom: 10 }}>
                A topic can be answered automatically once you have approved 20 of its drafts and at least 9 in 10 needed no changes.
                Health, refunds, cancellations, complaints and business offers always stay with you. Median time to answer so far: {s.medianResponseH == null ? "–" : `${num(s.medianResponseH, 1)} hours`}.
              </p>
              <table>
                <thead><tr><th>Topic</th><th className="num">Decided</th><th className="num">Approved unchanged</th><th>Status</th></tr></thead>
                <tbody>{s.autonomy.map((a) => (<tr key={a.category}>
                    <td>{a.category}</td><td className="num">{a.decided}</td><td className="num">{pct(a.rate)}</td>
                    <td className="sub">{a.gate === "never" ? "Always you" : a.gate === "met" ? <span className="good">Ready: ask Claude to switch it on</span> : `${a.need} more to go`}</td>
                  </tr>))}</tbody>
              </table>
            </div>
          </details>
        </>)}
    </main>);
}
