import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeftIcon, CameraIcon, CopyIcon, QrCodeIcon } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { loadIceConfig } from '../p2p/ice';
import {
  acceptInvitation,
  completeInviter,
  createInvitation,
  parseIncomingInvitation,
} from '../p2p/session';
import { encodeInvitation } from '../p2p/invitation';
import { invitationToQrDataUrl, qrScanToInvitationJson } from '../qr/encode';
import { QrScanHandle, startQrScanner } from '../qr/scan';
import useAppStore from '../stores/appStore';

type Mode = 'choose' | 'invite' | 'join';
type Step =
  | 'init'
  | 'show-qr'
  | 'scan-response'
  | 'paste-response'
  | 'scan-offer'
  | 'paste-offer'
  | 'show-response'
  | 'waiting'
  | 'done';

const Connect: React.FC = () => {
  const navigate = useNavigate();
  const { identity, displayName, upsertContact, registerSession, setActiveFingerprint } = useAppStore();
  const [mode, setMode] = useState<Mode>('choose');
  const [step, setStep] = useState<Step>('init');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrPayloadText, setQrPayloadText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const pendingInviterRef = useRef<Awaited<ReturnType<typeof createInvitation>>['pending'] | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const scannerRef = useRef<QrScanHandle | null>(null);

  useEffect(() => {
    if (!identity) navigate('/');
  }, [identity, navigate]);

  useEffect(() => {
    return () => {
      scannerRef.current?.stop();
      scannerRef.current = null;
      pendingInviterRef.current?.peer.close();
      pendingInviterRef.current = null;
    };
  }, []);

  function resetFlow() {
    scannerRef.current?.stop();
    scannerRef.current = null;
    pendingInviterRef.current?.peer.close();
    pendingInviterRef.current = null;
    setQrDataUrl(null);
    setQrPayloadText(null);
    setError(null);
    setStatus(null);
    setMode('choose');
    setStep('init');
  }

  async function stopScanner() {
    scannerRef.current?.stop();
    scannerRef.current = null;
  }

  async function startInviteFlow() {
    if (!identity) return;
    setError(null);
    if (pendingInviterRef.current) {
      pendingInviterRef.current.peer.close();
      pendingInviterRef.current = null;
    }
    setMode('invite');
    setStatus('Preparing invitation…');
    try {
      const iceCfg = loadIceConfig();
      const { invitation, pending } = await createInvitation(identity, displayName ?? 'Anonymous', iceCfg);
      pendingInviterRef.current = pending;
      const json = encodeInvitation(invitation);
      const dataUrl = await invitationToQrDataUrl(json);
      setQrDataUrl(dataUrl);
      setQrPayloadText(json);
      setStep('show-qr');
      setStatus('Ask them to scan this with "Join invitation".');
    } catch (err) {
      setError(renderError(err));
    }
  }

  async function startScanResponse() {
    setError(null);
    setStep('scan-response');
    setStatus('Point your camera at their response QR.');
    await nextTick();
    if (!videoRef.current) return;
    try {
      scannerRef.current = await startQrScanner(
        videoRef.current,
        async (text) => {
          try {
            await stopScanner();
            const json = await qrScanToInvitationJson(text);
            await finishInviterWith(json);
          } catch (err) {
            setError(renderError(err));
            setStep('show-qr');
          }
        },
        (err) => setError(renderError(err)),
      );
    } catch (err) {
      setError(renderError(err));
      setStep('show-qr');
    }
  }

  async function finishInviterWith(responseJson: string) {
    if (!identity || !pendingInviterRef.current) return;
    setStatus('Establishing connection…');
    try {
      const response = parseIncomingInvitation(responseJson);
      const session = await completeInviter(pendingInviterRef.current, response);
      upsertContact({
        fingerprint: session.peerFingerprint,
        name: session.peerName,
        identityPub: bufferToBase64(response.identityPub),
        safetyNumber: session.safetyNumber,
        verified: false,
      });
      registerSession(session.peerFingerprint, session);
      setActiveFingerprint(session.peerFingerprint);
      pendingInviterRef.current = null;
      setStep('done');
      setStatus('Connected. Verify the safety number together before trusting the link.');
      setTimeout(() => navigate('/chat'), 400);
    } catch (err) {
      setError(renderError(err));
      setStep('show-qr');
    }
  }

  async function startJoinFlow() {
    setError(null);
    setMode('join');
    setStep('scan-offer');
    setStatus('Point your camera at their invitation QR.');
    await nextTick();
    if (!videoRef.current) return;
    try {
      scannerRef.current = await startQrScanner(
        videoRef.current,
        async (text) => {
          try {
            await stopScanner();
            const json = await qrScanToInvitationJson(text);
            await acceptScannedInvitation(json);
          } catch (err) {
            setError(renderError(err));
            setStep('init');
          }
        },
        (err) => setError(renderError(err)),
      );
    } catch (err) {
      setError(renderError(err));
      setStep('init');
    }
  }

  async function acceptScannedInvitation(invitationJson: string) {
    if (!identity) return;
    setStatus('Preparing your response…');
    try {
      const iceCfg = loadIceConfig();
      const incoming = parseIncomingInvitation(invitationJson);
      const { response, session: sessionPromise } = await acceptInvitation(
        identity,
        displayName ?? 'Anonymous',
        iceCfg,
        incoming,
      );
      const responseJson = encodeInvitation(response);
      const dataUrl = await invitationToQrDataUrl(responseJson);
      setQrDataUrl(dataUrl);
      setQrPayloadText(responseJson);
      setStep('show-response');
      setStatus('Show this QR back to them so they can finish the handshake.');

      sessionPromise.then(
        (session) => {
          upsertContact({
            fingerprint: session.peerFingerprint,
            name: session.peerName,
            identityPub: bufferToBase64(incoming.identityPub),
            safetyNumber: session.safetyNumber,
            verified: false,
          });
          registerSession(session.peerFingerprint, session);
          setActiveFingerprint(session.peerFingerprint);
          setStep('done');
          setStatus('Connected. Verify the safety number together before trusting the link.');
          setTimeout(() => navigate('/chat'), 400);
        },
        (err) => {
          setError(renderError(err));
        },
      );
    } catch (err) {
      setError(renderError(err));
      setStep('init');
    }
  }

  function copyPayload() {
    if (!qrPayloadText) return;
    navigator.clipboard.writeText(qrPayloadText);
    setStatus('Copied to clipboard. Share it via a trusted channel if you can’t show the QR.');
  }

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="sticky top-0 z-10 flex items-center gap-2 border-b border-border/40 bg-background/95 px-4 py-3 backdrop-blur">
        <Button variant="ghost" size="icon" onClick={() => navigate('/chat')} aria-label="Back">
          <ArrowLeftIcon size={20} />
        </Button>
        <h1 className="text-xl font-semibold">Add a contact</h1>
      </header>

      <main className="container mx-auto flex max-w-xl flex-1 flex-col gap-6 p-4">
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

        {mode === 'choose' && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <button
              type="button"
              onClick={startInviteFlow}
              className="flex flex-col items-start gap-2 rounded-lg border border-border p-4 text-left hover:bg-muted/40"
            >
              <QrCodeIcon size={28} />
              <span className="font-medium">Invite someone</span>
              <span className="text-sm text-muted-foreground">
                Show them a QR to scan with your other device or their phone.
              </span>
            </button>
            <button
              type="button"
              onClick={startJoinFlow}
              className="flex flex-col items-start gap-2 rounded-lg border border-border p-4 text-left hover:bg-muted/40"
            >
              <CameraIcon size={28} />
              <span className="font-medium">Join an invitation</span>
              <span className="text-sm text-muted-foreground">
                Scan the QR someone showed you, then show them yours in return.
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('join');
                setStep('paste-offer');
              }}
              className="flex flex-col items-start gap-2 rounded-lg border border-border p-4 text-left hover:bg-muted/40 sm:col-span-2"
            >
              <CopyIcon size={20} />
              <span className="font-medium">Paste text instead</span>
              <span className="text-sm text-muted-foreground">
                If you can’t scan, paste the invitation text someone sent you by a trusted channel.
              </span>
            </button>
          </div>
        )}

        {(step === 'scan-offer' || step === 'scan-response') && (
          <video ref={videoRef} className="w-full rounded-lg border border-border bg-black" playsInline muted />
        )}

        {(step === 'show-qr' || step === 'show-response') && qrDataUrl && (
          <div className="flex flex-col items-center gap-4">
            <img src={qrDataUrl} alt="Invitation QR code" className="h-80 w-80 rounded-lg border border-border bg-white p-2" />
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="outline" onClick={copyPayload}>
                <CopyIcon size={16} className="mr-2" /> Copy as text
              </Button>
              {step === 'show-qr' && (
                <>
                  <Button onClick={startScanResponse}>
                    <CameraIcon size={16} className="mr-2" /> Scan their response
                  </Button>
                  <Button variant="outline" onClick={() => setStep('paste-response')}>
                    Paste their response
                  </Button>
                </>
              )}
            </div>
          </div>
        )}

        {step === 'paste-response' && (
          <PasteBlock
            label="Paste their response text"
            onSubmit={(txt) => finishInviterWith(txt)}
            onCancel={() => setStep('show-qr')}
          />
        )}

        {step === 'paste-offer' && (
          <PasteBlock
            label="Paste their invitation text"
            onSubmit={(txt) => acceptScannedInvitation(txt)}
            onCancel={() => setMode('choose')}
          />
        )}

        {step === 'done' && (
          <div className="rounded-md bg-emerald-500/10 p-4 text-emerald-700 dark:text-emerald-400">
            Contact added. Opening the chat…
          </div>
        )}
      </main>
    </div>
  );
};

const PasteBlock: React.FC<{ label: string; onSubmit: (text: string) => void; onCancel: () => void }> = ({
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
        className="w-full rounded border border-border bg-background p-2 font-mono text-xs"
        rows={8}
      />
      <div className="flex gap-2">
        <Button onClick={() => onSubmit(text)} disabled={!text.trim()}>
          Use this
        </Button>
        <Button variant="outline" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
};

function nextTick() {
  return new Promise<void>((resolve) => setTimeout(resolve, 0));
}

function bufferToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function renderError(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

export default Connect;
