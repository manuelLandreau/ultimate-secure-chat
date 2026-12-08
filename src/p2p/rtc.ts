import { IceConfig, toRtcConfiguration } from './ice';

export interface GatheredSdp {
  type: RTCSdpType;
  sdp: string;
}

const ICE_GATHERING_TIMEOUT_MS = 8000;

export async function createPeer(cfg: IceConfig): Promise<RTCPeerConnection> {
  const peer = new RTCPeerConnection(toRtcConfiguration(cfg));
  peer.addEventListener('iceconnectionstatechange', () =>
    console.log('[usc] iceConnectionState:', peer.iceConnectionState),
  );
  peer.addEventListener('connectionstatechange', () =>
    console.log('[usc] connectionState:', peer.connectionState),
  );
  peer.addEventListener('signalingstatechange', () =>
    console.log('[usc] signalingState:', peer.signalingState),
  );
  peer.addEventListener('icecandidate', (ev) => {
    if (ev.candidate) console.log('[usc] candidate:', ev.candidate.candidate);
    else console.log('[usc] candidate: (end-of-candidates)');
  });
  return peer;
}

export async function createDataChannel(peer: RTCPeerConnection): Promise<RTCDataChannel> {
  return peer.createDataChannel('usc', { ordered: true });
}

export async function createOfferAndGather(peer: RTCPeerConnection): Promise<GatheredSdp> {
  const offer = await peer.createOffer();
  await peer.setLocalDescription(offer);
  await waitForGatheringComplete(peer);
  const final = peer.localDescription;
  if (!final?.sdp) throw new Error('No local SDP after gathering');
  return { type: final.type, sdp: final.sdp };
}

export async function acceptOfferAndAnswer(
  peer: RTCPeerConnection,
  remoteOffer: GatheredSdp,
): Promise<GatheredSdp> {
  await peer.setRemoteDescription(remoteOffer);
  const answer = await peer.createAnswer();
  await peer.setLocalDescription(answer);
  await waitForGatheringComplete(peer);
  const final = peer.localDescription;
  if (!final?.sdp) throw new Error('No local SDP after gathering');
  return { type: final.type, sdp: final.sdp };
}

export async function applyRemoteAnswer(peer: RTCPeerConnection, answer: GatheredSdp): Promise<void> {
  await peer.setRemoteDescription(answer);
}

async function waitForGatheringComplete(peer: RTCPeerConnection): Promise<void> {
  if (peer.iceGatheringState === 'complete') return;
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      peer.removeEventListener('icegatheringstatechange', onChange);
      resolve();
    }, ICE_GATHERING_TIMEOUT_MS);
    const onChange = () => {
      if (peer.iceGatheringState === 'complete') {
        clearTimeout(timer);
        peer.removeEventListener('icegatheringstatechange', onChange);
        resolve();
      }
    };
    peer.addEventListener('icegatheringstatechange', onChange);
  });
}
