import QRCode from 'qrcode';
import { compressToString, decompressFromString } from './compress';

const PREFIX = 'USC1:';
const END = '.';

export async function invitationToCode(invitationJson: string): Promise<string> {
  return PREFIX + (await compressToString(invitationJson)) + END;
}

export function codeToQrDataUrl(code: string): Promise<string> {
  return QRCode.toDataURL(code, {
    errorCorrectionLevel: 'L',
    margin: 2,
    width: 512,
  });
}

// Lenient on purpose: messengers insert line breaks into long tokens and users
// paste surrounding text along with the code.
export async function codeToInvitationJson(input: string): Promise<string> {
  const trimmed = input.trim();
  if (trimmed.startsWith('{')) return trimmed;
  const at = trimmed.indexOf(PREFIX);
  if (at < 0) throw new Error('Not an Ultimate Secure Chat code (it should start with USC1:)');
  const squashed = trimmed.slice(at + PREFIX.length).replace(/[\s​-‍﻿]+/g, '');
  const body = squashed.match(/^[A-Za-z0-9+/]+=*/)?.[0] ?? '';
  try {
    return await decompressFromString(body);
  } catch {
    throw new Error('This code is truncated or altered. Ask them to copy it again.');
  }
}
