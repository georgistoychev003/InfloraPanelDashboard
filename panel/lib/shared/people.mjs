const env = typeof process !== 'undefined' ? process.env : {};
const pairs = (raw) => String(raw || '').split(',').map((p) => [p.slice(0, p.indexOf(':')).trim(), p.slice(p.indexOf(':') + 1).trim()]).filter(([k]) => k);
export const PEOPLE = [...new Set(pairs(env.MCP_TOKENS).map(([k]) => k))];
const NAMES = Object.fromEntries(pairs(env.PEOPLE_NAMES));
export const NOT_RECORDED = '(not recorded)';
export function personName(key) {
    if (!key)
        return '';
    if (NAMES[key])
        return NAMES[key];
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
