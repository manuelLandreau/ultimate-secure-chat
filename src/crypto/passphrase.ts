import { bytesToBase64, base64ToBytes } from './base64';

const PBKDF2_ITERATIONS = 600_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;

export interface SealedBlob {
  salt: string;
  iv: string;
  ciphertext: string;
}

export interface VaultKey {
  key: CryptoKey;
  salt: Uint8Array;
}

async function deriveKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function newVaultKey(passphrase: string): Promise<VaultKey> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  return { key: await deriveKey(passphrase, salt), salt };
}

export async function sealWithKey(vk: VaultKey, plaintext: string): Promise<SealedBlob> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, vk.key, new TextEncoder().encode(plaintext));
  return {
    salt: bytesToBase64(vk.salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
  };
}

export async function openWithPassphrase(
  blob: SealedBlob,
  passphrase: string,
): Promise<{ plaintext: string; vaultKey: VaultKey }> {
  const salt = base64ToBytes(blob.salt);
  const key = await deriveKey(passphrase, salt);
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: base64ToBytes(blob.iv) },
    key,
    base64ToBytes(blob.ciphertext),
  );
  return { plaintext: new TextDecoder().decode(plaintext), vaultKey: { key, salt } };
}
