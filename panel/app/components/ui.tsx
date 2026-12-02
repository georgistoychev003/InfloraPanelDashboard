import type { ReactNode } from "react";
export function Page({ title, sub, children }: {
    title: string;
    sub?: ReactNode;
    children: ReactNode;
}) {
    return (<main className="mx-auto max-w-7xl px-4 py-6 space-y-5">
      <header>
        <h1 className="text-xl font-semibold">{title}</h1>
        {sub && <p className="muted mt-1">{sub}</p>}
      </header>
      {children}
    </main>);
}
export function Card({ title, children, right }: {
    title?: string;
    children: ReactNode;
    right?: ReactNode;
}) {
    return (<section className="card">
      {(title || right) && (<div className="mb-3 flex items-center justify-between gap-2">
          {title && <h2 className="font-semibold">{title}</h2>}
          {right}
        </div>)}
      {children}
    </section>);
}
export function Stat({ label, value, hint, tone }: {
    label: string;
    value: ReactNode;
    hint?: ReactNode;
    tone?: "good" | "warn" | "bad";
}) {
    return (<div className="card">
      <div className="muted text-xs uppercase tracking-wide">{label}</div>
      <div className={`mt-1 text-2xl font-semibold tabular-nums ${tone ?? ""}`}>{value}</div>
      {hint && <div className="muted mt-1 text-xs">{hint}</div>}
    </div>);
}
export function Grid({ children, cols = 4 }: {
    children: ReactNode;
    cols?: 2 | 3 | 4;
}) {
    const c = cols === 2 ? "sm:grid-cols-2" : cols === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2 lg:grid-cols-4";
    return <div className={`grid grid-cols-1 gap-3 ${c}`}>{children}</div>;
}
export function Empty({ children }: {
    children: ReactNode;
}) {
    return <p className="muted py-4 text-center">{children}</p>;
}
