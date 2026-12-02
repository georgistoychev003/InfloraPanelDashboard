"use client";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
export function NavProgress() {
    const pathname = usePathname();
    const search = useSearchParams()?.toString();
    const [on, setOn] = useState(false);
    useEffect(() => { setOn(false); }, [pathname, search]);
    useEffect(() => {
        if (!on)
            return;
        const t = setTimeout(() => setOn(false), 12000);
        return () => clearTimeout(t);
    }, [on]);
    useEffect(() => {
        const click = (e: MouseEvent) => {
            if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
                return;
            const a = (e.target as Element | null)?.closest?.("a");
            if (!a || !a.href || (a.target && a.target !== "_self") || a.hasAttribute("download"))
                return;
            const url = new URL(a.href, location.href);
            if (url.origin !== location.origin || url.pathname.startsWith("/api/"))
                return;
            if (url.pathname + url.search === location.pathname + location.search)
                return;
            setOn(true);
        };
        document.addEventListener("click", click, true);
        return () => document.removeEventListener("click", click, true);
    }, []);
    return <div className={`navprog ${on ? "on" : ""}`} aria-hidden/>;
}
