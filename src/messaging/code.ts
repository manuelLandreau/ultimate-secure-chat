import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';

const PREFIX = 'USC2:';
export const INVITE_TTL_SECONDS = 24 * 3600;

export interface InviteCode {
  inviterPub: string;
  secret: string;
  createdAt: number;
  name: string;
}

export function encodeInviteCode(c: InviteCode): string {
  const name = new TextEncoder().encode(c.name.slice(0, 40));
  const bytes = new Uint8Array(68 + name.length);
  bytes.set(hexToBytes(c.inviterPub), 0);
  bytes.set(hexToBytes(c.secret), 32);
  new DataView(bytes.buffer).setUint32(64, c.createdAt);
  bytes.set(name, 68);
  return `${PREFIX}${toBase64Url(bytes)}.`;
}

// Lenient on purpose: messengers insert line breaks or invisible characters into
// long tokens, and people paste the surrounding sentence along with the code.
export function decodeInviteCode(input: string, nowSec = Math.floor(Date.now() / 1000)): InviteCode {
  const at = input.indexOf(PREFIX);
  if (at < 0) throw new Error('Not an Ultimate Secure Chat code (it starts with USC2:).');
  const body = input.slice(at + PREFIX.length).replace(/[\s\u200B-\u200D\uFEFF]+/g, '').match(/^[A-Za-z0-9_-]+/)?.[0] ?? '';
  let bytes: Uint8Array;
  try {
    bytes = fromBase64Url(body);
  } catch {
    bytes = new Uint8Array();
  }
  if (bytes.length < 68) throw new Error('This code is truncated. Ask them to copy it again.');
  const createdAt = new DataView(bytes.buffer, bytes.byteOffset).getUint32(64);
  if (createdAt > nowSec + 600) throw new Error('This code is dated in the future. Check the date and time of both phones.');
  if (nowSec - createdAt > INVITE_TTL_SECONDS) throw new Error('This code has expired (codes last 24 hours). Ask for a new one.');
  return {
    inviterPub: bytesToHex(bytes.slice(0, 32)),
    secret: bytesToHex(bytes.slice(32, 64)),
    createdAt,
    name: cleanName(new TextDecoder().decode(bytes.slice(68))),
  };
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(s: string): Uint8Array {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export function cleanName(raw: string): string {
  return raw.replace(/[\p{Cc}\p{Cf}]/gu, '').trim().slice(0, 40) || 'Anonymous';
}
