import "server-only";
import path from "node:path";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { db, DATA_DIR, safeSelect } from "./data";
import { audit } from "./drafts";
import { monthBoard, invoicePatch, bankKey } from "../../lib/shared/invoices.mjs";
export const INVOICE_DIR = () => path.join(DATA_DIR, "invoices");
const MAX_FILE = 25 * 1024 * 1024;
const TYPES: Record<string, string> = {
    "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic",
    "text/html": "html", "application/xml": "xml", "text/xml": "xml", "text/csv": "csv",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
};
const EXT_TYPE: Record<string, string> = { pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic", html: "text/html", htm: "text/html", xml: "application/xml", csv: "text/csv", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" };
export const invoiceMime = (file: string) => EXT_TYPE[file.split(".").pop()!.toLowerCase()] || "application/octet-stream";
export const invoiceFilePath = (id: number, file: string) => path.join(INVOICE_DIR(), String(id), file);
export const fileUrl = (id: number, file: string) => `/api/invoice-file/${id}/${file}`;
export async function loadMonth(month: string) {
    const [sources, invoices] = await Promise.all([safeSelect("invoice_sources"), safeSelect("invoices")]);
    return (monthBoard as any)(sources, invoices, month);
}
export async function getRow(id: number) {
    const [r] = await db.select("invoices", { eq: { id } });
    return r || null;
}
export async function ensureRow(ref: {
    id?: number | null;
    month?: string;
    source_id?: number | null;
}, who: string) {
    if (ref.id) {
        const r = await getRow(Number(ref.id));
        if (!r)
            throw new Error(`no invoice ${ref.id}`);
        return r;
    }
    const month = String(ref.month || ""), sid = ref.source_id == null ? null : Number(ref.source_id);
    if (sid == null)
        throw new Error("give the invoice id, or the month and the supplier");
    const rows = await safeSelect("invoices");
    const have = rows.find((r: any) => r.month === month && Number(r.source_id) === sid);
    if (have)
        return have;
    const [src] = await db.select("invoice_sources", { eq: { id: sid } });
    if (!src)
        throw new Error(`no supplier ${sid}`);
    const row = { ...(invoicePatch as any)({ month, source_id: sid }, { creating: true }), name: src.name, status: "missing", files: [], bank: [], currency: src.currency || "EUR", created_by: who, updated_at: new Date().toISOString() };
    const [saved] = await db.insert("invoices", row);
    await audit(who, "invoice_add", "invoices", { id: saved?.id, month, source_id: sid });
    return saved;
}
export async function saveRow(prev: any, patch: Record<string, unknown>, who: string, action: string) {
    const next: Record<string, unknown> = { ...patch, updated_at: new Date().toISOString() };
    if ("files" in patch && !("status" in patch)) {
        const had = (prev.files || []).length, now = (patch.files as any[]).length;
        if (now && prev.status === "missing")
            next.status = "received";
        if (!now && had && prev.status === "received")
            next.status = "missing";
    }
    if (next.status && next.status !== "received")
        next.sent_at = null;
    const [saved] = await db.update("invoices", { id: prev.id }, next);
    await audit(who, action, "invoices", { id: prev.id, month: prev.month, fields: Object.keys(patch), status: saved?.status });
    return saved;
}
export function saveFile(id: number, buf: Buffer, mime: string, original?: string) {
    const type = mime.split(";")[0].trim().toLowerCase();
    const byName = EXT_TYPE[String(original || "").split(".").pop()!.toLowerCase()];
    const ext = TYPES[type] || (byName ? TYPES[byName] : undefined);
    if (!ext)
        throw new Error(`unsupported file type ${mime || "?"}: PDF, JPG, PNG, WEBP, HEIC, HTML, XML, CSV or XLSX`);
    if (!buf.length)
        throw new Error("empty file");
    if (buf.length > MAX_FILE)
        throw new Error(`file too large (${(buf.length / 1048576).toFixed(1)} MB, max 25 MB)`);
    const sha256 = createHash("sha256").update(buf).digest("hex");
    const dir = path.join(INVOICE_DIR(), String(id));
    mkdirSync(dir, { recursive: true });
    const file = `${sha256}.${ext}`;
    const dest = path.join(dir, file);
    if (!existsSync(dest) || statSync(dest).size !== buf.length) {
        const tmp = `${dest}.${process.pid}.tmp`;
        try {
            writeFileSync(tmp, buf);
            renameSync(tmp, dest);
        }
        catch (e) {
            rmSync(tmp, { force: true });
            throw (e as any).code === "ENOSPC" ? new Error("the panel's disk is full, the file was not saved") : e;
        }
    }
    return { file, name: original ? String(original).slice(0, 120) : file, bytes: buf.length, mime: EXT_TYPE[ext] || type, sha256, added_at: new Date().toISOString() };
}
export function dropFile(id: number, file: string, files: any[]) {
    if (!/^[a-f0-9]{64}\.[a-z0-9]{2,5}$/.test(file))
        return;
    if (files.some((f) => f.file === file))
        return;
    rmSync(invoiceFilePath(id, file), { force: true });
}
export const addBankLines = (have: any[] = [], lines: any[] = []) => {
    const keys = new Set(have.map((l) => (bankKey as any)(l)));
    const out = [...have];
    for (const l of lines) {
        const k = (bankKey as any)(l);
        if (keys.has(k))
            continue;
        keys.add(k);
        out.push({ date: l.date, amount: l.amount, text: String(l.text || "").slice(0, 200), ref: l.ref || null });
    }
    return out.sort((a, b) => String(a.date).localeCompare(String(b.date)));
};
