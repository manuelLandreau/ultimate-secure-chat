import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeftIcon, CameraIcon, CopyIcon, QrCodeIcon } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { loadIceConfig } from '../p2p/ice';
import {
  ConnectedSession,
  acceptInvitation,
  completeInviter,
  createInvitation,
  parseIncomingInvitation,
} from '../p2p/session';
import { encodeInvitation } from '../p2p/invitation';
import { codeToInvitationJson, codeToQrDataUrl, invitationToCode } from '../qr/encode';
import { QrScanHandle, startQrScanner } from '../qr/scan';
import { bytesToBase64 } from '../crypto/base64';
import useAppStore from '../stores/appStore';

type Mode = 'choose' | 'invite' | 'join';
type Step =
  | 'init'
  | 'show-qr'
  | 'scan-response'
  | 'scan-offer'
  | 'paste-offer'
  | 'show-response'
  | 'connecting'
  | 'done';

type Pending = Awaited<ReturnType<typeof createInvitation>>['pending'];

const Connect: React.FC = () => {
  const navigate = useNavigate();
  const { identity, displayName, upsertContact, registerSession, setActiveFingerprint } = useAppStore();
  const [mode, setMode] = useState<Mode>('choose');
  const [step, setStep] = useState<Step>('init');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [peer, setPeer] = useState<RTCPeerConnection | null>(null);
  const pendingInviterRef = useRef<Pending | null>(null);
  const peerRef = useRef<RTCPeerConnection | null>(null);
  const connectedRef = useRef(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const scannerRef = useRef<QrScanHandle | null>(null);

  useEffect(() => {
    if (!identity) navigate('/');
  }, [identity, navigate]);

  useEffect(() => () => teardown(), []);

  function teardown() {
    scannerRef.current?.stop();
    scannerRef.current = null;
    if (!connectedRef.current) peerRef.current?.close();
    peerRef.current = null;
    pendingInviterRef.current = null;
  }

  function trackPeer(p: RTCPeerConnection) {
    peerRef.current = p;
    setPeer(p);
  }

  function resetFlow() {
    teardown();
    connectedRef.current = false;
    setPeer(null);
    setQrDataUrl(null);
    setCode(null);
    setError(null);
    setStatus(null);
    setMode('choose');
    setStep('init');
  }

  async function showCode(json: string) {
    const c = await invitationToCode(json);
    setCode(c);
    setQrDataUrl(await codeToQrDataUrl(c));
  }

  function onConnected(session: ConnectedSession, identityPub: Uint8Array) {
    connectedRef.current = true;
    upsertContact({
      fingerprint: session.peerFingerprint,
      name: session.peerName,
      identityPub: bytesToBase64(identityPub),
      safetyNumber: session.safetyNumber,
      verified: false,
    });
    registerSession(session.peerFingerprint, session);
    setActiveFingerprint(session.peerFingerprint);
    setStep('done');
    setTimeout(() => navigate('/chat'), 400);
  }

  async function startInviteFlow() {
    if (!identity) return;
    teardown();
    setError(null);
    setMode('invite');
    setStatus('Preparing invitation…');
    try {
      const { invitation, pending } = await createInvitation(identity, displayName ?? 'Anonymous', loadIceConfig());
      pendingInviterRef.current = pending;
      trackPeer(pending.peer);
      await showCode(encodeInvitation(invitation));
      setStep('show-qr');
      setStatus(null);
    } catch (err) {
      setError(renderError(err));
    }
  }

  async function finishInviterWith(input: string) {
    const pending = pendingInviterRef.current;
    if (!pending) return;
    setError(null);
    setStep('connecting');
    setStatus('Connecting… they must have the app open on the reply screen.');
    try {
      const response = parseIncomingInvitation(await codeToInvitationJson(input));
      const session = await completeInviter(pending, response);
      onConnected(session, response.identityPub);
    } catch (err) {
      setStatus(null);
      setError(renderError(err));
      setStep('show-qr');
    }
  }

  async function acceptWith(input: string) {
    if (!identity) return;
    teardown();
    setError(null);
    setMode('join');
    setStatus('Preparing your reply…');
    try {
      const incoming = parseIncomingInvitation(await codeToInvitationJson(input));
      const { response, peer: p, session } = await acceptInvitation(
        identity,
        displayName ?? 'Anonymous',
        loadIceConfig(),
        incoming,
      );
      trackPeer(p);
      await showCode(encodeInvitation(response));
      setStep('show-response');
      setStatus(null);
      session.then(
        (s) => onConnected(s, incoming.identityPub),
        (err) => setError(renderError(err)),
      );
    } catch (err) {
      setError(renderError(err));
    }
  }

  async function scanInto(next: Step, onText: (text: string) => Promise<void>, fallback: Step) {
    setError(null);
    setStep(next);
    await new Promise((r) => setTimeout(r, 0));
    if (!videoRef.current) return;
    try {
      scannerRef.current = await startQrScanner(videoRef.current, async (text) => {
        scannerRef.current?.stop();
        scannerRef.current = null;
        await onText(text);
      });
    } catch (err) {
      setError(renderError(err));
      setStep(fallback);
    }
  }

  async function copyCode() {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setStatus('Copied.');
    } catch {
      setStatus('Copy blocked by the browser: select the text below and copy it by hand.');
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="sticky top-0 z-10 flex items-center gap-2 border-b border-border/40 bg-background/95 px-4 py-3 backdrop-blur">
        <Button variant="ghost" size="icon" onClick={() => navigate('/chat')} aria-label="Back">
          <ArrowLeftIcon size={20} />
        </Button>
        <h1 className="text-xl font-semibold">Add a contact</h1>
      </header>

      <main className="container mx-auto flex max-w-xl flex-1 flex-col gap-4 p-4">
        {error && (
          <div className="flex items-start justify-between gap-3 rounded-md bg-destructive/10 p-3 text-sm text-destructive">
            <span>{error}</span>
            <Button size="sm" variant="outline" onClick={resetFlow}>
              Start over
            </Button>
          </div>
        )}
        {status && !error && (
          <div className="rounded-md bg-muted/40 p-3 text-sm text-muted-foreground">{status}</div>
        )}

        {mode === 'choose' && step === 'init' && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <ChoiceButton
              icon={<QrCodeIcon size={28} />}
              title="Invite someone"
              text="Get a code to send them (or a QR to show)."
              onClick={startInviteFlow}
            />
            <ChoiceButton
              icon={<CopyIcon size={28} />}
              title="I received a code"
              text="Paste the code someone sent you."
              onClick={() => {
                setMode('join');
                setStep('paste-offer');
              }}
            />
            <ChoiceButton
              icon={<CameraIcon size={28} />}
              title="Scan their QR"
              text="When you are next to each other."
              className="sm:col-span-2"
              onClick={() => {
                setMode('join');
                scanInto('scan-offer', acceptWith, 'init');
              }}
            />
          </div>
        )}

        {(step === 'scan-offer' || step === 'scan-response') && (
          <video ref={videoRef} className="w-full rounded-lg border border-border bg-black" playsInline muted />
        )}

        {step === 'show-qr' && code && qrDataUrl && (
          <>
            <Steps
              items={[
                'Send this code to your contact (Signal, SMS, email…), or let them scan the QR.',
                'They paste it in "I received a code" and send you back a reply code.',
                'Paste their reply below. Stay on this screen until then: leaving it cancels the invitation.',
              ]}
            />
            <CodeBox code={code} qrDataUrl={qrDataUrl} onCopy={copyCode} />
            <PasteBlock label="Their reply code" onSubmit={finishInviterWith} />
            <Button variant="outline" onClick={() => scanInto('scan-response', finishInviterWith, 'show-qr')}>
              <CameraIcon size={16} className="mr-2" /> Scan their reply QR instead
            </Button>
          </>
        )}

        {step === 'paste-offer' && (
          <PasteBlock label="Paste the code you received" onSubmit={acceptWith} onCancel={resetFlow} />
        )}

        {step === 'show-response' && code && qrDataUrl && (
          <>
            <Steps
              items={[
                'Send this reply code back to them.',
                'Come back to this screen right away and keep it open.',
                'The chat opens by itself as soon as they paste your reply.',
              ]}
            />
            <CodeBox code={code} qrDataUrl={qrDataUrl} onCopy={copyCode} />
          </>
        )}

        {step === 'done' && (
          <div className="rounded-md bg-primary/15 p-4 text-sm">Connected. Opening the chat…</div>
        )}

        {peer && step !== 'done' && <PeerDiagnostics peer={peer} lastError={error} />}
      </main>
    </div>
  );
};

