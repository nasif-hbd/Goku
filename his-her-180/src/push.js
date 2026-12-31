// Sends a message to one phone or computer, through the service that its browser uses for that (Web Push). Only that
// device can read it: the service in between passes on something sealed (RFC 8291). Each is signed, so that nobody else
// can send any in this site's name (RFC 8292).

const HOUR = 3_600_000;
const P256 = { name: 'ECDH', namedCurve: 'P-256' };
const SIGNING = { name: 'ECDSA', namedCurve: 'P-256' };

const bytes = (text) => new TextEncoder().encode(text);
const base64url = (some) => new Uint8Array(some).toBase64({ alphabet: 'base64url', omitPadding: true });
const from64 = (text) => Uint8Array.fromBase64(text, { alphabet: 'base64url' });

function joined(...parts) {
  const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}

/** A new pair of keys to sign with: { secret, known }. Browsers get the second one, and only take what the first one signs. */
export async function newPair() {
  const { privateKey, publicKey } = await crypto.subtle.generateKey(SIGNING, true, ['sign', 'verify']);
  return { secret: await crypto.subtle.exportKey('jwk', privateKey), known: base64url(await crypto.subtle.exportKey('raw', publicKey)) };
}

/** Signs for any number of devices. One signature is enough for all of those that use the same service. */
export function signer({ secret, known }, site, now) {
  const signed = new Map();
  const key = crypto.subtle.importKey('jwk', secret, SIGNING, false, ['sign']);
  const sign = async (service) => {
    const text = [{ typ: 'JWT', alg: 'ES256' }, { aud: service, exp: Math.floor((now + 12 * HOUR) / 1000), sub: site }]
      .map((part) => base64url(bytes(JSON.stringify(part)))).join('.');
    return `vapid t=${text}.${base64url(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, await key, bytes(text)))}, k=${known}`;
  };
  return (endpoint) => {
    const service = new URL(endpoint).origin;
    if (!signed.has(service)) signed.set(service, sign(service));
    return signed.get(service);
  };
}

async function derived(secret, salt, info, length) {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

/** The text as only the device with these keys can read it. It fails if they aren't any. */
export async function sealFor({ p256dh, auth }, text) {
  const theirs = from64(p256dh);
  const [device, own] = await Promise.all([
    crypto.subtle.importKey('raw', theirs, P256, false, []), crypto.subtle.generateKey(P256, true, ['deriveBits']),
  ]);
  const ours = new Uint8Array(await crypto.subtle.exportKey('raw', own.publicKey));
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: device }, own.privateKey, 256));
  const secret = await derived(shared, from64(auth), joined(bytes('WebPush: info\0'), theirs, ours), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const [key, iv] = await Promise.all([
    derived(secret, salt, bytes('Content-Encoding: aes128gcm\0'), 16), derived(secret, salt, bytes('Content-Encoding: nonce\0'), 12),
  ]);
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv },
    await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']), joined(bytes(text), [2])); // 2: nothing follows
  return joined(salt, [0, 0, 16, 0], [ours.length], ours, new Uint8Array(sealed)); // 0 0 16 0: at most 4,096 bytes
}

/** Sends one. Returns the status of the service's answer, or 0 if there was none. */
export async function push(device, message, { sign, seconds, topic }) {
  const body = await sealFor(device, JSON.stringify(message));
  try {
    const { status } = await fetch(device.endpoint, {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
      headers: {
        Authorization: await sign(device.endpoint), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream',
        TTL: String(seconds), Topic: topic, Urgency: 'high', // a phone that sleeps shows it all the same
      },
      body,
    });
    return status;
  } catch (error) {
    console.error(error);
    return 0;
  }
}
