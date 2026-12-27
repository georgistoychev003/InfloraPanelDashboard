export const STATUSES = ['todo', 'doing', 'done', 'dropped'];
export const STATUS_LABEL = { todo: 'To do', doing: 'Doing', done: 'Done', dropped: 'Removed' };
export const AREAS = ['Product', 'Ops', 'Ads', 'Tracking', 'Email', 'Other'];
const clean = (v, max) => String(v ?? '').trim().slice(0, max);
const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
export function taskPatch(input = {}, { creating = false } = {}) {
    const out = {};
    if (creating || 'title' in input) {
        const t = clean(input.title, 200);
        if (!t)
            throw new Error('a task needs a title');
        out.title = t;
    }
    if ('note' in input)
        out.note = clean(input.note, 2000) || null;
    if ('owner' in input)
        out.owner = clean(input.owner, 40) || null;
    if ('area' in input) {
        const a = clean(input.area, 20);
        if (a && !AREAS.includes(a))
            throw new Error(`area must be one of ${AREAS.join(', ')}`);
        out.area = a || null;
    }
    if ('due' in input) {
        const d = clean(input.due, 10);
        if (d && !isDay(d))
            throw new Error('due must be YYYY-MM-DD');
        out.due = d || null;
    }
    if (creating || 'status' in input) {
        const s = clean(input.status, 10) || 'todo';
        if (!STATUSES.includes(s))
            throw new Error(`status must be one of ${STATUSES.join(', ')}`);
        out.status = s;
    }
    return out;
}
export function withDoneAt(prev, patch, now = new Date().toISOString()) {
    if (!('status' in patch))
        return patch;
    if (patch.status === 'done')
        return { ...patch, done_at: prev?.status === 'done' ? prev.done_at : now };
    return { ...patch, done_at: null };
}
const RANK = { doing: 0, todo: 1, done: 2, dropped: 3 };
export function sortTasks(rows = []) {
    return [...rows].sort((a, b) => (RANK[a.status] ?? 1) - (RANK[b.status] ?? 1)
        || (a.status === 'done' ? String(b.done_at || '').localeCompare(String(a.done_at || '')) : 0)
        || String(a.due || '9999').localeCompare(String(b.due || '9999'))
        || Number(a.id) - Number(b.id));
}
export const isOpen = (t) => t.status === 'todo' || t.status === 'doing';
export const isOverdue = (t, today) => isOpen(t) && !!t.due && t.due < today;