const ChoiceButton: React.FC<{
  icon: React.ReactNode;
  title: string;
  text: string;
  onClick: () => void;
  className?: string;
}> = ({ icon, title, text, onClick, className = '' }) => (
  <button
    type="button"
    onClick={onClick}
    className={`flex cursor-pointer flex-col items-start gap-2 rounded-lg border border-border p-4 text-left transition-colors hover:bg-muted/60 active:bg-muted ${className}`}
  >
    {icon}
    <span className="font-medium">{title}</span>
    <span className="text-sm text-muted-foreground">{text}</span>
  </button>
);

const Steps: React.FC<{ items: string[] }> = ({ items }) => (
  <ol className="list-decimal space-y-1 rounded-md bg-muted/40 p-3 pl-8 text-sm">
    {items.map((t) => (
      <li key={t}>{t}</li>
    ))}
  </ol>
);

const CodeBox: React.FC<{ code: string; qrDataUrl: string; onCopy: () => void }> = ({ code, qrDataUrl, onCopy }) => (
  <div className="flex flex-col items-center gap-3">
    <Button onClick={onCopy} className="w-full">
      <CopyIcon size={16} className="mr-2" /> Copy code
    </Button>
    <textarea
      readOnly
      value={code}
      onFocus={(e) => e.currentTarget.select()}
      className="w-full break-all rounded border border-border bg-muted/30 p-2 font-mono text-[10px]"
      rows={4}
    />
    <img src={qrDataUrl} alt="Invitation QR code" className="h-64 w-64 rounded-lg border border-border bg-white p-2" />
  </div>
);

