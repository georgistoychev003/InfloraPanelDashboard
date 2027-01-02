import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
const PK = {
    competitors: 'id', angles: 'id', swipes: 'id', batches: 'id', experiments: 'id',
    metrics_daily: ['ad_id', 'date'], ad_account_daily: ['account_id', 'date'], ad_account_hourly: ['account_id', 'date', 'hour'], gate_proposals: 'id', orders: 'id', inventory_snapshots: 'id',
    production_batches: 'id', cash_ledger: 'id', unit_costs: 'id', comments: 'id', audit_log: 'id', box_ledger: 'id', order_checks: 'id', knowledge: 'id', ads: 'id', tests: 'id', ad_drafts: 'id', tasks: 'id', cod_payouts: 'awb', invoice_sources: 'id', invoices: 'id',
};
const SERIAL = new Set(['swipes', 'gate_proposals', 'inventory_snapshots', 'cash_ledger', 'unit_costs', 'audit_log', 'box_ledger', 'knowledge', 'tasks', 'invoice_sources', 'invoices']);
export function createDb({ root = process.cwd(), env = process.env } = {}) {
    const url = env.SUPABASE_URL, key = env.SUPABASE_SERVICE_ROLE_KEY;
    const driver = env.DB_DRIVER || (url && key ? 'supabase' : 'local');
    return driver === 'supabase' ? supabaseDriver(url, key) : localDriver(env.INFLORA_DATA_DIR || join(root, '.data', 'db'));
}
function supabaseDriver(url, key) {
    const base = `${url.replace(/\/$/, '')}/rest/v1`;
    const headers = (extra = {}) => ({ apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...extra });
    const enc = (v) => encodeURIComponent(v === null ? 'null' : String(v));
    const qs = ({ eq = {}, in: inF = {}, order, limit } = {}) => {
        const p = ['select=*'];
        for (const [k, v] of Object.entries(eq))
            p.push(v === null ? `${k}=is.null` : `${k}=eq.${enc(v)}`);
        for (const [k, vs] of Object.entries(inF))
            p.push(`${k}=in.(${vs.map((x) => `"${String(x).replace(/"/g, '\\"')}"`).join(',')})`);
        if (order)
            p.push(`order=${order}`);
        if (limit)
            p.push(`limit=${limit}`);
        return p.join('&');
    };
    async function req(method, path, body, extra) {
        const res = await fetch(`${base}/${path}`, { method, headers: headers(extra), body: body ? JSON.stringify(body) : undefined });
        const text = await res.text();
        if (!res.ok)
            throw new Error(`supabase ${method} ${path.split('?')[0]} -> ${res.status}: ${text.slice(0, 400)}`);
        return text ? JSON.parse(text) : [];
    }
    return {
        driver: 'supabase',
        select: (t, o) => req('GET', `${t}?${qs(o)}`),
        insert: (t, rows) => req('POST', t, [].concat(rows), { Prefer: 'return=representation' }),
        upsert: (t, rows, onConflict) => {
            const list = [].concat(rows);
            if (!list.length)
                return Promise.resolve([]);
            return req('POST', `${t}?on_conflict=${onConflict}`, list, { Prefer: 'resolution=merge-duplicates,return=representation' });
        },
        update: (t, eq, patch) => req('PATCH', `${t}?${qs({ eq }).replace('select=*&', '')}`, patch, { Prefer: 'return=representation' }),
    };
}
function localDriver(dir) {
    mkdirSync(dir, { recursive: true });
    const file = (t) => join(dir, `${t}.json`);
    const load = (t) => (existsSync(file(t)) ? JSON.parse(readFileSync(file(t), 'utf8')) : []);
    const save = (t, rows) => {
        const tmp = `${file(t)}.${process.pid}.tmp`;
        try {
            writeFileSync(tmp, JSON.stringify(rows, null, 1));
            renameSync(tmp, file(t));
        }
        catch (e) {
            rmSync(tmp, { force: true });
            throw e.code === 'ENOSPC' ? new Error(`the panel's disk is full, ${t} was not saved`) : e;
        }
    };
    const keyOf = (t, r, onConflict) => {
        const k = onConflict ? onConflict.split(',') : [].concat(PK[t] || 'id');
        return k.map((c) => r[c]).join('|');
    };
    const match = (r, { eq = {}, in: inF = {} } = {}) => Object.entries(eq).every(([k, v]) => (v === null ? r[k] == null : String(r[k]) === String(v))) &&
        Object.entries(inF).every(([k, vs]) => vs.map(String).includes(String(r[k])));
    const now = () => new Date().toISOString();
    const withDefaults = (t, rows, r) => {
        const out = { ...r };
        if (SERIAL.has(t) && out.id == null)
            out.id = rows.reduce((m, x) => Math.max(m, Number(x.id) || 0), 0) + 1;
        out.created_at ??= now();
        if (t === 'swipes' && out.first_seen && out.last_seen) {
            out.days_active = Math.round((new Date(out.last_seen) - new Date(out.first_seen)) / 864e5);
        }
        return out;
    };
    return {
        driver: 'local',
        async select(t, o = {}) {
            let rows = load(t).filter((r) => match(r, o));
            if (o.order) {
                const [col, dir = 'asc'] = o.order.split('.');
                rows.sort((a, b) => ((a[col] ?? -Infinity) > (b[col] ?? -Infinity) ? 1 : -1) * (dir.startsWith('desc') ? -1 : 1));
            }
            return o.limit ? rows.slice(0, o.limit) : rows;
        },
        async insert(t, list) {
            const rows = load(t);
            const added = [].concat(list).map((r) => { const x = withDefaults(t, rows, r); rows.push(x); return x; });
            save(t, rows);
            return added;
        },
        async upsert(t, list, onConflict) {
            const rows = load(t);
            const idx = new Map(rows.map((r, i) => [keyOf(t, r, onConflict), i]));
            const out = [];
            for (const r of [].concat(list)) {
                const k = keyOf(t, r, onConflict);
                if (idx.has(k)) {
                    const i = idx.get(k);
                    rows[i] = withDefaults(t, rows, { ...rows[i], ...r, id: rows[i].id, updated_at: now() });
                    out.push(rows[i]);
                }
                else {
                    const x = withDefaults(t, rows, r);
                    rows.push(x);
                    idx.set(k, rows.length - 1);
                    out.push(x);
                }
            }
            save(t, rows);
            return out;
        },
        async update(t, eq, patch) {
            const rows = load(t);
            const out = [];
            rows.forEach((r, i) => { if (match(r, { eq })) {
                rows[i] = { ...r, ...patch, updated_at: now() };
                out.push(rows[i]);
            } });
            save(t, rows);
            return out;
        },
    };
}
