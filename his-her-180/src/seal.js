// Locks text and books away with AES-GCM. What is sealed can only be opened with the same key, and as the
// same thing: a note, for example, is tied to its person and page and can't be opened in anyone else's place.

const IV_BYTES = 12;

const cipher = (iv, about) => ({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(about) });

/** A key is 32 bytes, written in base64url. */
const imported = (key, use) =>
  crypto.subtle.importKey('raw', Uint8Array.fromBase64(key, { alphabet: 'base64url' }), 'AES-GCM', false, [use]);

/** Bytes in, text out. */
export async function seal(key, about, bytes) {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const body = await crypto.subtle.encrypt(cipher(iv, about), await imported(key, 'encrypt'), bytes);
  const all = new Uint8Array(IV_BYTES + body.byteLength);
  all.set(iv);
  all.set(new Uint8Array(body), IV_BYTES);
  return all.toBase64();
}

/** The bytes again, or null if this key doesn't open them, or they were sealed as something else. */
export async function unseal(key, about, sealed) {
  try {
    const all = Uint8Array.fromBase64(sealed);
    return new Uint8Array(await crypto.subtle.decrypt(
      cipher(all.subarray(0, IV_BYTES), about), await imported(key, 'decrypt'), all.subarray(IV_BYTES)));
  } catch {
    return null;
  }
}
