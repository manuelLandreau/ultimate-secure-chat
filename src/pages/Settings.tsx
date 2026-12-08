import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeftIcon } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { DEFAULT_RELAYS, loadRelays, saveRelays } from '../messaging/relays';
import useAppStore from '../stores/appStore';

const Settings: React.FC = () => {
  const navigate = useNavigate();
  const data = useAppStore((s) => s.data);
  const relays = useAppStore((s) => s.relays);
  const reconnect = useAppStore((s) => s.reconnect);
  const [input, setInput] = useState(() => loadRelays().join('\n'));
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!data) navigate('/');
  }, [data, navigate]);

  function apply(urls: string[]) {
    saveRelays(urls);
    setInput(urls.join('\n'));
    reconnect();
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  }

  function save() {
    const urls = input
      .split(/\s+/)
      .map((u) => u.trim())
      .filter((u) => /^wss:\/\/\S+$/.test(u));
    if (urls.length) apply(urls);
  }

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="sticky top-0 z-10 flex items-center gap-2 border-b border-border/40 bg-background/95 px-4 py-3 backdrop-blur">
        <Button variant="ghost" size="icon" onClick={() => navigate('/chat')} aria-label="Back">
          <ArrowLeftIcon size={20} />
        </Button>
        <h1 className="text-xl font-semibold">Settings</h1>
      </header>

      <main className="container mx-auto flex max-w-xl flex-col gap-6 p-4">
        <section className="space-y-3 rounded-lg border border-border p-4">
          <h2 className="font-medium">Relays</h2>
          <p className="text-sm text-muted-foreground">
            Independent Nostr servers that carry your encrypted messages. They only see sealed envelopes, but they do
            see your IP address. Use several run by different people. Both you and your contacts need at least one
            relay in common.
          </p>
          <p className="text-sm">
            Connected: {relays.connected}/{relays.total}
          </p>
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            rows={5}
            className="w-full rounded border border-border bg-background p-2 font-mono text-xs"
          />
          <div className="flex items-center gap-2">
            <Button onClick={save}>Save</Button>
            <Button variant="outline" onClick={() => apply([...DEFAULT_RELAYS])}>
              Reset to defaults
            </Button>
            {saved && <span className="text-sm text-primary">Saved.</span>}
          </div>
        </section>

        <section className="space-y-2 rounded-lg border border-border p-4">
          <h2 className="font-medium">Your vault</h2>
          <p className="text-sm text-muted-foreground">
            Contacts, keys and history are encrypted on this device with your passphrase. To wipe everything, lock the
            vault and use "Forgot passphrase" on the login screen.
          </p>
        </section>
        <p className="text-center font-mono text-[10px] text-muted-foreground">build {__BUILD__}</p>
      </main>
    </div>
  );
};

export default Settings;
