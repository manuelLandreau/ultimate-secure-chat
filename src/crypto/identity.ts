import { ed25519, x25519 } from '@noble/curves/ed25519.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToBase64, base64ToBytes } from './base64';

export interface Identity {
  privateKey: Uint8Array;
  publicKey: Uint8Array;
  fingerprint: string;
}

export function generateIdentity(): Identity {
  const privateKey = ed25519.utils.randomSecretKey();
  const publicKey = ed25519.getPublicKey(privateKey);
  return { privateKey, publicKey, fingerprint: fingerprintOf(publicKey) };
}

export function fingerprintOf(publicKey: Uint8Array): string {
  return bytesToBase64(sha256(publicKey)).slice(0, 22);
}

export function sign(identity: Identity, data: Uint8Array): Uint8Array {
  return ed25519.sign(data, identity.privateKey);
}

export function verify(publicKey: Uint8Array, data: Uint8Array, signature: Uint8Array): boolean {
  try {
    return ed25519.verify(signature, data, publicKey);
  } catch {
    return false;
  }
}

export function generateEphemeral(): { privateKey: Uint8Array; publicKey: Uint8Array } {
  const privateKey = x25519.utils.randomSecretKey();
  const publicKey = x25519.getPublicKey(privateKey);
  return { privateKey, publicKey };
}

export function deriveSharedSecret(myPriv: Uint8Array, theirPub: Uint8Array): Uint8Array {
  return x25519.getSharedSecret(myPriv, theirPub);
}

export function safetyNumber(pubA: Uint8Array, pubB: Uint8Array): string {
  const [first, second] = compareBytes(pubA, pubB) <= 0 ? [pubA, pubB] : [pubB, pubA];
  const concatenated = new Uint8Array(first.length + second.length);
  concatenated.set(first, 0);
  concatenated.set(second, first.length);
  // 5200 iterations: Signal's safety-number hardening — slows precomputation.
  let h = concatenated;
  for (let i = 0; i < 5200; i++) h = sha256(h);
  const groups: string[] = [];
  for (let g = 0; g < 6; g++) {
    const chunk = h.slice(g * 5, g * 5 + 5);
    let n = 0n;
    for (const b of chunk) n = (n << 8n) | BigInt(b);
    groups.push((n % 100000n).toString().padStart(5, '0'));
  }
  return groups.join(' ');
}

function compareBytes(a: Uint8Array, b: Uint8Array): number {
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return a.length - b.length;
}

export function identityToJson(id: Identity): string {
  return JSON.stringify({
    priv: bytesToBase64(id.privateKey),
    pub: bytesToBase64(id.publicKey),
  });
}

export function identityFromJson(json: string): Identity {
  const { priv, pub } = JSON.parse(json);
  const publicKey = base64ToBytes(pub);
  return {
    privateKey: base64ToBytes(priv),
    publicKey,
    fingerprint: fingerprintOf(publicKey),
  };
}
