import path from "node:path";
import { existsSync, statSync } from "node:fs";
import { DATA_DIR } from "../lib/data";
export const dynamic = "force-dynamic";
export default function AdMap() {
    const file = path.join(DATA_DIR, "account_map", "index.html");
    const at = existsSync(file) ? statSync(file).mtime : null;
    return (<main style={{ padding: "12px 16px 0" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap", marginBottom: 8 }}>
        <h1 style={{ margin: 0, fontSize: 20 }}>Ad map</h1>
        <span style={{ fontSize: 13, opacity: 0.7 }}>
          {at ? `Updated ${at.toLocaleDateString("bg-BG", { timeZone: "Europe/Sofia", day: "numeric", month: "short" })}` : "Not uploaded yet"} ·{" "}
          <a href="/api/exec/map" target="_blank" rel="noreferrer">Open full screen</a>
        </span>
      </div>
      <iframe src="/api/exec/map" title="Ad map" style={{ width: "100%", height: "calc(100vh - 120px)", border: "1px solid var(--line, #e5e5e5)", borderRadius: 8, background: "#fff" }}/>
    </main>);
}
