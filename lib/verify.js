// Shared secret for email verification. Derived on the edge from the mail key
// (or VERIFY_SECRET if set) and handed to the database by the owner's admin
// session ("pairing"); it never reaches a browser. The database accepts a
// "verified" mark only with an HMAC made with it.
const enc = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');

async function hmacRaw(keyBytes, msg) {
    const k = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(msg)));
}
// 32-byte key as hex, or null when the site has no secret to derive it from.
export async function verifyKey(env) {
    const base = env.VERIFY_SECRET || env.RESEND_API_KEY;
    if (!base) return null;
    return hex(await hmacRaw(enc.encode(base), 'webdesks-verify-v1'));
}
export async function keyFingerprint(keyHex) {
    const bytes = new Uint8Array(keyHex.match(/../g).map(h => parseInt(h, 16)));
    return hex(await crypto.subtle.digest('SHA-256', bytes)).slice(0, 12);
}
export async function sign(keyHex, msg) {
    const bytes = new Uint8Array(keyHex.match(/../g).map(h => parseInt(h, 16)));
    return hex(await hmacRaw(bytes, msg));
}
// Constant-time string compare.
export function same(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
    let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return d === 0;
}
