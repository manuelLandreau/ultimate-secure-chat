import { sha256 } from '@noble/hashes/sha2.js';
import { base64ToBytes, bytesToBase64 } from '../crypto/base64';
import { Identity, sign, verify } from '../crypto/identity';
import { GatheredSdp } from './rtc';

export const INVITATION_VERSION = 1;

export interface Invitation {
  v: number;
  name: string;
  idPub: string;
  ephPub: string;
  sdp: GatheredSdp;
  sig: string;
}

function canonicalBytes(v: number, name: string, idPub: Uint8Array, ephPub: Uint8Array, sdp: GatheredSdp): Uint8Array {
  const payload = JSON.stringify({
    v,
    name,
    idPub: bytesToBase64(idPub),
    ephPub: bytesToBase64(ephPub),
    sdp: { type: sdp.type, sdp: sdp.sdp },
  });
  return sha256(new TextEncoder().encode(payload));
}

export function buildInvitation(
  identity: Identity,
  ephemeralPub: Uint8Array,
  sdp: GatheredSdp,
  displayName: string,
): Invitation {
  const digest = canonicalBytes(INVITATION_VERSION, displayName, identity.publicKey, ephemeralPub, sdp);
  const sig = sign(identity, digest);
  return {
    v: INVITATION_VERSION,
    name: displayName,
    idPub: bytesToBase64(identity.publicKey),
    ephPub: bytesToBase64(ephemeralPub),
    sdp,
    sig: bytesToBase64(sig),
  };
}

export interface VerifiedInvitation {
  name: string;
  identityPub: Uint8Array;
  ephemeralPub: Uint8Array;
  sdp: GatheredSdp;
}

export function verifyInvitation(inv: unknown): VerifiedInvitation {
  if (!isInvitation(inv)) throw new Error('Invalid invitation shape');
  if (inv.v !== INVITATION_VERSION) throw new Error(`Unsupported invitation version: ${inv.v}`);
  const identityPub = base64ToBytes(inv.idPub);
  const ephemeralPub = base64ToBytes(inv.ephPub);
  const digest = canonicalBytes(inv.v, inv.name, identityPub, ephemeralPub, inv.sdp);
  const ok = verify(identityPub, digest, base64ToBytes(inv.sig));
  if (!ok) throw new Error('Invitation signature does not match its identity key');
  return { name: inv.name, identityPub, ephemeralPub, sdp: inv.sdp };
}

function isInvitation(x: unknown): x is Invitation {
  if (!x || typeof x !== 'object') return false;
  const o = x as Record<string, unknown>;
  return (
    typeof o.v === 'number' &&
    typeof o.name === 'string' &&
    typeof o.idPub === 'string' &&
    typeof o.ephPub === 'string' &&
    typeof o.sig === 'string' &&
    !!o.sdp &&
    typeof (o.sdp as { sdp?: unknown }).sdp === 'string' &&
    typeof (o.sdp as { type?: unknown }).type === 'string'
  );
}

export function encodeInvitation(inv: Invitation): string {
  return JSON.stringify(inv);
}

export function decodeInvitation(text: string): Invitation {
  return JSON.parse(text) as Invitation;
}
