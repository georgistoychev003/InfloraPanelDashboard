"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, safeSelect } from "../lib/data";
import { sessionClaims } from "../lib/auth";
import { audit } from "../lib/drafts";
import { ensureRow, saveRow } from "../lib/invoices";
import { invoicePatch, sourcePatch } from "../../lib/shared/invoices.mjs";
async function who() {
    const c = await sessionClaims();
    if (!c)
        throw new Error("Log in first.");
    if (c.role !== "exec")
        throw new Error("Founders only.");
    return `panel:${c.role}`;
}
const pick = (form: FormData, keys: string[]) => {
    const o: Record<string, string> = {};
    for (const k of keys)
        if (form.has(k))
            o[k] = String(form.get(k) ?? "");
    return o;
};
const num = (v: FormDataEntryValue | null) => (v == null || v === "" ? null : Number(v));
const done = (month: string, err?: string): never => {
    revalidatePath("/invoices");
    redirect(`/invoices?m=${month}${err ? `&err=${encodeURIComponent(err)}` : ""}`);
};
export async function setInvoice(form: FormData) {
    const actor = await who();
    const month = String(form.get("month") || "");
    let err = "";
    try {
        const row = await ensureRow({ id: num(form.get("id")), month, source_id: num(form.get("source_id")) }, actor);
        const patch: Record<string, unknown> = (invoicePatch as any)(pick(form, ["status", "invoice_no", "invoice_date", "amount", "currency", "note"]));
        if (Object.keys(patch).length)
            await saveRow(row, patch, actor, "invoice_update");
    }
    catch (e) {
        err = (e as Error).message;
    }
    done(month, err);
}
export async function addInvoice(form: FormData) {
    const actor = await who();
    const month = String(form.get("month") || "");
    let err = "";
    try {
        const patch = (invoicePatch as any)({ ...pick(form, ["month", "name", "amount", "currency", "note"]) }, { creating: true });
        const [saved] = await db.insert("invoices", { ...patch, status: "missing", files: [], bank: [], created_by: actor, updated_at: new Date().toISOString() });
        await audit(actor, "invoice_add", "invoices", { id: saved?.id, month, name: patch.name });
    }
    catch (e) {
        err = (e as Error).message;
    }
    done(month, err);
}
export async function markSent(form: FormData) {
    const actor = await who();
    const month = String(form.get("month") || "");
    const undo = num(form.get("undo_id"));
    const now = new Date().toISOString();
    if (undo) {
        await db.update("invoices", { id: undo }, { sent_at: null, updated_at: now });
        await audit(actor, "invoice_unsent", "invoices", { id: undo, month });
    }
    else {
        const rows = (await safeSelect("invoices")).filter((r: any) => r.month === month && r.status === "received" && !r.sent_at);
        for (const r of rows)
            await db.update("invoices", { id: r.id }, { sent_at: now, updated_at: now });
        await audit(actor, "invoices_sent", "invoices", { month, count: rows.length });
    }
    done(month);
}
const SOURCE_FIELDS = ["name", "what", "inbox", "paid_with", "recurrence", "start_month", "end_month", "bank_match", "amount", "currency", "folder", "how", "owner", "note"];
export async function saveSource(form: FormData) {
    const actor = await who();
    const month = String(form.get("month") || "");
    const id = num(form.get("id"));
    let err = "";
    try {
        const input: Record<string, unknown> = pick(form, SOURCE_FIELDS);
        if (form.has("flags")) {
            input.needs_invoice = form.has("needs_invoice");
            input.active = form.has("active");
        }
        const now = new Date().toISOString();
        if (!id) {
            const row = { ...(sourcePatch as any)(input, { creating: true }), created_by: actor, updated_at: now };
            const [saved] = await db.insert("invoice_sources", row);
            await audit(actor, "invoice_source_add", "invoice_sources", { id: saved?.id, name: row.name });
        }
        else {
            const patch = (sourcePatch as any)(input);
            await db.update("invoice_sources", { id }, { ...patch, updated_at: now });
            await audit(actor, "invoice_source_update", "invoice_sources", { id, fields: Object.keys(patch) });
        }
    }
    catch (e) {
        err = (e as Error).message;
    }
    done(month, err);
}
