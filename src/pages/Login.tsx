import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { useTheme } from '../hooks/useTheme';
import { SunIcon, MoonIcon, LockIcon, GithubIcon, ShieldIcon } from 'lucide-react';
import { generateIdentity } from '../crypto/identity';
import { loadIdentity, saveIdentity, vaultExists, wipeVault } from '../stores/vault';
import useAppStore from '../stores/appStore';

const Login: React.FC = () => {
  const navigate = useNavigate();
  const { toggleTheme, isDark } = useTheme();
  const { unlock, setDisplayName } = useAppStore();
  const existing = vaultExists();

  const [name, setName] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const identity = await loadIdentity(passphrase);
      unlock(identity);
      navigate('/chat');
    } catch {
      setError('Wrong passphrase or corrupted vault.');
    } finally {
      setLoading(false);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim()) return setError('Choose a display name.');
    if (passphrase.length < 10) return setError('Passphrase must be at least 10 characters.');
    if (passphrase !== confirm) return setError('Passphrases do not match.');
    setLoading(true);
    try {
      const identity = generateIdentity();
      await saveIdentity(identity, passphrase);
      setDisplayName(name.trim());
      unlock(identity);
      navigate('/chat');
    } catch (err) {
      setError('Failed to create vault: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setLoading(false);
    }
  }

  function handleReset() {
    if (!window.confirm('Permanently delete the local vault? Your identity and history will be lost.')) return;
    wipeVault();
    localStorage.removeItem('usc.app.v1');
    window.location.reload();
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-12">
      <div className="absolute right-4 top-3 flex items-center gap-2">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => window.open('https://github.com/manuelLandreau/ultimate-secure-chat', '_blank')}
          aria-label="GitHub"
        >
          <GithubIcon size={20} />
        </Button>
        <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label="Toggle theme">
          {isDark ? <SunIcon size={20} /> : <MoonIcon size={20} />}
        </Button>
      </div>

      <div className="w-full max-w-md rounded-xl border border-border bg-background p-6 shadow-sm">
        <div className="mb-6 flex items-center justify-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-primary">
            <ShieldIcon className="h-8 w-8 text-primary-foreground" />
          </div>
        </div>

        <h1 className="mb-2 text-center text-2xl font-bold">Ultimate Secure Chat</h1>
        <p className="mb-6 text-center text-muted-foreground">
          {existing ? 'Unlock your vault to continue.' : 'Create your encrypted vault.'}
        </p>

        <div className="mb-6 flex items-center">
          <div className="flex-1 border-t border-border"></div>
          <div className="mx-4 text-sm text-muted-foreground">
            <LockIcon className="inline h-4 w-4 mr-1" /> E2E encryption, no server
          </div>
          <div className="flex-1 border-t border-border"></div>
        </div>

        {existing ? (
          <form onSubmit={handleUnlock} className="space-y-4">
            <Input
              type="password"
              placeholder="Vault passphrase"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              autoFocus
              required
              disabled={loading}
            />
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button type="submit" className="w-full" isLoading={loading}>
              Unlock
            </Button>
            <button
              type="button"
              className="block w-full text-center text-xs text-muted-foreground underline"
              onClick={handleReset}
            >
              Forgot passphrase? Wipe local vault and start over
            </button>
          </form>
        ) : (
          <form onSubmit={handleCreate} className="space-y-4">
            <Input
              type="text"
              placeholder="Display name (shown to contacts)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              disabled={loading}
            />
            <Input
              type="password"
              placeholder="Passphrase (10 characters or more)"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              required
              disabled={loading}
            />
            <Input
              type="password"
              placeholder="Confirm passphrase"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              required
              disabled={loading}
            />
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button type="submit" className="w-full" isLoading={loading}>
              Create vault
            </Button>
            <p className="text-center text-xs text-muted-foreground">
              Your passphrase is never sent anywhere. If you lose it, the vault is gone.
            </p>
          </form>
        )}
      </div>
      <p className="mt-4 font-mono text-[10px] text-muted-foreground">build {__BUILD__}</p>
    </div>
  );
};

export default Login;
