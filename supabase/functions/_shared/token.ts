// Jeton d'action signé (HMAC-SHA256) embarqué dans chaque notification.
// Le Service Worker n'a pas de session : ce jeton prouve que l'appel vient d'une
// notification légitime, pour CETTE tâche et CET appareil, et expire au bout de 24 h.
const enc = new TextEncoder();
const TTL_MS = 24 * 60 * 60 * 1000;

export interface ActionClaims {
  taskId: string;
  deviceId: string;
  householdCode: string;
  exp: number;
}

function b64url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(s: string): Uint8Array {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

let keyPromise: Promise<CryptoKey> | null = null;
function key(): Promise<CryptoKey> {
  const secret = Deno.env.get('ACTION_TOKEN_SECRET');
  if (!secret) throw new Error('ACTION_TOKEN_SECRET manquant');
  keyPromise ??= crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify',
  ]);
  return keyPromise;
}

export async function signActionToken(c: Omit<ActionClaims, 'exp'>): Promise<string> {
  const payload = b64url(enc.encode(JSON.stringify({ ...c, exp: Date.now() + TTL_MS })));
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await key(), enc.encode(payload)));
  return `${payload}.${b64url(sig)}`;
}

export async function verifyActionToken(token: unknown): Promise<ActionClaims | null> {
  if (typeof token !== 'string') return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  try {
    const ok = await crypto.subtle.verify('HMAC', await key(), fromB64url(sig), enc.encode(payload));
    if (!ok) return null;
    const claims = JSON.parse(new TextDecoder().decode(fromB64url(payload))) as ActionClaims;
    return claims.exp > Date.now() ? claims : null;
  } catch {
    return null;
  }
}
