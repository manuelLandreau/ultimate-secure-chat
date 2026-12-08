import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import QRCode from 'qrcode';
import { ArrowLeftIcon, CameraIcon, CopyIcon, QrCodeIcon } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { QrScanHandle, startQrScanner } from '../qr/scan';
import useAppStore from '../stores/appStore';

type Step = 'choose' | 'invite' | 'paste' | 'scan';

const Connect: React.FC = () => {
  const navigate = useNavigate();
  const data = useAppStore((s) => s.data);
  const newInvite = useAppStore((s) => s.newInvite);
  const redeemCode = useAppStore((s) => s.redeemCode);
  const setActiveContact = useAppStore((s) => s.setActiveContact);
  const [step, setStep] = useState<Step>('choose');
  const [code, setCode] = useState<string | null>(null);
  const [invitePub, setInvitePub] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const scannerRef = useRef<QrScanHandle | null>(null);

  useEffect(() => {
    if (!data) navigate('/');
  }, [data, navigate]);

  useEffect(() => () => scannerRef.current?.stop(), []);

  const joined = invitePub ? data?.contacts.find((c) => c.myPub === invitePub) : undefined;
  useEffect(() => {
    if (!joined) return;
    setActiveContact(joined.id);
    navigate('/chat');
  }, [joined, setActiveContact, navigate]);

  async function invite() {
    setError(null);
    const { code: c, pub } = newInvite();
    setCode(c);
    setInvitePub(pub);
    setQr(await QRCode.toDataURL(c, { errorCorrectionLevel: 'M', margin: 2, width: 512 }));
    setStep('invite');
  }

  function submit(text: string) {
    setError(null);
    try {
      const contact = redeemCode(text);
      setActiveContact(contact.id);
      navigate('/chat');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function scan() {
    setError(null);
    setStep('scan');
    await new Promise((r) => setTimeout(r, 0));
    if (!videoRef.current) return;
    try {
      scannerRef.current = await startQrScanner(videoRef.current, (text) => {
        scannerRef.current?.stop();
        scannerRef.current = null;
        submit(text);
      });
    } catch (err) {
      setError(`Camera unavailable: ${err instanceof Error ? err.message : String(err)}. Paste the code instead.`);
      setStep('paste');
    }
  }

  async function copy() {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setError('Copy blocked by the browser: select the code below and copy it by hand.');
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
        {error && <div className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}

        {step === 'choose' && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <ChoiceButton icon={<QrCodeIcon size={28} />} title="Invite someone" text="Get a code to send them, or a QR to show." onClick={invite} />
            <ChoiceButton icon={<CopyIcon size={28} />} title="I received a code" text="Paste the code someone sent you." onClick={() => setStep('paste')} />
            <ChoiceButton
              icon={<CameraIcon size={28} />}
              title="Scan their QR"
              text="When you are next to each other."
              className="sm:col-span-2"
              onClick={scan}
            />
          </div>
        )}

        {step === 'invite' && code && qr && (
          <>
            <ol className="list-decimal space-y-1 rounded-md bg-muted/40 p-3 pl-8 text-sm">
              <li>Send this code to your contact (Signal, SMS, email…) or let them scan the QR.</li>
              <li>They choose "I received a code" and paste it.</li>
              <li>They appear in your contacts as soon as they do. You can close the app meanwhile.</li>
            </ol>
            <Button onClick={copy} className="w-full">
              <CopyIcon size={16} className="mr-2" /> {copied ? 'Copied' : 'Copy code'}
            </Button>
            <textarea
              readOnly
              value={code}
              onFocus={(e) => e.currentTarget.select()}
              rows={2}
              className="w-full break-all rounded border border-border bg-muted/30 p-2 font-mono text-xs"
            />
            <img src={qr} alt="Invitation QR code" className="mx-auto h-64 w-64 rounded-lg border border-border bg-white p-2" />
            <p className="text-center text-xs text-muted-foreground">
              Single use, valid 24 hours. Anyone holding this code can become this contact: send it through a channel
              you trust, then compare the safety number.
            </p>
          </>
        )}

        {step === 'paste' && <PasteBlock onSubmit={submit} onCancel={() => setStep('choose')} />}

        {step === 'scan' && (
          <>
            <video ref={videoRef} className="w-full rounded-lg border border-border bg-black" playsInline muted />
            <Button variant="outline" onClick={() => setStep('paste')}>
              Paste the code instead
            </Button>
          </>
        )}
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

const PasteBlock: React.FC<{ onSubmit: (text: string) => void; onCancel: () => void }> = ({ onSubmit, onCancel }) => {
  const [text, setText] = useState('');
  return (
    <div className="space-y-3 rounded-lg border border-border p-4">
      <div className="text-sm font-medium">Paste the code you received</div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="USC2:…"
        rows={4}
        className="w-full rounded border border-border bg-background p-2 font-mono text-xs"
      />
      <div className="flex gap-2">
        <Button onClick={() => onSubmit(text)} disabled={!text.trim()}>
          Add contact
        </Button>
        <Button variant="outline" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
};

export default Connect;
