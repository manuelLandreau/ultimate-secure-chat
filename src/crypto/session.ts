import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToBase64, base64ToBytes } from './base64';
import { deriveSharedSecret } from './identity';

export async function deriveSessionKey(
  myEphemeralPriv: Uint8Array,
  theirEphemeralPub: Uint8Array,
): Promise<CryptoKey> {
  const shared = deriveSharedSecret(myEphemeralPriv, theirEphemeralPub);
  const rawKey = hkdf(sha256, shared, undefined, new TextEncoder().encode('usc-session-v1'), 32);
  return crypto.subtle.importKey('raw', rawKey, { name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]);
}

export interface Envelope {
  iv: string;
  ct: string;
}

export async function encrypt(key: CryptoKey, plaintext: string): Promise<Envelope> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(plaintext),
  );
  return { iv: bytesToBase64(iv), ct: bytesToBase64(new Uint8Array(ct)) };
}

export async function decrypt(key: CryptoKey, envelope: Envelope): Promise<string> {
  const iv = base64ToBytes(envelope.iv);
  const ct = base64ToBytes(envelope.ct);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
  return new TextDecoder().decode(pt);
}
