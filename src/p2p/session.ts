import { Identity, generateEphemeral, fingerprintOf, safetyNumber } from '../crypto/identity';
import { deriveSessionKey, encrypt, decrypt, Envelope } from '../crypto/session';
import { IceConfig } from './ice';
import {
  Invitation,
  VerifiedInvitation,
  buildInvitation,
  verifyInvitation,
} from './invitation';
import {
  acceptOfferAndAnswer,
  applyRemoteAnswer,
  createDataChannel,
  createOfferAndGather,
  createPeer,
} from './rtc';

export interface WireMessage {
  id: string;
  kind: 'text' | 'image' | 'file';
  ts: number;
  envelope: Envelope;
  meta?: { name: string; size: number; type: string };
}

export interface ConnectedSession {
  peerFingerprint: string;
  peerName: string;
  safetyNumber: string;
  sendText(id: string, text: string): Promise<void>;
  sendFile(id: string, file: File): Promise<void>;
  onMessage(handler: (msg: WireMessage, decrypted: string) => void): void;
  onClose(handler: () => void): void;
  close(): void;
}

interface PendingInviterState {
  peer: RTCPeerConnection;
  channel: RTCDataChannel;
  identity: Identity;
  ephPriv: Uint8Array;
  ephPub: Uint8Array;
  invitation: Invitation;
}

export async function createInvitation(
  identity: Identity,
  displayName: string,
  iceCfg: IceConfig,
): Promise<{ invitation: Invitation; pending: PendingInviterState }> {
  const peer = await createPeer(iceCfg);
  const channel = await createDataChannel(peer);
  const { privateKey: ephPriv, publicKey: ephPub } = generateEphemeral();
  const offer = await createOfferAndGather(peer);
  const invitation = buildInvitation(identity, ephPub, offer, displayName);
  return { invitation, pending: { peer, channel, identity, ephPriv, ephPub, invitation } };
}

export async function acceptInvitation(
  identity: Identity,
  displayName: string,
  iceCfg: IceConfig,
  incoming: VerifiedInvitation,
): Promise<{ response: Invitation; peer: RTCPeerConnection; session: Promise<ConnectedSession> }> {
  const peer = await createPeer(iceCfg);
  const { privateKey: ephPriv, publicKey: ephPub } = generateEphemeral();
  const channelReady = new Promise<RTCDataChannel>((resolve) => {
    peer.ondatachannel = (ev) => resolve(ev.channel);
  });

  const answer = await acceptOfferAndAnswer(peer, incoming.sdp);
  const response = buildInvitation(identity, ephPub, answer, displayName);

  const session = (async () => {
    const channel = await Promise.race([channelReady, rejectOnPeerFailure(peer)]);
    await waitDataChannelOpen(peer, channel);
    return attachSession({
      peer,
      channel,
      myIdentity: identity,
      ephPriv,
      theirEphPub: incoming.ephemeralPub,
      theirIdentityPub: incoming.identityPub,
      theirName: incoming.name,
    });
  })();
  return { response, peer, session };
}

export async function completeInviter(
  pending: PendingInviterState,
  responseFromAcceptor: VerifiedInvitation,
): Promise<ConnectedSession> {
  if (pending.peer.signalingState !== 'have-local-offer') {
    throw new Error(
      `This invitation is no longer waiting for an answer (state: ${pending.peer.signalingState}). Start a fresh invitation.`,
    );
  }
  await applyRemoteAnswer(pending.peer, responseFromAcceptor.sdp);
  await waitDataChannelOpen(pending.peer, pending.channel);
  return attachSession({
    peer: pending.peer,
    channel: pending.channel,
    myIdentity: pending.identity,
    ephPriv: pending.ephPriv,
    theirEphPub: responseFromAcceptor.ephemeralPub,
    theirIdentityPub: responseFromAcceptor.identityPub,
    theirName: responseFromAcceptor.name,
  });
}