const PasteBlock: React.FC<{ label: string; onSubmit: (text: string) => void; onCancel?: () => void }> = ({
  label,
  onSubmit,
  onCancel,
}) => {
  const [text, setText] = useState('');
  return (
    <div className="space-y-3 rounded-lg border border-border p-4">
      <div className="text-sm font-medium">{label}</div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="USC1:…"
        className="w-full rounded border border-border bg-background p-2 font-mono text-xs"
        rows={5}
      />
      <div className="flex gap-2">
        <Button onClick={() => onSubmit(text)} disabled={!text.trim()}>
          Connect
        </Button>
        {onCancel && (
          <Button variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </div>
  );
};

const PeerDiagnostics: React.FC<{ peer: RTCPeerConnection; lastError: string | null }> = ({ peer, lastError }) => {
  const [, force] = useState(0);
  useEffect(() => {
    const bump = () => force((n) => n + 1);
    const events = ['connectionstatechange', 'iceconnectionstatechange', 'signalingstatechange'];
    for (const e of events) peer.addEventListener(e, bump);
    return () => {
      for (const e of events) peer.removeEventListener(e, bump);
    };
  }, [peer]);

  const report = [
    `build ${__BUILD__}`,
    `signaling ${peer.signalingState} · ice ${peer.iceConnectionState} · conn ${peer.connectionState}`,
    `me: ${candidateSummary(peer.localDescription?.sdp)}`,
    `them: ${candidateSummary(peer.remoteDescription?.sdp)}`,
    lastError ? `error: ${lastError}` : '',
    navigator.userAgent,
  ]
    .filter(Boolean)
    .join('\n');

  return (
    <details className="rounded-md border border-border/60 p-3 text-xs text-muted-foreground">
      <summary className="cursor-pointer">Connection details ({peer.connectionState})</summary>
      <pre className="mt-2 whitespace-pre-wrap break-all font-mono">{report}</pre>
      <Button size="sm" variant="outline" className="mt-2" onClick={() => navigator.clipboard.writeText(report)}>
        Copy details
      </Button>
    </details>
  );
};

function candidateSummary(sdp: string | undefined): string {
  if (!sdp) return '—';
  const counts: Record<string, number> = {};
  for (const m of sdp.matchAll(/^a=candidate:.* typ (\w+)/gm)) counts[m[1]] = (counts[m[1]] ?? 0) + 1;
  const parts = Object.entries(counts).map(([t, n]) => `${n} ${t}`);
  return parts.length ? parts.join(', ') : 'no candidates';
}

function renderError(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

export default Connect;
