import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  ArrowLeftIcon,
  CameraIcon,
  CheckCircle2Icon,
  ClipboardPasteIcon,
  CopyIcon,
  Loader2Icon,
  QrCodeIcon,
  Share2Icon,
  UserPlusIcon,
} from 'lucide-react';
import { Button } from '../components/ui/Button';
import { INVITE_TTL_SECONDS, InviteCode, decodeInviteCode } from '../messaging/code';
import { QrScanHandle, startQrScanner } from '../qr/scan';
import useAppStore from '../stores/appStore';

type Step = 'choose' | 'invite' | 'join';

const APP_URL = `${location.origin}${location.pathname}`;

const Connect: React.FC = () => {
  const navigate = useNavigate();
  const data = useAppStore((s) => s.data);
  const [step, setStep] = useState<Step>('choose');

  useEffect(() => {
    if (!data) navigate('/');
  }, [data, navigate]);

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <header className="sticky top-0 z-10 flex items-center gap-2 border-b border-border/40 bg-background/95 px-4 py-3 backdrop-blur">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => (step === 'choose' ? navigate('/chat') : setStep('choose'))}
          aria-label="Back"
        >
          <ArrowLeftIcon size={20} />
        </Button>
        <h1 className="text-xl font-semibold">
          {step === 'invite' ? 'Invite someone' : step === 'join' ? 'Accept an invitation' : 'Add a contact'}
        </h1>
      </header>

      <main className="container mx-auto flex max-w-md flex-1 flex-col gap-4 p-4">
        {step === 'choose' && (
          <>
            <ChoiceButton
              icon={<Share2Icon size={26} />}
              title="Invite someone"
              text="You get an invitation to send them by any messenger, or a QR code to show."
              onClick={() => setStep('invite')}
            />
            <ChoiceButton
              icon={<UserPlusIcon size={26} />}
              title="Someone invited me"
              text="Paste the invitation they sent you, or scan their QR code."
              onClick={() => setStep('join')}
            />
          </>
        )}
        {step === 'invite' && <InviteStep />}
        {step === 'join' && <JoinStep />}
      </main>
    </div>
  );
};

const InviteStep: React.FC = () => {
  const navigate = useNavigate();
  const data = useAppStore((s) => s.data);
  const newInvite = useAppStore((s) => s.newInvite);
  const setActiveContact = useAppStore((s) => s.setActiveContact);
  const [invite, setInvite] = useState<{ code: string; pub: string } | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [showQr, setShowQr] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [withLink, setWithLink] = useState(false);

  useEffect(() => setInvite(newInvite()), [newInvite]);

  const joined = invite ? data?.contacts.find((c) => c.myPub === invite.pub) : undefined;
  useEffect(() => {
    if (!joined) return;
    setActiveContact(joined.id);
    navigate('/chat');
  }, [joined, setActiveContact, navigate]);

  useEffect(() => {
    if (invite) QRCode.toDataURL(invite.code, { errorCorrectionLevel: 'M', margin: 2, width: 512 }).then(setQr);
  }, [invite]);

  if (!invite) return null;
  const message = withLink
    ? `Add me on Ultimate Secure Chat (${APP_URL}). Open it, tap "Add a contact" then "Someone invited me" and paste this invitation:\n\n${invite.code}`
    : invite.code;
  const expires = formatExpiry(decodeInviteCode(invite.code).createdAt);

  async function share() {
    try {
      await navigator.share({ text: message });
    } catch (err) {
      if ((err as Error).name !== 'AbortError') await copy();
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setFeedback('Copied. Paste it in a conversation with them.');
    } catch {
      setFeedback('Copy blocked by the browser: select the invitation below and copy it by hand.');
    }
  }

  return (
    <>
      <p className="text-sm text-muted-foreground">
        Send this invitation to the person you want to add. It works once, until {expires}.
      </p>

      {'share' in navigator ? (
        <div className="grid grid-cols-2 gap-2">
          <Button onClick={share}>
            <Share2Icon size={16} className="mr-2" /> Send
          </Button>
          <Button variant="outline" onClick={copy}>
            <CopyIcon size={16} className="mr-2" /> Copy
          </Button>
        </div>
      ) : (
        <Button onClick={copy}>
          <CopyIcon size={16} className="mr-2" /> Copy invitation
        </Button>
      )}
      <label className="flex cursor-pointer items-start gap-2 text-sm">
        <input type="checkbox" checked={withLink} onChange={(e) => setWithLink(e.target.checked)} className="mt-1" />
        <span>
          Add the app link and instructions
          <span className="block text-xs text-muted-foreground">
            Only if they don&apos;t have the app yet: the link shows anyone reading the conversation that you use it.
          </span>
        </span>
      </label>
      <p aria-live="polite" className="text-sm text-primary">
        {feedback}
      </p>

      <textarea
        readOnly
        value={invite.code}
        onFocus={(e) => e.currentTarget.select()}
        rows={2}
        aria-label="Invitation code"
        className="w-full break-all rounded border border-border bg-muted/30 p-2 font-mono text-xs"
      />

      <button
        type="button"
        onClick={() => setShowQr((v) => !v)}
        aria-expanded={showQr}
        className="flex cursor-pointer items-center justify-center gap-2 text-sm text-muted-foreground underline"
      >
        <QrCodeIcon size={16} /> {showQr ? 'Hide QR code' : 'Together? Show a QR code instead'}
      </button>
      {showQr && qr && (
        <img src={qr} alt="Invitation QR code" className="mx-auto h-64 w-64 rounded-lg border border-border bg-white p-2" />
      )}

      <div className="flex items-start gap-3 rounded-md bg-muted/40 p-3 text-sm">
        <Loader2Icon size={18} className="mt-0.5 shrink-0 animate-spin text-primary" />
        <div>
          <div className="font-medium">Waiting for them to accept</div>
          <div className="text-muted-foreground">
            You can leave this screen: they will appear in your contacts when they accept.
          </div>
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        Whoever gets this invitation first becomes this contact. Send it in a conversation you trust, then compare
        the safety number with them.
      </p>
    </>
  );
};

