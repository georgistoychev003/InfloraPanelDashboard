"use client";
import { useCallback, useEffect, useState } from "react";
type Msg = {
    from: string;
    name?: string | null;
    text: string;
    time?: string;
};
type Item = {
    id: string;
    channel: string;
    page_name?: string;
    ad?: string | null;
    text: string;
    thread?: Msg[];
    created_time?: string;
    status: string;
    action?: string;
    draft?: string;
    private_draft?: string;
    final_text?: string;
    final_private?: string;
    final_action?: string;
    category?: string;
    error?: string;
    post_url?: string;
    inbox_url?: string;
    window_hours_left?: number;
};
const COMMENT_ACTIONS: [
    string,
    string
][] = [
    ["reply", "Reply publicly"], ["like_reply", "Like + reply publicly"], ["private_reply", "Reply in a private message"],
    ["reply_private", "Reply publicly + private message"], ["like", "Just like it"], ["hide", "Hide the comment"], ["delete", "Delete the comment"],
];
const MESSENGER_ACTIONS: [
    string,
    string
][] = [["message", "Send message"]];
const NEEDS_TEXT = new Set(["reply", "like_reply", "private_reply", "reply_private", "message"]);
const CHANNEL: Record<string, string> = { fb_comment: "Facebook comment", messenger: "Messenger", ig_comment: "Instagram comment" };
const when = (iso?: string) => (iso ? new Date(String(iso).replace("+0000", "Z")).toLocaleString("bg-BG", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
function Card({ it, onDone }: {
    it: Item;
    onDone: () => void;
}) {
    const actions = it.channel === "messenger" ? MESSENGER_ACTIONS : COMMENT_ACTIONS;
    const startAction = actions.some(([a]) => a === (it.final_action || it.action)) ? (it.final_action || it.action)! : actions[0][0];
    const [action, setAction] = useState(startAction);
    const [text, setText] = useState(it.final_text ?? it.draft ?? "");
    const [priv, setPriv] = useState(it.final_private ?? it.private_draft ?? "");
    const [note, setNote] = useState("");
    const [showNote, setShowNote] = useState(false);
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState("");
    const approved = it.status === "approved";
    const showPublic = NEEDS_TEXT.has(action) && action !== "private_reply";
    const showPrivate = action === "private_reply" || action === "reply_private";
    const missingText = (showPublic && !text.trim()) || (action === "private_reply" && !(priv || text).trim());
    async function decide(decision: string) {
        setBusy(true);
        setErr("");
        const body: Record<string, unknown> = { id: it.id, decision };
        if (decision === "approve")
            Object.assign(body, { action, draft: text, private_draft: action === "private_reply" ? (priv || text) : priv });
        if (decision === "reject")
            body.note = note;
        const r = await fetch("/api/support/decide", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        const j = await r.json().catch(() => ({}));
        setBusy(false);
        if (!r.ok)
            return setErr(j.error || "Something went wrong");
        onDone();
    }
    return (<article className={`msg ${approved ? "done" : ""}`}>
      <div className="msg-meta">
        <strong style={{ color: "var(--ink)" }}>{CHANNEL[it.channel] ?? it.channel}</strong>
        <span>{it.page_name}</span>
        {it.ad && <span>· ad “{it.ad}”</span>}
        <span>· {when(it.created_time)}</span>
        {it.channel === "messenger" && it.window_hours_left != null && <span className={it.window_hours_left < 4 ? "bad" : ""}>· {Math.max(0, Math.floor(it.window_hours_left))} h left to answer</span>}
        <span style={{ marginLeft: "auto" }}>
          {approved ? <span className="status-pill ready">Ready to send</span> : it.error ? <span className="status-pill err">Failed: {it.error}</span> : !it.draft ? <span className="status-pill new">New</span> : null}
        </span>
      </div>

      {it.thread && it.thread.length > 1 ? (<div className="thread">
          {it.thread.slice(-6).map((m, i) => <div key={i} className={m.from === "customer" ? "" : "us"}><strong>{m.from === "customer" ? (m.name || "Customer") : "Us"}:</strong> {m.text}</div>)}
        </div>) : <div className="msg-text">{it.text}</div>}

      {approved ? (<div className="msg-actions">
          <span className="sub">{actions.find(([a]) => a === (it.final_action || action))?.[1]}{it.final_text ? `: “${it.final_text.slice(0, 120)}${it.final_text.length > 120 ? "…" : ""}”` : ""}</span>
          <button className="ghost" disabled={busy} onClick={() => decide("reopen")}>Change</button>
        </div>) : (<>
          <div>
            <select value={action} onChange={(e) => setAction(e.target.value)} aria-label="What to do">
              {actions.map(([a, l]) => <option key={a} value={a}>{l}</option>)}
            </select>
          </div>
          {showPublic && (<div>
              <label>{it.channel === "messenger" ? "Your message" : "Your public reply"}{!it.draft ? " (no draft yet: write it, or ask Claude to draft with /support)" : ""}</label>
              <textarea value={text} onChange={(e) => setText(e.target.value)}/>
            </div>)}
          {showPrivate && (<div>
              <label>Private message to this person</label>
              <textarea value={priv || (action === "private_reply" ? text : "")} onChange={(e) => setPriv(e.target.value)}/>
            </div>)}
          {showNote && (<div>
              <label>What should the answer say instead? (teaches the AI drafts)</label>
              <textarea value={note} onChange={(e) => setNote(e.target.value)} style={{ minHeight: 60 }}/>
            </div>)}
          <div className="msg-actions">
            <button disabled={busy || missingText} onClick={() => decide("approve")}>Approve</button>
            <button className="ghost" disabled={busy} onClick={() => decide("skip")} title="Close it without answering">No reply needed</button>
            {it.draft && !showNote && <button className="ghost" onClick={() => setShowNote(true)}>Draft is wrong…</button>}
            {showNote && <button className="danger" disabled={busy || !note.trim()} onClick={() => decide("reject")}>Send feedback</button>}
            {(it.post_url || it.inbox_url) && <a href={it.inbox_url || it.post_url} target="_blank" rel="noreferrer" className="sub" style={{ marginLeft: "auto" }}>Open on Facebook ↗</a>}
          </div>
          {err && <div className="bad" style={{ fontSize: 13 }}>{err}</div>}
        </>)}
    </article>);
}
const DEMO: Item[] = [
    { id: "demo-1", channel: "fb_comment", page_name: "Inflora", ad: "Example ad", text: "Колко време се пие една опаковка?", created_time: new Date().toISOString(), status: "drafted", action: "reply", draft: "Една опаковка е за 30 дни, по 1 капсула на ден. (preview text)" },
    { id: "demo-2", channel: "messenger", page_name: "Inflora", text: "Здравейте, кога ще пристигне поръчката ми?", created_time: new Date().toISOString(), status: "new", window_hours_left: 20,
        thread: [{ from: "customer", name: "Customer", text: "Здравейте, поръчах вчера." }, { from: "page", text: "Здравейте! Благодарим за поръчката." }, { from: "customer", name: "Customer", text: "Кога ще пристигне поръчката ми?" }] },
];
export function Inbox() {
    const [items, setItems] = useState<Item[] | null>(null);
    const [updated, setUpdated] = useState<string | null>(null);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState<"" | "pull" | "send">("");
    const [out, setOut] = useState("");
    const load = useCallback(async () => {
        if (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("demo") === "1") {
            setItems(DEMO);
            setUpdated(null);
            setError("");
            return;
        }
        const r = await fetch("/api/support/queue", { cache: "no-store" });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) {
            setError(j.error || "Could not load the queue");
            setItems([]);
            return;
        }
        setError("");
        setItems(j.items || []);
        setUpdated(j.updated || null);
    }, []);
    useEffect(() => { load(); }, [load]);
    async function pull() {
        setBusy("pull");
        setOut("");
        const r = await fetch("/api/support/pull", { method: "POST" });
        const j = await r.json().catch(() => ({}));
        setBusy("");
        const lastLine = String(j.out || "").trim().split("\n").filter(Boolean).at(-1) || "";
        setOut(r.ok ? lastLine : `Check failed: ${lastLine || j.error || r.status}`);
        load();
    }
    async function send() {
        setBusy("send");
        setOut("");
        const r = await fetch("/api/support/execute", { method: "POST" });
        const j = await r.json().catch(() => ({}));
        setBusy("");
        setOut(r.ok && j.code === 0 ? "Sent." : `Some items failed. ${String(j.out || j.error || "").trim().split("\n").slice(-3).join(" ")}`);
        load();
    }
    const open = (items || []).filter((i) => i.status !== "approved");
    const ready = (items || []).filter((i) => i.status === "approved");
    return (<div className="inbox">
      <div className="page-head">
        <span className="sub">{items == null ? "Loading…" : `${open.length} waiting · ${ready.length} ready to send`}{updated ? ` · checked ${when(updated)}` : ""}</span>
        <button className="ghost" disabled={busy !== ""} onClick={pull}>{busy === "pull" ? "Checking Facebook…" : "Check for new messages"}</button>
      </div>
      {error && <div className="card bad">{error}</div>}
      {out && <div className="card sub">{out}</div>}

      {items != null && items.length === 0 && !error && (<div className="card empty">All caught up. Nothing waiting for an answer.</div>)}
      {open.map((it) => <Card key={it.id + it.status} it={it} onDone={load}/>)}
      {ready.map((it) => <Card key={it.id + it.status} it={it} onDone={load}/>)}

      {ready.length > 0 && (<div className="sendbar">
          <span><strong>{ready.length}</strong> {ready.length === 1 ? "answer is" : "answers are"} approved and ready.</span>
          <button disabled={busy !== ""} onClick={send}>{busy === "send" ? "Sending…" : `Send ${ready.length} now`}</button>
        </div>)}
    </div>);
}