export function parseIncomingInvitation(raw: string): VerifiedInvitation {
  return verifyInvitation(JSON.parse(raw));
}

// No timer on purpose: the answer travels by hand through a messenger and can
// take minutes; ICE keeps checking meanwhile, so only a real failure ends the wait.
function rejectOnPeerFailure(peer: RTCPeerConnection): Promise<never> {
  return new Promise((_, reject) => {
    const check = () => {
      if (peer.connectionState === 'failed' || peer.connectionState === 'closed') {
        peer.removeEventListener('connectionstatechange', check);
        reject(
          new Error(
            peer.connectionState === 'failed'
              ? 'No direct path between the two devices (network blocks peer-to-peer). Try another network (Wi-Fi vs mobile data).'
              : 'Connection closed before it was established.',
          ),
        );
      }
    };
    peer.addEventListener('connectionstatechange', check);
    check();
  });
}

async function waitDataChannelOpen(peer: RTCPeerConnection, channel: RTCDataChannel): Promise<void> {
  if (channel.readyState === 'open') return;
  const opened = new Promise<void>((resolve, reject) => {
    channel.addEventListener('open', () => resolve(), { once: true });
    channel.addEventListener('close', () => reject(new Error('Data channel closed during setup')), { once: true });
  });
  await Promise.race([opened, rejectOnPeerFailure(peer)]);
}

interface AttachArgs {
  peer: RTCPeerConnection;
  channel: RTCDataChannel;
  myIdentity: Identity;
  ephPriv: Uint8Array;
  theirEphPub: Uint8Array;
  theirIdentityPub: Uint8Array;
  theirName: string;
}

async function attachSession(a: AttachArgs): Promise<ConnectedSession> {
  const key = await deriveSessionKey(a.ephPriv, a.theirEphPub);
  const peerFingerprint = fingerprintOf(a.theirIdentityPub);
  const sn = safetyNumber(a.myIdentity.publicKey, a.theirIdentityPub);

  const messageHandlers: Array<(msg: WireMessage, decrypted: string) => void> = [];
  const closeHandlers: Array<() => void> = [];

  a.channel.onmessage = async (ev) => {
    try {
      const parsed = JSON.parse(ev.data as string) as WireMessage;
      const decrypted = await decrypt(key, parsed.envelope);
      for (const h of messageHandlers) h(parsed, decrypted);
    } catch (e) {
      console.error('Failed to handle incoming message', e);
    }
  };
  let closed = false;
  const fireClose = () => {
    if (closed) return;
    closed = true;
    for (const h of closeHandlers) h();
  };
  a.channel.addEventListener('close', fireClose);
  a.peer.addEventListener('connectionstatechange', () => {
    if (a.peer.connectionState === 'failed' || a.peer.connectionState === 'closed') fireClose();
  });

  async function sendText(id: string, text: string): Promise<void> {
    const envelope = await encrypt(key, text);
    const msg: WireMessage = { id, kind: 'text', ts: Date.now(), envelope };
    a.channel.send(JSON.stringify(msg));
  }

  async function sendFile(id: string, file: File): Promise<void> {
    const dataUrl = await fileToDataUrl(file);
    const envelope = await encrypt(key, dataUrl);
    const kind = file.type.startsWith('image/') ? 'image' : 'file';
    const msg: WireMessage = {
      id,
      kind,
      ts: Date.now(),
      envelope,
      meta: { name: file.name, size: file.size, type: file.type },
    };
    a.channel.send(JSON.stringify(msg));
  }

  return {
    peerFingerprint,
    peerName: a.theirName,
    safetyNumber: sn,
    sendText,
    sendFile,
    onMessage(h) {
      messageHandlers.push(h);
    },
    onClose(h) {
      closeHandlers.push(h);
    },
    close() {
      a.channel.close();
      a.peer.close();
    },
  };
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('File read error'));
    reader.readAsDataURL(file);
  });
}
