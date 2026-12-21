import type { Metadata, Viewport } from "next";
import { Lora, Montserrat } from "next/font/google";
import "./globals.css";
import { Suspense } from "react";
import { Nav } from "./components/Nav";
import { NavProgress } from "./components/NavProgress";
import { sessionClaims } from "./lib/auth";
import { readSyncStatus } from "./lib/sync";
import { safeSelect } from "./lib/data";
const ui = Montserrat({ subsets: ["latin", "cyrillic"], weight: ["400", "500", "600", "700"], variable: "--font-ui", display: "swap" });
const serif = Lora({ subsets: ["latin", "cyrillic"], weight: ["500", "600", "700"], variable: "--font-serif", display: "swap" });
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#fdf6f7" };
export const metadata: Metadata = { title: "Inflora Panel", description: "Profit, support and stock for Inflora.", icons: { icon: "/inflora-logo.png" } };
const THEME_SCRIPT = `try{var t=localStorage.getItem('theme');if(t==='dark'||t==='light')document.documentElement.dataset.theme=t;}catch(e){}`;
export default async function RootLayout({ children }: {
    children: React.ReactNode;
}) {
    const claims = await sessionClaims();
    const st = claims ? readSyncStatus() : null;
    const review = claims?.role === "exec" ? (await safeSelect("ad_drafts")).filter((d) => d.status === "in_review").length : 0;
    return (<html lang="bg" data-theme="light" className={`${ui.variable} ${serif.variable}`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }}/></head>
      
      <body suppressHydrationWarning>
        {claims && <Suspense fallback={null}><NavProgress /></Suspense>}
        {claims && <Nav exec={claims.role === "exec"} sync={st ? { at: st.at, ok: st.ok } : null} review={review}/>}
        {children}
      </body>
    </html>);
}
