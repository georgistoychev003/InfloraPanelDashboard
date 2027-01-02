export const RECURRENCES = ['monthly', 'yearly', 'once', 'irregular'];
export const RECURRENCE_LABEL = { monthly: 'Every month', yearly: 'Once a year', once: 'One time', irregular: 'When we pay' };
export const STATUSES = ['missing', 'received', 'not_needed'];
export const STATUS_LABEL = { missing: 'Missing', received: 'In', not_needed: 'Not needed' };
export const FOLDERS = ['ads', 'subscriptions', 'shipping', 'production', 'accounting', 'fees', 'other'];
export const FOLDER_LABEL = { ads: 'Ads', subscriptions: 'Subscriptions', shipping: 'Shipping', production: 'Goods + packaging', accounting: 'Accounting', fees: 'State fees', other: 'Other' };
export const PAID_WITH = ['Company card', 'Company bank transfer', 'Personal card', 'Not paid yet'];
const clean = (v, max) => String(v ?? '').trim().slice(0, max);
const isMonth = (v) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(v || ''));
const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
const bool = (v) => v === true || v === 'true' || v === 'on' || v === '1' || v === 1;
const num = (v, what) => {
    if (v === '' || v == null)
        return null;
    const n = Number(String(v).replace(/\s/g, '').replace(',', '.'));
    if (!Number.isFinite(n))
        throw new Error(`${what} must be a number`);
    return Math.round(n * 100) / 100;
};
export function monthOf(day) { return String(day || '').slice(0, 7); }
export function addMonths(month, n) {
    const [y, m] = month.split('-').map(Number);
    const d = new Date(Date.UTC(y, m - 1 + n, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}
export function monthLabel(month) {
    const [y, m] = month.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}
export function defaultMonth(today) {
    const cur = monthOf(today);
    return Number(String(today).slice(8, 10)) <= 15 ? addMonths(cur, -1) : cur;
}
export function sourcePatch(input = {}, { creating = false } = {}) {
    const out = {};
    if (creating || 'name' in input) {
        const n = clean(input.name, 80);
        if (!n)
            throw new Error('a supplier needs a name');
        out.name = n;
    }
    for (const [k, max] of [['what', 200], ['inbox', 80], ['paid_with', 60], ['how', 500], ['note', 1000], ['owner', 40], ['bank_match', 200]]) {
        if (k in input)
            out[k] = clean(input[k], max) || null;
    }
    if (creating || 'recurrence' in input) {
        const r = clean(input.recurrence, 12) || 'monthly';
        if (!RECURRENCES.includes(r))
            throw new Error(`recurrence must be one of ${RECURRENCES.join(', ')}`);
        out.recurrence = r;
    }
    for (const k of ['start_month', 'end_month']) {
        if (k in input) {
            const v = clean(input[k], 7);
            if (v && !isMonth(v))
                throw new Error(`${k} must be YYYY-MM`);
            out[k] = v || null;
        }
    }
    if ('folder' in input) {
        const f = clean(input.folder, 20);
        if (f && !FOLDERS.includes(f))
            throw new Error(`folder must be one of ${FOLDERS.join(', ')}`);
        out.folder = f || null;
    }
    if ('amount' in input)
        out.amount = num(input.amount, 'amount');
    if ('currency' in input)
        out.currency = clean(input.currency, 3).toUpperCase() || 'EUR';
    if (creating || 'needs_invoice' in input)
        out.needs_invoice = 'needs_invoice' in input ? bool(input.needs_invoice) : true;
    if (creating || 'active' in input)
        out.active = 'active' in input ? bool(input.active) : true;
    if (creating && !out.start_month && out.recurrence !== 'irregular')
        throw new Error('start_month (YYYY-MM) is needed: the first month the invoice is expected');
    return out;
}
export function invoicePatch(input = {}, { creating = false } = {}) {
    const out = {};
    if (creating || 'month' in input) {
        const m = clean(input.month, 7);
        if (!isMonth(m))
            throw new Error('month must be YYYY-MM');
        out.month = m;
    }
    if ('name' in input)
        out.name = clean(input.name, 80) || null;
    if (creating && !out.name && input.source_id == null)
        throw new Error('an invoice without a supplier needs a name');
    if ('source_id' in input)
        out.source_id = input.source_id == null || input.source_id === '' ? null : Number(input.source_id);
    if ('status' in input) {
        const s = clean(input.status, 12);
        if (!STATUSES.includes(s))
            throw new Error(`status must be one of ${STATUSES.join(', ')}`);
        out.status = s;
    }
    for (const [k, max] of [['invoice_no', 60], ['note', 1000]])
        if (k in input)
            out[k] = clean(input[k], max) || null;
    if ('invoice_date' in input) {
        const d = clean(input.invoice_date, 10);
        if (d && !isDay(d))
            throw new Error('invoice_date must be YYYY-MM-DD');
        out.invoice_date = d || null;
    }
    if ('amount' in input)
        out.amount = num(input.amount, 'amount');
    if ('currency' in input)
        out.currency = clean(input.currency, 3).toUpperCase() || 'EUR';
    return out;
}
export function expectedIn(s, month) {
    if (!s || s.active === false || s.needs_invoice === false)
        return false;
    if (s.end_month && month > s.end_month)
        return false;
    const start = s.start_month;
    if (!start || month < start)
        return false;
    if (s.recurrence === 'monthly')
        return true;
    if (s.recurrence === 'yearly')
        return month.slice(5) === start.slice(5);
    if (s.recurrence === 'once')
        return month === start;
    return false;
}
const RANK = { missing: 0, received: 1, not_needed: 2 };
export function monthBoard(sources = [], invoices = [], month) {
    const byId = new Map(sources.map((s) => [Number(s.id), s]));
    const rows = invoices.filter((r) => r.month === month).map((r) => ({ ...r, source: r.source_id != null ? byId.get(Number(r.source_id)) || null : null }));
    const have = new Set(rows.filter((r) => r.source_id != null).map((r) => Number(r.source_id)));
    for (const s of sources) {
        if (!expectedIn(s, month) || have.has(Number(s.id)))
            continue;
        rows.push({ id: null, virtual: true, month, source_id: Number(s.id), name: s.name, status: 'missing', files: [], bank: [], source: s });
    }
    for (const r of rows) {
        r.status ||= (r.files || []).length ? 'received' : 'missing';
        r.label = r.name || r.source?.name || 'Invoice';
    }
    rows.sort((a, b) => (RANK[a.status] ?? 0) - (RANK[b.status] ?? 0) || a.label.localeCompare(b.label));
    const count = (st) => rows.filter((r) => r.status === st).length;
    const received = rows.filter((r) => r.status === 'received');
    return {
        month, rows,
        summary: {
            expected: rows.length - count('not_needed'), received: received.length, missing: count('missing'), not_needed: count('not_needed'),
            sent: received.filter((r) => r.sent_at).length, unsent: received.filter((r) => !r.sent_at).length,
            paid_no_invoice: rows.filter((r) => r.status === 'missing' && (r.bank || []).length).length,
        },
    };
}
function splitCsvLine(line, sep) {
    const out = [];
    let cur = '';
    let q = false;
    for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (q) {
            if (c === '"' && line[i + 1] === '"') {
                cur += '"';
                i++;
            }
            else if (c === '"')
                q = false;
            else
                cur += c;
        }
        else if (c === '"')
            q = true;
        else if (c === sep) {
            out.push(cur);
            cur = '';
        }
        else
            cur += c;
    }
    out.push(cur);
    return out.map((x) => x.trim());
}
const toDay = (v) => {
    const s = String(v || '').trim();
    let m = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})/);
    if (m)
        return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
};
const toAmount = (v) => {
    const s = String(v ?? '').replace(/\s/g, '');
    if (!s)
        return null;
    const n = Number(/,\d{1,2}$/.test(s) ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, ''));
    return Number.isFinite(n) ? n : null;
};
export function parseBankCsv(text) {
    const lines = String(text || '').replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
    if (lines.length < 2)
        throw new Error('the CSV has no rows');
    const sep = (lines[0].match(/;/g) || []).length > (lines[0].match(/,/g) || []).length ? ';' : ',';
    const head = splitCsvLine(lines[0], sep).map((h) => h.toLowerCase());
    const col = (...names) => head.findIndex((h) => names.some((n) => h.includes(n)));
    const iDate = col('дата', 'date', 'booking'), iValue = col('вальор', 'value date', 'valuta');
    const iText = col('описание', 'основание', 'description', 'details', 'narrative', 'reference');
    const iAmount = col('сума във валута на сметката', 'сума', 'amount');
    const iType = col('тип', 'debit/credit', 'type'), iKind = col('вид транзакция', 'transaction type'), iRef = col('номер', 'ref', 'id');
    if (iDate < 0 || iAmount < 0 || iText < 0)
        throw new Error(`could not find the date, amount and description columns in: ${head.join(' | ')}`);
    const out = [];
    for (const raw of lines.slice(1)) {
        const f = splitCsvLine(raw, sep);
        const booked = toDay(f[iDate]), value = iValue >= 0 ? toDay(f[iValue]) : null;
        let amount = toAmount(f[iAmount]);
        if (!booked || amount == null)
            continue;
        const type = iType >= 0 ? String(f[iType] || '').toUpperCase() : '';
        if (/^(ДТ|DT|D|DR|DEBIT)$/.test(type))
            amount = -Math.abs(amount);
        else if (/^(КТ|KT|C|CR|CREDIT)$/.test(type))
            amount = Math.abs(amount);
        const date = value && value < booked ? value : booked;
        out.push({ date, amount, text: f[iText] || '', kind: iKind >= 0 ? f[iKind] || null : null, ref: iRef >= 0 ? f[iRef] || null : null });
    }
    return out;
}
const terms = (s) => String(s?.bank_match || '').split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
export function sourceFor(line, sources = []) {
    const t = String(line.text || '').toLowerCase();
    let best = null, len = 0;
    for (const s of sources) {
        if (s.active === false)
            continue;
        for (const w of terms(s))
            if (t.includes(w) && w.length > len) {
                best = s;
                len = w.length;
            }
    }
    return best;
}
export const bankKey = (l) => l.ref || `${l.date}|${l.amount}|${String(l.text || '').slice(0, 60)}`;
export function matchBank(lines = [], sources = []) {
    const out = { matched: [], no_invoice: [], unmatched: [], incoming: 0 };
    for (const l of lines) {
        if (!(l.amount < 0)) {
            out.incoming++;
            continue;
        }
        const s = sourceFor(l, sources);
        if (!s)
            out.unmatched.push(l);
        else if (s.needs_invoice === false)
            out.no_invoice.push({ ...l, source_id: Number(s.id), source: s.name });
        else
            out.matched.push({ ...l, source_id: Number(s.id), source: s.name });
    }
    return out;
}
