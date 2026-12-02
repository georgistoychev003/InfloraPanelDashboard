"use client";
import { useState } from "react";
export default function Login() {
    const [pw, setPw] = useState("");
    const [err, setErr] = useState("");
    const [show, setShow] = useState(false);
    const [busy, setBusy] = useState(false);
    async function submit(e: React.FormEvent) {
        e.preventDefault();
        if (!pw || busy)
            return;
        setErr("");
        setBusy(true);
        try {
            const r = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw }) });
            if (r.ok) {
                window.location.href = "/";
                return;
            }
            setErr(r.status === 429 ? "Твърде много опити. Опитай пак след малко." : "Грешна парола.");
        }
        catch {
            setErr("Няма връзка. Опитай пак.");
        }
        setBusy(false);
    }
    return (<main className="login">
      <form onSubmit={submit} className="login-card" noValidate>
        <img src="/inflora-logo.png" alt="Inflora" className="login-logo" width={150} height={31}/>
        <h1>Панел</h1>
        <p className="login-sub">Печалба, поръчки и наличност</p>
        <label htmlFor="pw" className="login-label">Парола</label>
        <div className="login-field">
          <input id="pw" type={show ? "text" : "password"} autoFocus autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} aria-invalid={!!err} aria-describedby={err ? "pw-err" : undefined}/>
          <button type="button" className="login-eye" onClick={() => setShow((x) => !x)} aria-label={show ? "Скрий паролата" : "Покажи паролата"}>
            {show ? "Скрий" : "Покажи"}
          </button>
        </div>
        {err && <p id="pw-err" className="login-err" role="alert">{err}</p>}
        <button type="submit" className="login-btn" disabled={!pw || busy}>{busy ? "Влизане…" : "Вход"}</button>
      </form>
    </main>);
}
