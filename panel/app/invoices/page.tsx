import Link from "next/link";
import { safeSelect } from "../lib/data";
import { SubmitButton } from "../components/SubmitButton";
import { loadMonth, fileUrl } from "../lib/invoices";
import { setInvoice, addInvoice, markSent, saveSource } from "./actions";
import { RECURRENCES, RECURRENCE_LABEL as RL, FOLDERS, FOLDER_LABEL as FL, PAID_WITH, addMonths, monthLabel, defaultMonth } from "../../lib/shared/invoices.mjs";
import { peopleList, personName } from "../../lib/shared/people.mjs";
export const dynamic = "force-dynamic";
type Row = any;
const sofiaDay = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Europe/Sofia" });
const money = (n: number | null | undefined, cur = "EUR") => n == null ? "" : `${Math.abs(n).toLocaleString("bg-BG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur === "EUR" ? "€" : cur}`;
const day = (d?: string | null) => d ? `${d.slice(8, 10)}.${d.slice(5, 7)}` : "";
const mb = (b: number) => b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`;
const isLink = (s?: string | null) => !!s && /^https?:\/\//i.test(s);
const RECURRENCE_LABEL = RL as Record<string, string>, FOLDER_LABEL = FL as Record<string, string>;
const ACCEPT = "application/pdf,image/jpeg,image/png,image/webp,image/heic,text/html,.html,.htm,.xml,.csv,.xlsx";
function RowRef({ r }: {
    r: Row;
}) {
    return (<>
      <input type="hidden" name="month" value={r.month}/>
      {r.id ? <input type="hidden" name="id" value={r.id}/> : <input type="hidden" name="source_id" value={r.source_id}/>}
    </>);
}
function InvoiceRow({ r }: {
    r: Row;
}) {
    const s = r.source || {};
    const bank = (r.bank || []) as any[];
    const paid = bank.reduce((t, l) => t + Math.abs(Number(l.amount) || 0), 0);
    const files = (r.files || []) as any[];
    return (<div className={`task inv ${r.status === "not_needed" ? "is-done" : ""}`} id={r.id ? `inv-${r.id}` : undefined}>
      <span className={`inv-dot ${r.status}`} aria-hidden/>
      <div className="task-body">
        <div className="task-title">{r.label}{s.what ? <span className="muted inv-what"> · {s.what}</span> : null}</div>
        <div className="task-meta">
          {r.status === "received" && (r.sent_at ? <span className="pill good-pill">Sent to accountant {day(r.sent_at.slice(0, 10))}</span> : <span className="pill">Not sent yet</span>)}
          {s.inbox ? <span>Arrives: <strong>{s.inbox}</strong></span> : r.source_id != null ? <span className="warn">Where it arrives: not set</span> : null}
          {s.paid_with && <span>Paid with: {s.paid_with}</span>}
          {s.owner && <span>Gets it: {personName(s.owner)}</span>}
          {s.folder && <span className="pill">{FOLDER_LABEL[s.folder] || s.folder}</span>}
          {r.invoice_no && <span>No. {r.invoice_no}</span>}
          {r.invoice_date && <span>Dated {day(r.invoice_date)}</span>}
          {r.amount != null ? <span>{money(r.amount, r.currency)}</span> : s.amount != null ? <span>usually {money(s.amount, s.currency)}</span> : null}
        </div>
        {s.how && <p className="task-note">{isLink(s.how) ? <a href={s.how} target="_blank" rel="noreferrer">Where to get it ↗</a> : s.how}</p>}
        {r.note && <p className="task-note">{r.note}</p>}

        {bank.length > 0 && (<details className="task-edit">
            <summary>{r.status === "missing" ? <span className="bad">Paid {money(-paid)} in {bank.length} payment{bank.length > 1 ? "s" : ""}, no invoice yet</span> : <>Bank: {bank.length} payment{bank.length > 1 ? "s" : ""}, {money(-paid)}</>}</summary>
            <ul className="inv-bank">{bank.map((l, i) => <li key={i}><span className="tabular-nums">{day(l.date)} · {money(l.amount)}</span> <span className="muted">{l.text}</span></li>)}</ul>
          </details>)}

        {files.length > 0 && (<ul className="inv-files">
            {files.map((f) => (<li key={f.file}>
                <a href={fileUrl(r.id, f.file)} target="_blank" rel="noreferrer">{f.name}</a> <span className="muted">{mb(f.bytes)}</span>
                <form method="post" action="/api/invoice-file" encType="multipart/form-data" className="inline">
                  <input type="hidden" name="id" value={r.id}/><input type="hidden" name="month" value={r.month}/><input type="hidden" name="remove" value={f.file}/>
                  <button type="submit" className="link-btn">Remove</button>
                </form>
              </li>))}
          </ul>)}

        {r.status !== "not_needed" && (<form method="post" action="/api/invoice-file" encType="multipart/form-data" className="task-form inv-upload">
            <RowRef r={r}/>
            <input type="file" name="file" multiple accept={ACCEPT} required aria-label="Invoice file"/>
            <button type="submit" className="ghost">{files.length ? "Add another file" : "Attach invoice"}</button>
          </form>)}

        <details className="task-edit">
          <summary>{r.status === "not_needed" ? "Details · expected after all?" : "Details · not needed this month?"}</summary>
          <form key={`${r.id}-${r.updated_at || ""}`} action={setInvoice} className="task-form">
            <RowRef r={r}/>
            <input name="invoice_no" defaultValue={r.invoice_no || ""} placeholder="Invoice no." aria-label="Invoice number" maxLength={60}/>
            <input type="date" name="invoice_date" defaultValue={r.invoice_date || ""} aria-label="Invoice date"/>
            <input name="amount" defaultValue={r.amount ?? ""} placeholder="Amount" inputMode="decimal" aria-label="Amount" style={{ width: 110 }}/>
            <input name="currency" defaultValue={r.currency || "EUR"} aria-label="Currency" maxLength={3} style={{ width: 70 }}/>
            <textarea name="note" defaultValue={r.note || ""} maxLength={1000} placeholder="Note for this month (e.g. asked for the original, comes late)" className="task-full"/>
            <div className="task-full task-actions">
              <SubmitButton>Save</SubmitButton>
              {r.status === "missing" && <SubmitButton name="status" value="received" className="ghost">Have it (paper / elsewhere)</SubmitButton>}
              {r.status !== "not_needed" && <SubmitButton name="status" value="not_needed" className="ghost">Not needed this month</SubmitButton>}
              {r.status === "not_needed" && <SubmitButton name="status" value="missing" className="ghost">Expected after all</SubmitButton>}
            </div>
          </form>
          {r.status === "received" && r.sent_at && (<form action={markSent} className="mt-2"><input type="hidden" name="month" value={r.month}/><input type="hidden" name="undo_id" value={r.id}/><SubmitButton className="ghost">Not sent after all</SubmitButton></form>)}
        </details>
      </div>
    </div>);
}
function SourceFields({ s, people, inboxes, start = "" }: {
    s?: any;
    people: {
        key: string;
        name: string;
    }[];
    inboxes: string[];
    start?: string;
}) {
    return (<>
      <input name="name" defaultValue={s?.name || ""} required maxLength={80} placeholder="Supplier (e.g. Railway)" aria-label="Supplier" className="task-grow"/>
      <input name="what" defaultValue={s?.what || ""} maxLength={200} placeholder="What for (e.g. panel hosting)" aria-label="What for" className="task-grow"/>
      <label className="inv-field">Arrives in<input name="inbox" defaultValue={s?.inbox || ""} list="inv-inboxes" maxLength={80} placeholder="whose inbox / portal"/></label>
      <label className="inv-field">Paid with<input name="paid_with" defaultValue={s?.paid_with || ""} list="inv-paid" maxLength={60} placeholder="card / transfer"/></label>
      <label className="inv-field">How often
        <select name="recurrence" defaultValue={s?.recurrence || "monthly"}>{(RECURRENCES as string[]).map((r) => <option key={r} value={r}>{RECURRENCE_LABEL[r]}</option>)}</select>
      </label>
      <label className="inv-field">From month<input type="month" name="start_month" defaultValue={s ? s.start_month || "" : start}/></label>
      <label className="inv-field">Until<input type="month" name="end_month" defaultValue={s?.end_month || ""}/></label>
      <label className="inv-field">Folder
        <select name="folder" defaultValue={s?.folder || ""}><option value="">–</option>{(FOLDERS as string[]).map((f) => <option key={f} value={f}>{FOLDER_LABEL[f]}</option>)}</select>
      </label>
      <label className="inv-field">Who gets it
        <select name="owner" defaultValue={s?.owner || ""}><option value="">Anyone</option>{people.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}</select>
      </label>
      <label className="inv-field">Usual amount<input name="amount" defaultValue={s?.amount ?? ""} inputMode="decimal" style={{ width: 100 }}/></label>
      <label className="inv-field">Bank shows<input name="bank_match" defaultValue={s?.bank_match || ""} maxLength={200} placeholder="words on the statement, comma separated" className="task-grow"/></label>
      <input name="how" defaultValue={s?.how || ""} maxLength={500} placeholder="Where to get it: a link, or the steps" aria-label="How to get it" className="task-full"/>
      <input type="hidden" name="flags" value="1"/>
      <label className="inv-check"><input type="checkbox" name="needs_invoice" defaultChecked={s ? s.needs_invoice !== false : true}/> Needs an invoice</label>
      <label className="inv-check"><input type="checkbox" name="active" defaultChecked={s ? s.active !== false : true}/> Active</label>
      <datalist id="inv-inboxes">{inboxes.map((x) => <option key={x} value={x}/>)}</datalist>
      <datalist id="inv-paid">{(PAID_WITH as string[]).map((x) => <option key={x} value={x}/>)}</datalist>
    </>);
}
export default async function Invoices({ searchParams }: {
    searchParams: Promise<Record<string, string | undefined>>;
}) {
    const sp = await searchParams;
    const today = sofiaDay(new Date());
    const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.m || "") ? sp.m! : defaultMonth(today);
    const [board, sources] = await Promise.all([loadMonth(month), safeSelect("invoice_sources")]);
    const S = board.summary;
    const rows = board.rows as Row[];
    const missing = rows.filter((r) => r.status === "missing"), got = rows.filter((r) => r.status === "received"), skip = rows.filter((r) => r.status === "not_needed");
    const people = peopleList() as {
        key: string;
        name: string;
    }[];
    const inboxes = [...new Set((sources as any[]).map((s) => s.inbox).filter(Boolean))] as string[];
    const sortedSources = [...(sources as any[])].sort((a, b) => Number(b.active !== false) - Number(a.active !== false) || String(a.name).localeCompare(String(b.name)));
    const thisMonth = today.slice(0, 7);
    const closed = S.expected > 0 && !S.missing && !S.unsent;
    return (<main className="page">
      <div className="page-head">
        <h1>Invoices</h1>
        <span className="sub">
          {S.expected ? <><strong>{S.received}</strong> of {S.expected} in{S.missing ? <> · <span className="bad">{S.missing} missing</span></> : ""}{S.paid_no_invoice ? <> · <span className="bad">{S.paid_no_invoice} paid without an invoice</span></> : ""}</> : "Nothing expected this month yet."}
        </span>
      </div>

      <div className="pager">
        <Link href={`/invoices?m=${addMonths(month, -1)}`} aria-label="Previous month">‹</Link>
        <strong>{monthLabel(month)}</strong>
        {month < thisMonth ? <Link href={`/invoices?m=${addMonths(month, 1)}`} aria-label="Next month">›</Link> : <span className="off">›</span>}
      </div>

      {sp.err && <div className="card bad">Not saved: {sp.err}</div>}

      {!sources.length && (<div className="card">
          <p><strong>Start by listing where invoices come from.</strong> Add each supplier once below (e.g. Railway, arrives in the personal inbox, every month). Each month it then waits here as missing until its file is attached.</p>
        </div>)}

      {closed ? (<div className="card good">All {S.received} invoices are in and sent to the accountant.</div>) : S.unsent > 0 && (<form action={markSent} className="card inv-send">
          <input type="hidden" name="month" value={month}/>
          <span>{S.unsent} invoice{S.unsent > 1 ? "s" : ""} in and not yet sent to the accountant{S.missing ? <>, <span className="bad">{S.missing} still missing</span></> : ""}.</span>
          <SubmitButton>Mark {S.unsent > 1 ? `all ${S.unsent}` : "it"} as sent</SubmitButton>
        </form>)}

      {missing.length > 0 && (<section className="card task-list">
          <h2 className="inv-h">Missing ({missing.length})</h2>
          {missing.map((r) => <InvoiceRow key={r.id || `s${r.source_id}`} r={r}/>)}
        </section>)}
      {got.length > 0 && (<section className="card task-list">
          <h2 className="inv-h">In ({got.length})</h2>
          {got.map((r) => <InvoiceRow key={r.id} r={r}/>)}
        </section>)}
      {skip.length > 0 && (<details className="more">
          <summary>Not needed this month<span className="hint">{skip.length}</span></summary>
          <div className="body task-list">{skip.map((r) => <InvoiceRow key={r.id} r={r}/>)}</div>
        </details>)}

      <details className="more">
        <summary>Add a one-off invoice for {monthLabel(month)}<span className="hint">a supplier that is not on the list</span></summary>
        <form action={addInvoice} className="body task-form">
          <input type="hidden" name="month" value={month}/>
          <input name="name" required maxLength={80} placeholder="Supplier" aria-label="Supplier" className="task-grow"/>
          <input name="amount" placeholder="Amount" inputMode="decimal" aria-label="Amount" style={{ width: 110 }}/>
          <input name="note" maxLength={1000} placeholder="Where it arrives, what it was for" aria-label="Note" className="task-grow"/>
          <SubmitButton>Add</SubmitButton>
        </form>
      </details>

      <details className="more" open={!sources.length}>
        <summary>Where invoices come from<span className="hint">{sources.length} supplier{sources.length === 1 ? "" : "s"} · tap one to change it</span></summary>
        <div className="body task-list">
          {sortedSources.map((s) => (<div key={s.id} className={`task inv ${s.active === false ? "is-done" : ""}`}>
              <span className={`inv-dot ${s.needs_invoice === false ? "not_needed" : "source"}`} aria-hidden/>
              <div className="task-body">
                <div className="task-title">{s.name}{s.what ? <span className="muted inv-what"> · {s.what}</span> : null}</div>
                <div className="task-meta">
                  <span>{s.needs_invoice === false ? "No invoice needed" : RECURRENCE_LABEL[s.recurrence] || s.recurrence}{s.start_month && s.recurrence !== "irregular" ? ` from ${monthLabel(s.start_month)}` : ""}{s.end_month ? ` until ${monthLabel(s.end_month)}` : ""}</span>
                  {s.inbox ? <span>Arrives: <strong>{s.inbox}</strong></span> : s.needs_invoice !== false && <span className="warn">Where it arrives: not set</span>}
                  {s.paid_with && <span>Paid with: {s.paid_with}</span>}
                  {s.bank_match && <span>Bank shows: <code>{s.bank_match}</code></span>}
                  {s.active === false && <span>Stopped</span>}
                </div>
                <details className="task-edit">
                  <summary>Edit</summary>
                  <form key={`${s.id}-${s.updated_at || ""}`} action={saveSource} className="task-form">
                    <input type="hidden" name="id" value={s.id}/><input type="hidden" name="month" value={month}/>
                    <SourceFields s={s} people={people} inboxes={inboxes}/>
                    <div className="task-full task-actions"><SubmitButton>Save</SubmitButton></div>
                  </form>
                </details>
              </div>
            </div>))}
          <form action={saveSource} className="task-form inv-new">
            <input type="hidden" name="month" value={month}/>
            <strong className="task-full">Add a supplier</strong>
            <SourceFields people={people} inboxes={inboxes} start={month}/>
            <div className="task-full task-actions"><SubmitButton>Add supplier</SubmitButton></div>
          </form>
        </div>
      </details>
    </main>);
}
