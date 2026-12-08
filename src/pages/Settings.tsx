import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeftIcon } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { IceConfig, defaultStunUrls, loadIceConfig, saveIceConfig } from '../p2p/ice';
import useAppStore from '../stores/appStore';

const Settings: React.FC = () => {
  const navigate = useNavigate();
  const { identity } = useAppStore();
  const [cfg, setCfg] = useState<IceConfig>(() => loadIceConfig());
  const [stunInput, setStunInput] = useState(cfg.stunUrls.join('\n'));
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!identity) navigate('/');
  }, [identity, navigate]);

  function save() {
    const urls = stunInput
      .split(/\s+/)
      .map((u) => u.trim())
      .filter(Boolean);
    const next: IceConfig = { ...cfg, stunUrls: urls };
    saveIceConfig(next);
    setCfg(next);
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  }

  function resetDefault() {
    const next: IceConfig = { mode: 'wan', stunUrls: defaultStunUrls() };
    saveIceConfig(next);
    setCfg(next);
    setStunInput(next.stunUrls.join('\n'));
  }

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="sticky top-0 z-10 flex items-center gap-2 border-b border-border/40 bg-background/95 px-4 py-3 backdrop-blur">
        <Button variant="ghost" size="icon" onClick={() => navigate('/chat')} aria-label="Back">
          <ArrowLeftIcon size={20} />
        </Button>
        <h1 className="text-xl font-semibold">Settings</h1>
      </header>

      <main className="container mx-auto flex max-w-xl flex-1 flex-col gap-6 p-4">
        <section className="space-y-3 rounded-lg border border-border p-4">
          <h2 className="font-medium">Connectivity</h2>
          <p className="text-sm text-muted-foreground">
            STUN helps your device discover its public address so WAN peer-to-peer can work. It never sees your
            messages. Pick LAN-only mode to use no server at all; peers must then share the same local network.
          </p>

          <label className="flex items-start gap-3 rounded-md border border-border p-3">
            <input
              type="radio"
              className="mt-1"
              name="ice-mode"
              checked={cfg.mode === 'wan'}
              onChange={() => setCfg({ ...cfg, mode: 'wan' })}
            />
            <div className="flex-1">
              <div className="font-medium">WAN (default)</div>
              <div className="text-sm text-muted-foreground">
                Uses STUN to discover public address. Works across networks for most users.
              </div>
            </div>
          </label>

          <label className="flex items-start gap-3 rounded-md border border-border p-3">
            <input
              type="radio"
              className="mt-1"
              name="ice-mode"
              checked={cfg.mode === 'lan'}
              onChange={() => setCfg({ ...cfg, mode: 'lan' })}
            />
            <div className="flex-1">
              <div className="font-medium">LAN only (paranoid mode)</div>
              <div className="text-sm text-muted-foreground">
                No STUN. Only works between peers on the same WiFi or local network.
              </div>
            </div>
          </label>

          {cfg.mode === 'wan' && (
            <div className="space-y-2">
              <label className="text-sm font-medium">STUN URLs (one per line)</label>
              <textarea
                className="w-full rounded-md border border-border bg-background p-2 font-mono text-xs"
                rows={4}
                value={stunInput}
                onChange={(e) => setStunInput(e.target.value)}
              />
              <Button variant="outline" size="sm" onClick={resetDefault}>
                Reset to default
              </Button>
            </div>
          )}

          <div className="flex items-center gap-3">
            <Button onClick={save}>Save</Button>
            {saved && <span className="text-sm text-emerald-500">Saved.</span>}
          </div>
        </section>

        <section className="space-y-2 rounded-lg border border-border p-4">
          <h2 className="font-medium">Your identity</h2>
          <div className="text-sm text-muted-foreground">
            Fingerprint (your public identity ID):
          </div>
          <code className="block overflow-x-auto rounded bg-muted/40 p-2 text-sm">
            {identity?.fingerprint ?? '—'}
          </code>
        </section>

        <section className="space-y-2 rounded-lg border border-border p-4">
          <h2 className="font-medium">Danger zone</h2>
          <Input readOnly value="To change passphrase or wipe vault, lock and reset from the login screen." />
        </section>
        <p className="text-center font-mono text-[10px] text-muted-foreground">build {__BUILD__}</p>
      </main>
    </div>
  );
};

export default Settings;
