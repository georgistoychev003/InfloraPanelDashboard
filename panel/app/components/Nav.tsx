"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
const ITEMS: {
    href: string;
    label: string;
    exec?: boolean;
}[] = [
    { href: "/", label: "Profit" },
    { href: "/tasks", label: "Tasks", exec: true },
    { href: "/invoices", label: "Invoices", exec: true },
    { href: "/support", label: "Support" },
    { href: "/inventory", label: "Inventory" },
    { href: "/economics", label: "Economics", exec: true },
    { href: "/winners", label: "Winners", exec: true },
    { href: "/tests", label: "Tests", exec: true },
    { href: "/leaderboard", label: "Leaderboard", exec: true },
    { href: "/review", label: "Review", exec: true },
    { href: "/map", label: "Ad map", exec: true },
];
function ThemeSwitch() {
    const [theme, setTheme] = useState<"light" | "dark">("light");
    useEffect(() => { setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light"); }, []);
    const flip = () => {
        const next = theme === "dark" ? "light" : "dark";
        document.documentElement.dataset.theme = next;
        try {
            localStorage.setItem("theme", next);
        }
        catch { }
        setTheme(next);
    };
    return (<button type="button" className="theme-switch" onClick={flip} aria-label={theme === "dark" ? "Switch to light" : "Switch to dark"} title={theme === "dark" ? "Light mode" : "Dark mode"}>
      {theme === "dark" ? "☀" : "☾"}
    </button>);
}
type Sync = {
    at: string;
    ok: boolean;
} | null;
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("bg-BG", { timeZone: "Europe/Sofia", hour: "2-digit", minute: "2-digit" });
const ago = (iso: string) => {
    const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
    return m < 1 ? "just now" : m < 60 ? `${m} min ago` : new Date(iso).toDateString() === new Date().toDateString() ? `at ${hhmm(iso)}` : new Date(iso).toLocaleDateString("bg-BG", { day: "numeric", month: "short" }) + ` ${hhmm(iso)}`;
};
function RefreshButton({ sync }: {
    sync: Sync;
}) {
    const router = useRouter();
    const [busy, setBusy] = useState(false);
    const [last, setLast] = useState<Sync>(sync);
    const [err, setErr] = useState("");
    const [, tick] = useState(0);
    useEffect(() => setLast(sync), [sync]);
    useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 60000); return () => clearInterval(t); }, []);
    const run = async () => {
        if (busy)
            return;
        setBusy(true);
        setErr("");
        try {
            const r = await fetch("/api/refresh", { method: "POST" });
            const j = await r.json().catch(() => null);
            if (j?.at)
                setLast({ at: j.at, ok: !!j.ok });
            if (!r.ok)
                setErr(j?.steps?.find((s: {
                    ok: boolean;
                }) => !s.ok)?.msg || j?.error || `HTTP ${r.status}`);
            router.refresh();
        }
        catch (e) {
            setErr((e as Error).message);
        }
        finally {
            setBusy(false);
        }
    };
    const failed = !!err || (last != null && !last.ok);
    const label = busy ? "Updating…" : failed ? "Update failed" : last ? `Updated ${ago(last.at)}` : "Not synced yet";
    return (<button type="button" className={`refresh ${busy ? "busy" : ""} ${failed ? "err" : ""}`} onClick={run} disabled={busy} title={err ? `Last update failed: ${err}` : failed ? "The last update failed. Tap to try again." : "Pull fresh orders, deliveries and stock now. Orders also update by themselves every 30 minutes."}>
      <span className="refresh-icon" aria-hidden>↻</span>
      <span className="refresh-text">{label}</span>
    </button>);
}
export function Nav({ exec, sync, review = 0 }: {
    exec: boolean;
    sync: Sync;
    review?: number;
}) {
    const path = usePathname() || "/";
    const active = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));
    return (<nav className="topnav">
      <div className="topnav-in">
        <Link href="/" className="brand" aria-label="Inflora panel home">
          
          <img src="/inflora-logo.png" alt="Inflora" width={112} height={23}/>
          <span className="brand-sub">panel</span>
        </Link>
        <div className="navlinks">
          {ITEMS.filter((i) => exec || !i.exec).map((i) => (<Link key={i.href} href={i.href} className={`navlink ${active(i.href) ? "on" : ""}`} aria-current={active(i.href) ? "page" : undefined}>
              {i.label}
              {i.href === "/review" && review > 0 && <span className="nav-badge" aria-label={`${review} waiting`}>{review}</span>}
            </Link>))}
        </div>
        <RefreshButton sync={sync}/>
        <ThemeSwitch />
      </div>
    </nav>);
}
