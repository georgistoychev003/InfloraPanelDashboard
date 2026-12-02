type Row = {
    date: string;
    spend: number;
    profit: number;
    orders: number;
    gross?: number;
    sel?: boolean;
};
const W = 720, H = 220, PAD = { t: 10, r: 6, b: 30, l: 108 };
const e0 = (x: number) => `${Math.round(x).toLocaleString("bg-BG")} €`;
function niceStep(span: number) {
    const raw = span / 4, p = 10 ** Math.floor(Math.log10(raw || 1)), m = raw / p;
    return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}
export function DailyChart({ rows }: {
    rows: Row[];
}) {
    if (!rows.length)
        return null;
    const max = Math.max(1, ...rows.map((r) => r.profit));
    const min = Math.min(0, ...rows.map((r) => r.profit));
    const step = niceStep(max - min);
    const top = Math.ceil(max / step) * step, bot = Math.floor(min / step) * step;
    const iw = W - PAD.l - PAD.r, ih = H - PAD.t - PAD.b;
    const y = (v: number) => PAD.t + ((top - v) / (top - bot)) * ih;
    const slot = iw / rows.length;
    const bw = Math.max(2, Math.min(26, slot * 0.62));
    const ticks: number[] = [];
    for (let v = bot; v <= top + 1e-9; v += step)
        ticks.push(v);
    const every = Math.ceil(rows.length / 8);
    const bar = (x: number, v: number, cls: string) => {
        const y0 = y(0), y1 = y(v), h = Math.abs(y1 - y0);
        if (h < 0.5)
            return null;
        const r = Math.min(4, h, bw / 2);
        const d = v >= 0
            ? `M${x},${y0} V${y1 + r} Q${x},${y1} ${x + r},${y1} H${x + bw - r} Q${x + bw},${y1} ${x + bw},${y1 + r} V${y0} Z`
            : `M${x},${y0} V${y1 - r} Q${x},${y1} ${x + r},${y1} H${x + bw - r} Q${x + bw},${y1} ${x + bw},${y1 - r} V${y0} Z`;
        return <path d={d} className={cls}/>;
    };
    return (<figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Profit per day, euros">
        {ticks.map((v) => (<g key={v}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} className={v === 0 ? "axis0" : "grid"}/>
            <text x={PAD.l - 8} y={y(v) + 4} textAnchor="end" className="tick">{e0(v)}</text>
          </g>))}
        {rows.map((r, i) => {
            const cx = PAD.l + slot * i + slot / 2;
            const cls = r.profit < 0 ? "b-neg" : r.sel ? "b-sel" : "b-pos";
            return (<g key={r.date} className="day">
              <rect x={PAD.l + slot * i} y={PAD.t} width={slot} height={ih} className="hit">
                <title>{`${r.date}\nProfit ${e0(r.profit)}\nRevenue ${e0(r.gross ?? 0)}\nAd spend ${e0(r.spend)}\nOrders ${r.orders}`}</title>
              </rect>
              {bar(cx - bw / 2, r.profit, cls)}
              {i % every === 0 && <text x={cx} y={H - 8} textAnchor="middle" className="tick">{r.date.slice(8)}.{r.date.slice(5, 7)}</text>}
            </g>);
        })}
      </svg>
    </figure>);
}
