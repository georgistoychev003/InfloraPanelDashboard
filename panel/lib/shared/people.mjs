const env = typeof process !== 'undefined' ? process.env : {};
const pairs = (raw) => String(raw || '').split(',').map((p) => [p.slice(0, p.indexOf(':')).trim(), p.slice(p.indexOf(':') + 1).trim()]).filter(([k]) => k);
export const PEOPLE = [...new Set(pairs(env.MCP_TOKENS).map(([k]) => k))];
const NAMES = Object.fromEntries(pairs(env.PEOPLE_NAMES));
export const NOT_RECORDED = '(not recorded)';
export const SHARED = 'both';
export function makersFromDrafts(drafts = []) {
    const m = new Map();
    for (const d of drafts) {
        if (/chrevna-flora/i.test(String(d.link_url || '')))
            continue;
        const who = d.made_by || d.created_by;
        if (!who)
            continue;
        for (const cid of d.staged?.creative_ids || [])
            m.set(String(cid), who);
    }
    return m;
}
export const makerOf = (makers, creativeId) => (creativeId && makers.get(String(creativeId))) || SHARED;
export function personName(key) {
    if (!key)
        return '';
    if (NAMES[key])
        return NAMES[key];
    if (key === SHARED)
        return 'Both';
    return key === 'cofounder' ? 'Co-founder' : key.charAt(0).toUpperCase() + key.slice(1);
}
export function personKey(v) {
    const s = String(v || '').trim().toLowerCase();
    if (!s)
        return null;
    for (const k of PEOPLE)
        if (k.toLowerCase() === s || personName(k).toLowerCase() === s)
            return k;
    return null;
}
export const peopleList = () => PEOPLE.map((k) => ({ key: k, name: personName(k) }));
