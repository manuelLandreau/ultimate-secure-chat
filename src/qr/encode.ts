import QRCode from 'qrcode';
import { compressToString, decompressFromString } from './compress';

const PREFIX = 'USC1:';

export async function invitationToQrDataUrl(invitationJson: string): Promise<string> {
  const payload = PREFIX + (await compressToString(invitationJson));
  return QRCode.toDataURL(payload, {
    errorCorrectionLevel: 'L',
    margin: 2,
    width: 512,
  });
}

export async function qrScanToInvitationJson(scanned: string): Promise<string> {
  if (!scanned.startsWith(PREFIX)) throw new Error('Not an Ultimate Secure Chat invitation code');
  return decompressFromString(scanned.slice(PREFIX.length));
}
