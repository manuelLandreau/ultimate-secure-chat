import { Blob as NodeBlob } from 'node:buffer';
import { describe, expect, it, vi } from 'vitest';
import { codeToInvitationJson, invitationToCode } from './encode';

vi.stubGlobal('Blob', NodeBlob);

const json = JSON.stringify({ v: 1, sdp: { type: 'offer', sdp: 'v=0\r\no=- 1 2 IN IP4 0.0.0.0\r\n' } });

describe('invitation code', () => {
  it('survives line breaks and surrounding text added by a messenger', async () => {
    const code = await invitationToCode(json);
    const mangled = `here you go:\n${code.slice(0, 20)}\n${code.slice(20, 41)}\u00a0\r\n${code.slice(41)}\n`;
    expect(await codeToInvitationJson(mangled)).toBe(json);
  });

  it('ignores text after the end marker and zero-width characters', async () => {
    const code = await invitationToCode(json);
    const mangled = `${code.slice(0, 30)}\u200B${code.slice(30)}\nthanks!`;
    expect(await codeToInvitationJson(mangled)).toBe(json);
  });

  it('still accepts raw JSON', async () => {
    expect(await codeToInvitationJson(`  ${json}\n`)).toBe(json);
  });

  it('rejects a truncated code with a readable error', async () => {
    const code = await invitationToCode(json);
    await expect(codeToInvitationJson(code.slice(0, code.length - 12))).rejects.toThrow(/truncated/);
  });
});
