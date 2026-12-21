"use client";
import { useActionState, useEffect, useRef, useState } from "react";
import { reviewDraft, type ReviewState } from "./actions";
type Media = {
    file: string;
    kind: string;
    url: string;
    mime: string;
};
type Props = {
    d: {
        id: string;
        page_name: string;
        primary_texts: string[];
        headlines: string[];
        descriptions: string[];
        link_url: string;
        media: Media[];
        hash: string;
        status: string;
    };
    approvers: {
        id: string;
        label: string;
    }[];
    decide: boolean;
};
const domain = (u: string) => { try {
    return new URL(u).host.replace(/^www\./, "");
}
catch {
    return u;
} };
export function ReviewCard({ d, approvers, decide }: Props) {
    const [who, setWho] = useState("");
    const [read, setRead] = useState(false);
    const [watched, setWatched] = useState<Record<string, number>>({});
    const [meta, setMeta] = useState<Record<string, any>>({});
    const [state, action, pending] = useActionState<ReviewState, FormData>(reviewDraft, null);
    const end = useRef<HTMLDivElement>(null);
    useEffect(() => { try {
        setWho(localStorage.getItem("reviewer") || "");
    }
    catch { } }, []);
    useEffect(() => {
        if (!end.current || read)
            return;
        const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setRead(true), { threshold: 1 });
        io.observe(end.current);
        return () => io.disconnect();
    }, [read]);
    const onVideo = (file: string) => (e: React.SyntheticEvent<HTMLVideoElement>) => {
        const v = e.currentTarget;
        if (!v.duration || !isFinite(v.duration))
            return;
        let s = 0;
        for (let i = 0; i < v.played.length; i++)
            s += v.played.end(i) - v.played.start(i);
        const frac = Math.min(1, s / v.duration);
        setWatched((w) => (frac > (w[file] || 0) ? { ...w, [file]: Math.round(frac * 1000) / 1000 } : w));
        setMeta((m) => (m[file]?.duration ? m : { ...m, [file]: { duration: v.duration, width: v.videoWidth, height: v.videoHeight } }));
    };
    const videos = d.media.filter((m) => m.kind === "video");
    const watchedAll = videos.every((m) => (watched[m.file] || 0) >= 0.9);
    const canApprove = !!who && read && watchedAll && d.media.length > 0;
    const pick = (v: string) => { setWho(v); try {
        localStorage.setItem("reviewer", v);
    }
    catch { } };
    const head = d.headlines[0], desc = d.descriptions[0];
    return (<div className="review-grid">
      <div className="fbpost" aria-label="Preview as it shows in the feed">
        <div className="fbpost-head">
          <div className="fbpost-avatar" aria-hidden>{(d.page_name || "?").charAt(0)}</div>
          <div><div className="fbpost-page">{d.page_name}</div><div className="fbpost-sp">Sponsored</div></div>
        </div>
        <div className="fbpost-text">{d.primary_texts[0]}</div>
        {d.primary_texts.slice(1).map((t, i) => <div key={i} className="fbpost-variant"><div className="fbpost-sp">Primary text, variant {i + 2}</div><div style={{ whiteSpace: "pre-wrap" }}>{t}</div></div>)}
        {d.media.map((m) => (<div key={m.file} className="fbpost-media">
            {m.kind === "video"
                ? <video src={m.url} controls playsInline preload="metadata" onTimeUpdate={onVideo(m.file)} onEnded={onVideo(m.file)} onLoadedMetadata={onVideo(m.file)}/>
                : <img src={m.url} alt="" onLoad={(e) => { const t = e.currentTarget; setMeta((x) => ({ ...x, [m.file]: { width: t.naturalWidth, height: t.naturalHeight } })); }}/>}
          </div>))}
        <div className="fbpost-link">
          <div style={{ minWidth: 0 }}>
            <div className="fbpost-domain">{domain(d.link_url)}</div>
            {head && <div className="fbpost-headline">{head}</div>}
            {desc && <div className="fbpost-desc">{desc}</div>}
          </div>
          <span className="fbpost-cta">Shop now</span>
        </div>
        {(d.headlines.length > 1 || d.descriptions.length > 1) && (<div className="fbpost-end">Other headlines: {d.headlines.slice(1).join(" · ") || "none"}{d.descriptions.length > 1 ? ` · other descriptions: ${d.descriptions.slice(1).join(" · ")}` : ""}</div>)}
        <div className="fbpost-end" ref={end}>End of the ad · link: {d.link_url}</div>
      </div>

      {decide && (<form action={action} className="space-y-3">
          <input type="hidden" name="id" value={d.id}/>
          <input type="hidden" name="hash" value={d.hash}/>
          <input type="hidden" name="by" value={who}/>
          <input type="hidden" name="read" value={read ? "1" : "0"}/>
          <input type="hidden" name="watched" value={JSON.stringify(watched)}/>
          <input type="hidden" name="meta" value={JSON.stringify(meta)}/>
          <label className="gate" style={{ gap: 10 }}>
            <span className="muted">I am</span>
            <select value={who} onChange={(e) => pick(e.target.value)} required>
              <option value="">choose…</option>
              {approvers.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
            </select>
          </label>
          <div className={`gate ${read ? "ok" : ""}`}><span className="dot"/>{read ? "Copy read to the end" : "Scroll to the end of the ad"}</div>
          {videos.map((m, i) => {
                const p = Math.round((watched[m.file] || 0) * 100);
                return <div key={m.file} className={`gate ${p >= 90 ? "ok" : ""}`}><span className="dot"/>Video {videos.length > 1 ? i + 1 : ""} watched {p}%{p < 90 ? " (90% needed, skipping ahead doesn't count)" : ""}</div>;
            })}
          <textarea name="note" rows={4} placeholder="Note (needed to request changes or reject; optional on approve)" style={{ width: "100%" }}/>
          <div className="review-actions">
            <button type="submit" name="decision" value="approve" disabled={!canApprove || pending} title={canApprove ? "" : "Read the whole ad and watch the video first"}>Approve</button>
            <button type="submit" name="decision" value="changes" className="btn-ghost" disabled={!who || pending}>Request changes</button>
            <button type="submit" name="decision" value="reject" className="btn-bad" disabled={!who || pending}>Reject</button>
          </div>
          {state?.error && <p className="bad" role="alert">{state.error}</p>}
          {state?.ok && <p className="good">{state.ok}</p>}
        </form>)}
    </div>);
}
