"use client";
import { useState } from "react";
import { createPortal } from "react-dom";
const src = (cid: string, s: number) => `/api/exec/ad-image/${cid}?s=${s}`;
export function AdThumb({ cid, fallback, video, off, size = "lg", title }: {
    cid?: string | null;
    fallback?: string | null;
    video?: boolean;
    off?: boolean;
    size?: "lg" | "sm";
    title?: string;
}) {
    const [pos, setPos] = useState<{
        x: number;
        y: number;
    } | null>(null);
    const [broken, setBroken] = useState(false);
    const small = cid ? src(cid, 160) : fallback;
    const cls = `am-thumb ${size} ${off ? "off" : ""}`;
    if (!small || broken)
        return <span className={`${cls} empty`} title={title ? `${title} (no picture)` : "No picture"} aria-hidden>{video ? "▶" : "–"}</span>;
    const show = (e: React.MouseEvent<HTMLElement>) => {
        if (!cid)
            return;
        const r = e.currentTarget.getBoundingClientRect();
        const w = 300, h = 380;
        const x = r.right + 12 + w > window.innerWidth ? Math.max(8, r.left - 12 - w) : r.right + 12;
        const y = Math.max(8, Math.min(window.innerHeight - h - 8, r.top + r.height / 2 - h / 2));
        setPos({ x, y });
    };
    return (<a href={cid ? src(cid, 1080) : small} target="_blank" rel="noreferrer" className={cls} title={title} onMouseEnter={show} onMouseLeave={() => setPos(null)} onClick={(e) => e.stopPropagation()}>
      <img src={small} alt="" loading="lazy" onError={() => setBroken(true)}/>
      {video && <i className="am-play" aria-hidden>▶</i>}
      {pos && cid && createPortal(<span className="am-zoom" style={{ left: pos.x, top: pos.y }} aria-hidden>
          <img src={src(cid, 600)} alt=""/>
          {title && <span className="am-zoom-cap">{title}</span>}
        </span>, document.body)}
    </a>);
}
