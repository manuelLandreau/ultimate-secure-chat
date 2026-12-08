import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { nanoid } from 'nanoid';
import {
  ArrowLeftIcon,
  CheckIcon,
  GithubIcon,
  LogOutIcon,
  MoonIcon,
  PaperclipIcon,
  PlusIcon,
  SendIcon,
  SettingsIcon,
  ShieldCheckIcon,
  ShieldAlertIcon,
  SunIcon,
} from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Avatar } from '../components/ui/Avatar';
import { useTheme } from '../hooks/useTheme';
import useAppStore, { Message } from '../stores/appStore';

const Chat: React.FC = () => {
  const navigate = useNavigate();
  const { toggleTheme, isDark } = useTheme();
  const {
    identity,
    displayName,
    contacts,
    conversations,
    activeFingerprint,
    sessions,
    setActiveFingerprint,
    appendMessage,
    markContactVerified,
    updateContactSeen,
    lock,
  } = useAppStore();

  const [draft, setDraft] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!identity) navigate('/');
  }, [identity, navigate]);

  useEffect(() => {
    for (const [fp, session] of Object.entries(sessions)) {
      session.onMessage((wire, decrypted) => {
        const msg: Message = {
          id: wire.id,
          from: 'them',
          ts: wire.ts,
          kind: wire.kind,
          content: decrypted,
          meta: wire.meta,
        };
        appendMessage(fp, msg);
        updateContactSeen(fp);
      });
      session.onClose(() => {
        updateContactSeen(fp);
      });
    }
  }, [sessions, appendMessage, updateContactSeen]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeFingerprint, conversations]);

  const activeContact = useMemo(
    () => contacts.find((c) => c.fingerprint === activeFingerprint) ?? null,
    [contacts, activeFingerprint],
  );
  const activeConvo = activeFingerprint ? conversations[activeFingerprint] : null;
  const activeSession = activeFingerprint ? sessions[activeFingerprint] : null;

  async function send() {
    if (!draft.trim() || !activeFingerprint || !activeSession) return;
    const id = nanoid();
    const text = draft.trim();
    setDraft('');
    try {
      await activeSession.sendText(id, text);
      appendMessage(activeFingerprint, { id, from: 'me', ts: Date.now(), kind: 'text', content: text });
    } catch (err) {
      console.error('Send failed', err);
    }
  }

  async function sendFile(file: File) {
    if (!activeFingerprint || !activeSession) return;
    const id = nanoid();
    try {
      await activeSession.sendFile(id, file);
      const kind: Message['kind'] = file.type.startsWith('image/') ? 'image' : 'file';
      const dataUrl = await readFileAsDataUrl(file);
      appendMessage(activeFingerprint, {
        id,
        from: 'me',
        ts: Date.now(),
        kind,
        content: dataUrl,
        meta: { name: file.name, size: file.size, type: file.type },
      });
    } catch (err) {
      console.error('File send failed', err);
    }
  }

  function handleLock() {
    lock();
    navigate('/');
  }

  return (
    <div className="flex h-screen flex-col bg-background text-foreground">
      <header className="flex items-center justify-between border-b border-border/40 bg-background px-3 py-3 sm:px-4">
        <div className="flex items-center gap-2">
          <ShieldCheckIcon className="text-primary" size={22} />
          <h1 className="text-base font-semibold sm:text-lg">Ultimate Secure Chat</h1>
        </div>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" onClick={() => navigate('/connect')} aria-label="Add contact">
            <PlusIcon size={20} />
          </Button>
          <Button variant="ghost" size="icon" onClick={() => navigate('/settings')} aria-label="Settings">
            <SettingsIcon size={20} />
          </Button>
          <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label="Toggle theme">
            {isDark ? <SunIcon size={20} /> : <MoonIcon size={20} />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => window.open('https://github.com/manuelLandreau/ultimate-secure-chat', '_blank')}
            aria-label="GitHub"
            className="hidden sm:inline-flex"
          >
            <GithubIcon size={20} />
          </Button>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        <aside
          className={`${activeContact ? 'hidden' : 'flex'} w-full shrink-0 flex-col border-r border-border/40 md:flex md:w-72`}
        >
          <ContactList
            contacts={contacts}
            conversations={conversations}
            sessions={sessions}
            activeFingerprint={activeFingerprint}
            onPick={setActiveFingerprint}
            emptyAction={() => navigate('/connect')}
          />
          <SidebarFooter displayName={displayName ?? 'Anonymous'} onLock={handleLock} />
        </aside>

        {!activeContact ? (
          <section className="hidden flex-1 flex-col items-center justify-center p-6 text-center text-muted-foreground md:flex">
            <ShieldCheckIcon size={48} className="mb-4 opacity-70" />
            <p className="max-w-md">
              Add a contact by scanning a QR code in person. The safety number must match on both devices
              before you trust the link.
            </p>
            <Button className="mt-4" onClick={() => navigate('/connect')}>
              Add your first contact
            </Button>
          </section>
        ) : (
          <section className="flex flex-1 flex-col">
            <div className="flex items-center gap-2 border-b border-border/40 bg-muted/20 px-3 py-2 sm:px-4">
              <Button
                variant="ghost"
                size="icon"
                className="md:hidden"
                onClick={() => setActiveFingerprint(null)}
                aria-label="Back to contacts"
              >
                <ArrowLeftIcon size={20} />
              </Button>
              <Avatar name={activeContact.name} />
              <div className="flex-1">
                <div className="flex items-center gap-2 font-medium">
                  {activeContact.name}
                  {activeContact.verified ? (
                    <ShieldCheckIcon size={16} className="text-emerald-500" />
                  ) : (
                    <ShieldAlertIcon size={16} className="text-amber-500" />
                  )}
                </div>
                <div className="text-xs text-muted-foreground">
                  {activeSession ? 'Online' : 'Offline (open a new link via QR)'}
                </div>
              </div>
            </div>

            {!activeContact.verified && (
              <div className="border-b border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="font-medium text-amber-700 dark:text-amber-300">Verify this contact</div>
                    <div className="text-xs text-amber-700/80 dark:text-amber-300/80">
                      Compare these 30 digits with your contact out loud or in person. If they match, mark the
                      contact as verified.
                    </div>
                    <code className="mt-1 block font-mono text-sm tracking-wider">
                      {activeContact.safetyNumber}
                    </code>
                  </div>
                  <Button size="sm" onClick={() => markContactVerified(activeContact.fingerprint, true)}>
                    <CheckIcon size={16} className="mr-1" /> Mark verified
                  </Button>
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto px-4 py-3">
              {activeConvo?.messages.map((m) => <MessageBubble key={m.id} msg={m} />)}
              <div ref={messagesEndRef} />
            </div>

            <div className="border-t border-border/40 p-3">
              <div className="flex items-end gap-2">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={!activeSession}
                  aria-label="Attach file"
                >
                  <PaperclipIcon size={18} />
                </Button>
                <input
                  type="file"
                  ref={fileInputRef}
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) sendFile(f);
                    e.target.value = '';
                  }}
                />
                <textarea
                  rows={1}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      send();
                    }
                  }}
                  placeholder={activeSession ? 'Type a message…' : 'Reconnect to send messages'}
                  disabled={!activeSession}
                  className="min-h-10 flex-1 resize-none rounded-md border border-border bg-background px-3 py-2 text-sm"
                />
                <Button onClick={send} disabled={!activeSession || !draft.trim()} aria-label="Send">
                  <SendIcon size={16} />
                </Button>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
};

