"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
const ITEMS: {
    href: string;
    label: string;
    exec?: boolean;
}[] = [
    { href: "/", label: "Profit" },
    { href: "/support", label: "Support" },
    { href: "/inventory", label: "Inventory" },
    { href: "/economics", label: "Economics", exec: true },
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
export function Nav({ exec }: {
    exec: boolean;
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
            </Link>))}
        </div>
        <ThemeSwitch />
      </div>
    </nav>);
}
