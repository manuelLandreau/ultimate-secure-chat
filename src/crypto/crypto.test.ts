import { describe, it, expect } from 'vitest';
import {
  generateIdentity,
  generateEphemeral,
  sign,
  verify,
  safetyNumber,
  identityToJson,
  identityFromJson,
  fingerprintOf,
} from './identity';
import { deriveSessionKey, encrypt, decrypt } from './session';
import { seal, open } from './passphrase';

describe('identity', () => {
  it('signs and verifies', () => {
    const id = generateIdentity();
    const data = new TextEncoder().encode('hello');
    const sig = sign(id, data);
    expect(verify(id.publicKey, data, sig)).toBe(true);
    expect(verify(id.publicKey, new TextEncoder().encode('tampered'), sig)).toBe(false);
  });

  it('round-trips through JSON', () => {
    const id = generateIdentity();
    const restored = identityFromJson(identityToJson(id));
    expect(restored.fingerprint).toBe(id.fingerprint);
    const data = new TextEncoder().encode('x');
    expect(verify(restored.publicKey, data, sign(restored, data))).toBe(true);
  });

  it('safety number is symmetric and 60 digits', () => {
    const a = generateIdentity();
    const b = generateIdentity();
    const sAB = safetyNumber(a.publicKey, b.publicKey);
    const sBA = safetyNumber(b.publicKey, a.publicKey);
    expect(sAB).toBe(sBA);
    expect(sAB.replace(/\s/g, '')).toHaveLength(30);
  });

  it('safety number differs for different pairs', () => {
    const a = generateIdentity();
    const b = generateIdentity();
    const c = generateIdentity();
    expect(safetyNumber(a.publicKey, b.publicKey)).not.toBe(safetyNumber(a.publicKey, c.publicKey));
  });

  it('fingerprint is deterministic', () => {
    const id = generateIdentity();
    expect(fingerprintOf(id.publicKey)).toBe(id.fingerprint);
  });
});

describe('session', () => {
  it('derives matching keys on both sides and round-trips a message', async () => {
    const alice = generateEphemeral();
    const bob = generateEphemeral();
    const aliceKey = await deriveSessionKey(alice.privateKey, bob.publicKey);
    const bobKey = await deriveSessionKey(bob.privateKey, alice.publicKey);
    const envelope = await encrypt(aliceKey, 'hello bob');
    expect(await decrypt(bobKey, envelope)).toBe('hello bob');
  });

  it('cannot decrypt with wrong key', async () => {
    const alice = generateEphemeral();
    const bob = generateEphemeral();
    const eve = generateEphemeral();
    const aliceKey = await deriveSessionKey(alice.privateKey, bob.publicKey);
    const eveKey = await deriveSessionKey(eve.privateKey, bob.publicKey);
    const envelope = await encrypt(aliceKey, 'secret');
    await expect(decrypt(eveKey, envelope)).rejects.toBeDefined();
  });
});

describe('passphrase', () => {
  it('seal then open with the same passphrase returns the plaintext', async () => {
    const sealed = await seal('my private data', 'correct horse battery staple');
    expect(await open(sealed, 'correct horse battery staple')).toBe('my private data');
  });

  it('wrong passphrase fails', async () => {
    const sealed = await seal('my private data', 'correct');
    await expect(open(sealed, 'wrong')).rejects.toBeDefined();
  });
});
