export const SESSION_COOKIE = "inflora_session";
const SESSION_TTL_SECONDS = 60 * 60 * 12;
export type Role = "ops" | "exec";
export interface SessionClaims {
    exp: number;
    role: Role;
}
function asRole(v: unknown): Role {
    return v === "exec" ? "exec" : "ops";
}
function b64urlEncode(bytes: Uint8Array): string {
    let bin = "";
    for (const b of bytes)
        bin += String.fromCharCode(b);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function b64urlToBytes(s: string): Uint8Array {
    const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + pad);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++)
        out[i] = bin.charCodeAt(i);
    return out;
}
async function hmac(secret: string, data: string): Promise<Uint8Array> {
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
    return new Uint8Array(sig);
}
function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
    if (a.length !== b.length)
        return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++)
        diff |= a[i] ^ b[i];
    return diff === 0;
}
export async function createSessionToken(secret: string, role: Role = "ops"): Promise<string> {
    const payload = { exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS, role };
    const payloadB64 = b64urlEncode(new TextEncoder().encode(JSON.stringify(payload)));
    const sig = await hmac(secret, payloadB64);
    return `${payloadB64}.${b64urlEncode(sig)}`;
}
export async function verifySessionToken(token: string | undefined, secret: string | undefined): Promise<SessionClaims | null> {
    if (!token || !secret)
        return null;
    const [payloadB64, sigB64] = token.split(".");
    if (!payloadB64 || !sigB64)
        return null;
    try {
        const expected = await hmac(secret, payloadB64);
        if (!timingSafeEqual(expected, b64urlToBytes(sigB64)))
            return null;
        const payload = JSON.parse(new TextDecoder().decode(b64urlToBytes(payloadB64)));
        if (typeof payload.exp !== "number" || payload.exp <= Math.floor(Date.now() / 1000))
            return null;
        return { exp: payload.exp, role: asRole(payload.role) };
    }
    catch {
        return null;
    }
}
export function hasRole(claims: SessionClaims | null, need: Role): boolean {
    if (!claims)
        return false;
    if (claims.role === "exec")
        return true;
    return claims.role === need;
}
export async function digestEqual(a: string, b: string, secret: string): Promise<boolean> {
    const [da, db] = await Promise.all([hmac(secret, a), hmac(secret, b)]);
    return timingSafeEqual(da, db);
}
export const SESSION_MAX_AGE = SESSION_TTL_SECONDS;
