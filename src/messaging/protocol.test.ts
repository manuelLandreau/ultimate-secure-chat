import { describe, expect, it } from 'vitest';
import { bytesToHex } from '@noble/hashes/utils.js';
import { generateSecretKey } from 'nostr-tools/pure';
import { decodeInviteCode, encodeInviteCode } from './code';
import { acceptInvite, createInvite, openIncoming, sealPayload } from './protocol';

function pair() {
  const { invite, code } = createInvite('Alice');
  const { contact: bobSide, hello } = acceptInvite(decodeInviteCode(code), 'Bob');
  const r = openIncoming(hello, [], [invite]);
  if (r.type !== 'contact') throw new Error(`pairing failed: ${JSON.stringify(r)}`);
  return { invite, code, hello, aliceSide: r.contact, bobSide };
}

describe('invite code', () => {
  it('survives messenger mangling: line breaks, NBSP, zero-width chars, text around', () => {
    const { code } = createInvite('Alice');
    const mangled = `voilà :\n${code.slice(0, 30)}\u00a0\n${code.slice(30, 60)}\u200B${code.slice(60)}\nmerci !`;
    expect(decodeInviteCode(mangled)).toEqual(decodeInviteCode(code));
    expect(decodeInviteCode(code).name).toBe('Alice');
  });

  it('is short enough for a webcam to read as a QR', () => {
    expect(createInvite('Alice with a long-ish name').code.length).toBeLessThan(140);
  });

  it('strips bidi overrides and caps the self-chosen name', () => {
    const { code } = createInvite('x');
    const c = decodeInviteCode(code);
    const spoof = encodeInviteCode({ ...c, name: '\u202EecilA' + 'y'.repeat(60) });
    const name = decodeInviteCode(spoof).name;
    expect(name.startsWith('ecilA')).toBe(true);
    expect(name.length).toBeLessThanOrEqual(40);
  });

  it('rejects a code dated in the future', () => {
    const { code } = createInvite('Alice');
    expect(() => decodeInviteCode(code, Math.floor(Date.now() / 1000) - 3600)).toThrow(/future/);
  });

  it('rejects truncated and expired codes', () => {
    const { code } = createInvite('Alice');
    expect(() => decodeInviteCode(code.slice(0, 40))).toThrow(/truncated/);
    expect(() => decodeInviteCode(code, Math.floor(Date.now() / 1000) + 25 * 3600)).toThrow(/expired/);
  });
});

describe('pairing and messages', () => {
  it('pairs both sides with the same safety number', () => {
    const { aliceSide, bobSide } = pair();
    expect(aliceSide.name).toBe('Bob');
    expect(aliceSide.theirPub).toBe(bobSide.myPub);
    expect(bobSide.theirPub).toBe(aliceSide.myPub);
    expect(aliceSide.safetyNumber).toBe(bobSide.safetyNumber);
  });

  it('delivers a message only to the right contact', () => {
    const { aliceSide, bobSide } = pair();
    const { event, rumorId } = sealPayload({ t: 'msg', text: 'salut' }, bobSide.myPriv, bobSide.theirPub);
    const r = openIncoming(event, [aliceSide], []);
    expect(r).toMatchObject({ type: 'message', contactId: aliceSide.id, message: { id: rumorId, text: 'salut' } });
  });

  it('rejects a message from someone who is not that contact', () => {
    const { aliceSide } = pair();
    const stranger = bytesToHex(generateSecretKey());
    const { event } = sealPayload({ t: 'msg', text: 'je suis Bob, promis' }, stranger, aliceSide.myPub);
    expect(openIncoming(event, [aliceSide], [])).toMatchObject({ type: 'ignored', reason: 'sender is not this contact' });
  });

  it('rejects a tampered wrap', () => {
    const { aliceSide, bobSide } = pair();
    const { event } = sealPayload({ t: 'msg', text: 'x' }, bobSide.myPriv, bobSide.theirPub);
    const tampered = { ...event, content: event.content.slice(0, -8) + 'AAAAAAAA' };
    expect(openIncoming(tampered, [aliceSide], [])).toMatchObject({ type: 'ignored' });
  });

  it('refuses a hello without the invite secret', () => {
    const { invite } = createInvite('Alice');
    const intruder = bytesToHex(generateSecretKey());
    const { event } = sealPayload({ t: 'hello', name: 'Eve', secret: '00'.repeat(32) }, intruder, invite.myPub);
    expect(openIncoming(event, [], [invite])).toMatchObject({ type: 'ignored', reason: 'wrong invite secret' });
  });

  it('flags a message that overtakes the hello so it can be replayed', () => {
    const { invite, code } = createInvite('Alice');
    const { contact: bobSide } = acceptInvite(decodeInviteCode(code), 'Bob');
    const { event } = sealPayload({ t: 'msg', text: 'first' }, bobSide.myPriv, bobSide.theirPub);
    expect(openIncoming(event, [], [invite]).type).toBe('early');
  });
});
