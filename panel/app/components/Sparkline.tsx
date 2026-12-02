type Point = {
    date: string;
    v: number | null;
    sel: boolean;
};
const W = 240, H = 52, PAD = 4;
export function Sparkline({ points, refLine, fmt, label }: {
    points: Point[];
    refLine?: number;
    fmt: (v: number) => string;
    label: string;
}) {
    const vals = points.map((p) => p.v).filter((v): v is number => v != null && Number.isFinite(v));
    if (vals.length < 2)
        return <div className="spark-empty">Not enough days yet</div>;
    const scope = refLine != null ? [...vals, refLine] : vals;
    let lo = Math.min(...scope), hi = Math.max(...scope);
    if (hi - lo < 1e-9) {
        lo -= 1;
        hi += 1;
    }
    const n = points.length, slot = (W - PAD * 2) / Math.max(1, n - 1);
    const x = (i: number) => PAD + slot * i;
    const y = (v: number) => PAD + ((hi - v) / (hi - lo)) * (H - PAD * 2);
    const path = (only: boolean) => {
        let d = "", pen = false;
        points.forEach((p, i) => {
            const ok = p.v != null && Number.isFinite(p.v) && (!only || p.sel);
            if (!ok) {
                pen = false;
                return;
            }
            d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(p.v as number).toFixed(1)} `;
            pen = true;
        });
        return d.trim();
    };
    const lone = points.map((p, i) => ({ p, i })).filter(({ p, i }) => p.v != null && p.sel && (points[i - 1]?.v == null || !points[i - 1]?.sel) && (points[i + 1]?.v == null || !points[i + 1]?.sel));
    return (<svg className="spark" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label} per day`}>
      {points.map((p, i) => (<rect key={p.date} x={x(i) - slot / 2} y={0} width={slot} height={H} className="hit">
          <title>{`${p.date}: ${p.v == null ? "no data" : fmt(p.v)}`}</title>
        </rect>))}
      {refLine != null && <line x1={0} x2={W} y1={y(refLine)} y2={y(refLine)} className="ref"/>}
      <path d={path(false)} className="ln"/>
      <path d={path(true)} className="ln-sel"/>
      {lone.map(({ p, i }) => <circle key={p.date} cx={x(i)} cy={y(p.v as number)} r={2.5} className="pt-sel"/>)}
    </svg>);
}