const JoinStep: React.FC = () => {
  const navigate = useNavigate();
  const data = useAppStore((s) => s.data);
  const redeemCode = useAppStore((s) => s.redeemCode);
  const setActiveContact = useAppStore((s) => s.setActiveContact);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const scannerRef = useRef<QrScanHandle | null>(null);
  const scanGeneration = useRef(0);

  const preview = useMemo((): { ok: InviteCode } | { problem: string } | null => {
    if (!text.trim()) return null;
    try {
      const code = decodeInviteCode(text);
      if (data?.invites.some((i) => i.myPub === code.inviterPub)) return { problem: 'This is your own invitation.' };
      if (data?.contacts.some((c) => c.theirPub === code.inviterPub)) return { problem: `${code.name} is already in your contacts.` };
      if (data?.redeemedCodes?.includes(code.inviterPub)) return { problem: 'You already used this invitation. Ask for a new one.' };
      return { ok: code };
    } catch (err) {
      return { problem: (err as Error).message };
    }
  }, [text, data]);

  useEffect(
    () => () => {
      scanGeneration.current++;
      scannerRef.current?.stop();
    },
    [],
  );

  function accept(input: string) {
    setError(null);
    try {
      const contact = redeemCode(input);
      setActiveContact(contact.id);
      navigate('/chat');
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function pasteFromClipboard() {
    try {
      setText(await navigator.clipboard.readText());
      setError(null);
    } catch {
      setError('The browser did not allow reading the clipboard. Long-press the field and choose Paste.');
    }
  }

  async function startScan() {
    setError(null);
    setScanning(true);
    const generation = ++scanGeneration.current;
    await new Promise((r) => setTimeout(r, 0));
    if (!videoRef.current) return;
    try {
      const scanner = await startQrScanner(videoRef.current, (scanned) => {
        stopScan();
        accept(scanned);
      });
      if (generation !== scanGeneration.current) return scanner.stop();
      scannerRef.current = scanner;
    } catch (err) {
      if (generation !== scanGeneration.current) return;
      stopScan();
      setError(`Camera unavailable (${(err as Error).message}). Paste the invitation instead.`);
    }
  }

  function stopScan() {
    scanGeneration.current++;
    scannerRef.current?.stop();
    scannerRef.current = null;
    setScanning(false);
  }

  if (scanning) {
    return (
      <>
        <p className="text-sm text-muted-foreground">Point the camera at the QR code on their screen.</p>
        <video ref={videoRef} className="w-full rounded-lg border border-border bg-black" playsInline muted />
        <Button variant="outline" onClick={stopScan}>
          Cancel
        </Button>
      </>
    );
  }

  return (
    <>
      <p className="text-sm text-muted-foreground">
        Paste the whole message they sent you. The invitation inside it is found automatically.
      </p>
      <textarea
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setError(null);
        }}
        placeholder="USC2:…"
        rows={4}
        aria-label="Invitation"
        className="w-full rounded border border-border bg-background p-2 font-mono text-base"
      />
      {'clipboard' in navigator && 'readText' in navigator.clipboard && !text && (
        <Button variant="outline" onClick={pasteFromClipboard}>
          <ClipboardPasteIcon size={16} className="mr-2" /> Paste
        </Button>
      )}

      <div aria-live="polite" className="space-y-2">
        {preview && 'ok' in preview && (
          <div className="flex items-center gap-3 rounded-md bg-primary/15 p-3 text-sm">
            <CheckCircle2Icon size={20} className="shrink-0 text-primary" />
            <div>
              Valid invitation from someone who calls themselves{' '}
              <span className="font-semibold">&ldquo;{preview.ok.name}&rdquo;</span>, until {formatExpiry(preview.ok.createdAt)}.
              <span className="block text-xs text-muted-foreground">You will confirm who it really is with the safety number.</span>
            </div>
          </div>
        )}
        {preview && 'problem' in preview && <p className="text-sm text-destructive">{preview.problem}</p>}
        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>

      <Button onClick={() => accept(text)} disabled={!preview || !('ok' in preview)}>
        <UserPlusIcon size={16} className="mr-2" />
        {preview && 'ok' in preview ? `Add ${preview.ok.name}` : 'Add contact'}
      </Button>

      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <div className="h-px flex-1 bg-border" /> or <div className="h-px flex-1 bg-border" />
      </div>
      <Button variant="outline" onClick={startScan}>
        <CameraIcon size={16} className="mr-2" /> Scan their QR code
      </Button>
    </>
  );
};

const ChoiceButton: React.FC<{ icon: React.ReactNode; title: string; text: string; onClick: () => void }> = ({
  icon,
  title,
  text,
  onClick,
}) => (
  <button
    type="button"
    onClick={onClick}
    className="flex cursor-pointer items-start gap-4 rounded-xl border border-border p-4 text-left transition-colors hover:bg-muted/60 active:bg-muted"
  >
    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">{icon}</span>
    <span>
      <span className="block font-medium">{title}</span>
      <span className="block text-sm text-muted-foreground">{text}</span>
    </span>
  </button>
);

function formatExpiry(createdAtSec: number): string {
  return new Date((createdAtSec + INVITE_TTL_SECONDS) * 1000).toLocaleString('en-GB', {
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default Connect;
