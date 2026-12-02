"use client";
import { useState } from "react";
export default function Login() {
    const [pw, setPw] = useState("");
    const [err, setErr] = useState("");
    async function submit(e: React.FormEvent) {
        e.preventDefault();
        setErr("");
        const r = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw }) });
        if (r.ok)
            window.location.href = "/";
        else
            setErr(r.status === 429 ? "Твърде много опити." : "Грешна парола.");
    }
    return (<main className="mx-auto mt-24 max-w-xs px-4">
      <form onSubmit={submit} className="card space-y-3">
        <h1 className="text-lg font-semibold" style={{ color: "var(--accent)" }}>inflora</h1>
        <input type="password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Парола" className="w-full"/>
        <button type="submit" className="w-full">Вход</button>
        {err && <p className="bad text-sm">{err}</p>}
      </form>
    </main>);
}