const ContactList: React.FC<{
  contacts: ReturnType<typeof useAppStore.getState>['contacts'];
  conversations: ReturnType<typeof useAppStore.getState>['conversations'];
  sessions: ReturnType<typeof useAppStore.getState>['sessions'];
  activeFingerprint: string | null;
  onPick: (fp: string) => void;
  emptyAction?: () => void;
}> = ({ contacts, conversations, sessions, activeFingerprint, onPick, emptyAction }) => (
  <div className="flex-1 overflow-y-auto">
    {contacts.length === 0 && (
      <div className="flex flex-col items-center gap-3 p-6 text-center text-sm text-muted-foreground">
        <ShieldCheckIcon size={36} className="opacity-60" />
        <p>No contacts yet. Add one to start chatting.</p>
        {emptyAction && (
          <Button size="sm" onClick={emptyAction}>
            <PlusIcon size={16} className="mr-1" /> Add contact
          </Button>
        )}
      </div>
    )}
    {contacts.map((c) => {
      const convo = conversations[c.fingerprint];
      const last = convo?.messages[convo.messages.length - 1];
      const online = !!sessions[c.fingerprint];
      return (
        <button
          key={c.fingerprint}
          type="button"
          onClick={() => onPick(c.fingerprint)}
          className={`flex w-full items-center gap-3 border-b border-border/20 px-3 py-3 text-left hover:bg-muted/40 ${
            activeFingerprint === c.fingerprint ? 'bg-muted/60' : ''
          }`}
        >
          <Avatar name={c.name} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between">
              <div className="truncate font-medium">{c.name}</div>
              {online && <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />}
            </div>
            <div className="truncate text-xs text-muted-foreground">
              {last ? (last.kind === 'text' ? last.content : `[${last.kind}]`) : 'No messages yet'}
            </div>
          </div>
        </button>
      );
    })}
  </div>
);

const MessageBubble: React.FC<{ msg: Message }> = ({ msg }) => {
  const mine = msg.from === 'me';
  return (
    <div className={`mb-2 flex ${mine ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`max-w-[75%] rounded-lg px-3 py-2 text-sm ${
          mine ? 'bg-primary text-primary-foreground' : 'bg-muted'
        }`}
      >
        {msg.kind === 'text' && <span className="whitespace-pre-wrap break-words">{msg.content}</span>}
        {msg.kind === 'image' && (
          <img src={msg.content} alt={msg.meta?.name ?? 'image'} className="max-h-72 rounded" />
        )}
        {msg.kind === 'file' && (
          <a href={msg.content} download={msg.meta?.name} className="underline">
            {msg.meta?.name ?? 'Download file'}
          </a>
        )}
        <div className={`mt-1 text-right text-[10px] ${mine ? 'opacity-80' : 'text-muted-foreground'}`}>
          {new Date(msg.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </div>
      </div>
    </div>
  );
};

const SidebarFooter: React.FC<{ displayName: string; onLock: () => void }> = ({ displayName, onLock }) => (
  <div className="flex items-center gap-2 border-t border-border/40 bg-muted/20 p-3">
    <Avatar name={displayName} />
    <div className="min-w-0 flex-1">
      <div className="truncate text-sm font-medium">{displayName}</div>
      <div className="text-xs text-muted-foreground">Signed in</div>
    </div>
    <Button variant="ghost" size="icon" onClick={onLock} aria-label="Lock vault" title="Lock vault">
      <LogOutIcon size={18} />
    </Button>
  </div>
);

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('read failed'));
    reader.readAsDataURL(file);
  });
}

export default Chat;
