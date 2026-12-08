import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import { finalizeEvent, generateSecretKey, getPublicKey, type NostrEvent } from 'nostr-tools/pure';
import { createRumor, createSeal, unwrapEvent } from 'nostr-tools/nip59';
import { encrypt, getConversationKey } from 'nostr-tools/nip44';
import { safetyNumber } from '../crypto/safety';
import { InviteCode, encodeInviteCode } from './code';

export const GIFT_WRAP_KIND = 1059;
export const MESSAGE_TTL_SECONDS = 3 * 24 * 3600;
export const NIP59_BACKDATE_SECONDS = 2 * 24 * 3600;
export const RELAY_LOOKBACK_SECONDS = MESSAGE_TTL_SECONDS + NIP59_BACKDATE_SECONDS + 600;
const CHAT_KIND = 14;

export interface Contact {
  id: string;
  name: string;
  myPriv: string;
  myPub: string;
  theirPub: string;
  safetyNumber: string;
  verified: boolean;
  addedAt: number;
  pendingHello?: NostrEvent;
}

export interface PendingInvite {
  myPriv: string;
  myPub: string;
  secret: string;
  createdAt: number;
}

export interface Message {
  id: string;
  from: 'me' | 'them';
  ts: number;
  text: string;
  status?: 'sending' | 'sent' | 'failed';
}

type Payload = { t: 'hello'; name: string; secret: string } | { t: 'msg'; text: string };

export type Incoming =
  | { type: 'contact'; contact: Contact }
  | { type: 'message'; contactId: string; message: Message }
  | { type: 'early'; reason: string }
  | { type: 'ignored'; reason: string };

const nowSec = () => Math.floor(Date.now() / 1000);

function newKeyPair() {
  const priv = generateSecretKey();
  return { myPriv: bytesToHex(priv), myPub: getPublicKey(priv) };
}

function makeContact(name: string, myPriv: string, myPub: string, theirPub: string): Contact {
  return {
    id: theirPub,
    name: name.slice(0, 40) || 'Anonymous',
    myPriv,
    myPub,
    theirPub,
    safetyNumber: safetyNumber(hexToBytes(myPub), hexToBytes(theirPub)),
    verified: false,
    addedAt: Date.now(),
  };
}

export function sealPayload(
  payload: Payload,
  senderPriv: string,
  recipientPub: string,
): { event: NostrEvent; rumorId: string; ts: number } {
  const sender = hexToBytes(senderPriv);
  const rumor = createRumor({ kind: CHAT_KIND, content: JSON.stringify(payload), tags: [] }, sender);
  const seal = createSeal(rumor, sender, recipientPub);
  const wrapKey = generateSecretKey();
  const event = finalizeEvent(
    {
      kind: GIFT_WRAP_KIND,
      content: encrypt(JSON.stringify(seal), getConversationKey(wrapKey, recipientPub)),
      created_at: nowSec() - Math.floor(Math.random() * NIP59_BACKDATE_SECONDS),
      tags: [
        ['p', recipientPub],
        ['expiration', String(nowSec() + MESSAGE_TTL_SECONDS)],
      ],
    },
    wrapKey,
  );
  return { event, rumorId: rumor.id, ts: rumor.created_at * 1000 };
}

export function createInvite(myName: string): { invite: PendingInvite; code: string } {
  const invite: PendingInvite = {
    ...newKeyPair(),
    secret: bytesToHex(crypto.getRandomValues(new Uint8Array(32))),
    createdAt: nowSec(),
  };
  const code = encodeInviteCode({
    inviterPub: invite.myPub,
    secret: invite.secret,
    createdAt: invite.createdAt,
    name: myName,
  });
  return { invite, code };
}

export function acceptInvite(code: InviteCode, myName: string): { contact: Contact; hello: NostrEvent } {
  const { myPriv, myPub } = newKeyPair();
  const contact = makeContact(code.name, myPriv, myPub, code.inviterPub);
  const { event } = sealPayload({ t: 'hello', name: myName, secret: code.secret }, myPriv, code.inviterPub);
  return { contact: { ...contact, pendingHello: event }, hello: event };
}

export function openIncoming(event: NostrEvent, contacts: Contact[], invites: PendingInvite[]): Incoming {
  if (event.kind !== GIFT_WRAP_KIND) return { type: 'ignored', reason: 'not a gift wrap' };
  const to = event.tags.find((t) => t[0] === 'p')?.[1];
  const contact = contacts.find((c) => c.myPub === to);
  const invite = contact ? undefined : invites.find((i) => i.myPub === to);
  const key = contact?.myPriv ?? invite?.myPriv;
  if (!key) return { type: 'ignored', reason: 'not addressed to us' };

  let rumor: ReturnType<typeof unwrapEvent>;
  let payload: Payload;
  try {
    rumor = unwrapEvent(event, hexToBytes(key));
    payload = JSON.parse(rumor.content) as Payload;
  } catch {
    return { type: 'ignored', reason: 'cannot decrypt or authenticate' };
  }

  if (contact) {
    if (rumor.pubkey !== contact.theirPub) return { type: 'ignored', reason: 'sender is not this contact' };
    if (payload.t !== 'msg' || typeof payload.text !== 'string') return { type: 'ignored', reason: 'not a message' };
    return {
      type: 'message',
      contactId: contact.id,
      message: { id: rumor.id, from: 'them', ts: rumor.created_at * 1000, text: payload.text },
    };
  }

  if (payload.t === 'hello' && payload.secret === invite!.secret) {
    return { type: 'contact', contact: makeContact(String(payload.name), invite!.myPriv, invite!.myPub, rumor.pubkey) };
  }
  if (payload.t === 'msg') return { type: 'early', reason: 'message arrived before the hello' };
  return { type: 'ignored', reason: 'wrong invite secret' };
}
