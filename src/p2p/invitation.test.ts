import { describe, it, expect } from 'vitest';
import { generateIdentity, generateEphemeral } from '../crypto/identity';
import { deriveSessionKey, encrypt, decrypt } from '../crypto/session';
import { buildInvitation, encodeInvitation, decodeInvitation, verifyInvitation } from './invitation';

const dummySdp = { type: 'offer' as RTCSdpType, sdp: 'v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\n' };

describe('invitation', () => {
  it('round-trips through encode/decode/verify', () => {
    const id = generateIdentity();
    const eph = generateEphemeral();
    const inv = buildInvitation(id, eph.publicKey, dummySdp, 'Alice');
    const decoded = decodeInvitation(encodeInvitation(inv));
    const verified = verifyInvitation(decoded);
    expect(verified.name).toBe('Alice');
    expect(Array.from(verified.identityPub)).toEqual(Array.from(id.publicKey));
    expect(Array.from(verified.ephemeralPub)).toEqual(Array.from(eph.publicKey));
    expect(verified.sdp.sdp).toBe(dummySdp.sdp);
  });

  it('rejects a tampered signature', () => {
    const id = generateIdentity();
    const eph = generateEphemeral();
    const inv = buildInvitation(id, eph.publicKey, dummySdp, 'Alice');
    const tampered = { ...inv, name: 'Mallory' };
    expect(() => verifyInvitation(tampered)).toThrow(/signature/);
  });

  it('rejects an invalid shape', () => {
    expect(() => verifyInvitation({})).toThrow(/shape/);
  });

  it('rejects an older version', () => {
    const id = generateIdentity();
    const eph = generateEphemeral();
    const inv = buildInvitation(id, eph.publicKey, dummySdp, 'Alice');
    expect(() => verifyInvitation({ ...inv, v: 999 })).toThrow(/version/);
  });

  it('two peers derive matching session keys from a signed handshake', async () => {
    const alice = generateIdentity();
    const bob = generateIdentity();
    const aliceEph = generateEphemeral();
    const bobEph = generateEphemeral();

    const aliceInv = verifyInvitation(buildInvitation(alice, aliceEph.publicKey, dummySdp, 'Alice'));
    const bobInv = verifyInvitation(buildInvitation(bob, bobEph.publicKey, dummySdp, 'Bob'));

    const aliceKey = await deriveSessionKey(aliceEph.privateKey, bobInv.ephemeralPub);
    const bobKey = await deriveSessionKey(bobEph.privateKey, aliceInv.ephemeralPub);

    const envelope = await encrypt(aliceKey, 'hello from alice');
    expect(await decrypt(bobKey, envelope)).toBe('hello from alice');
  });
});
