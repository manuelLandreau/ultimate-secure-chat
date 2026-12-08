import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircleIcon,
  ArrowLeftIcon,
  CheckIcon,
  ClockIcon,
  GithubIcon,
  LogOutIcon,
  MoonIcon,
  PlusIcon,
  SendIcon,
  SettingsIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  SunIcon,
  Trash2Icon,
} from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Avatar } from '../components/ui/Avatar';
import { useTheme } from '../hooks/useTheme';
import { usePinToVisualViewport } from '../hooks/useVisualViewport';
import { Contact, Message } from '../messaging/protocol';
import useAppStore from '../stores/appStore';

const Chat: React.FC = () => {
  const navigate = useNavigate();
  const { toggleTheme, isDark } = useTheme();
  const data = useAppStore((s) => s.data);
  const relays = useAppStore((s) => s.relays);
  const activeId = useAppStore((s) => s.activeContactId);
  const setActiveContact = useAppStore((s) => s.setActiveContact);
  const markVerified = useAppStore((s) => s.markVerified);
  const sendText = useAppStore((s) => s.sendText);
  const retry = useAppStore((s) => s.retry);
  const lock = useAppStore((s) => s.lock);
  const removeContact = useAppStore((s) => s.removeContact);
  const saveError = useAppStore((s) => s.saveError);
  const [draft, setDraft] = useState('');
  const [typing, setTyping] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const stickToBottom = useRef(true);
  const scrollToLatest = useCallback(() => {
    const list = listRef.current;
    if (list && stickToBottom.current) list.scrollTop = list.scrollHeight;
  }, []);
  usePinToVisualViewport(rootRef, scrollToLatest);

  useEffect(() => {
    if (!data) navigate('/');
  }, [data, navigate]);

  const active = data?.contacts.find((c) => c.id === activeId) ?? null;
  const messages = active ? (data?.conversations[active.id] ?? []) : [];

  const lastFromMe = messages.at(-1)?.from === 'me';
  useEffect(() => {
    stickToBottom.current = true;
  }, [activeId]);
  useEffect(() => {
    if (lastFromMe) stickToBottom.current = true;
    scrollToLatest();
  }, [activeId, messages.length, lastFromMe, scrollToLatest]);

  if (!data) return null;

  function send() {
    const text = draft.trim();
    if (!text || !active) return;
    setDraft('');
    sendText(active.id, text);
  }

  function handleLock() {
    lock();
    navigate('/');
  }

  return (
    <div ref={rootRef} className="fixed inset-x-0 top-0 flex h-dvh flex-col bg-background text-foreground">
      <header className="flex items-center justify-between border-b border-border/40 px-3 py-3 sm:px-4">
        <div className="flex items-center gap-2">
          <ShieldCheckIcon className="text-primary" size={22} />
          <h1 className="text-base font-semibold sm:text-lg">Ultimate Secure Chat</h1>
          {(data.contacts.length > 0 || data.invites.length > 0) && (
            <RelayBadge connected={relays.connected} total={relays.total} />
          )}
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

      {saveError && <div className="bg-destructive/10 px-4 py-2 text-sm text-destructive">{saveError}</div>}

      <div className="flex flex-1 overflow-hidden">
        <aside className={`${active ? 'hidden' : 'flex'} w-full shrink-0 flex-col border-r border-border/40 md:flex md:w-72`}>
          <div className="flex-1 overflow-y-auto">
            {data.contacts.length === 0 && (
              <div className="flex flex-col items-center gap-3 p-6 text-center text-sm text-muted-foreground">
                <ShieldCheckIcon size={36} className="opacity-60" />
                <p>No contacts yet.</p>
                <Button size="sm" onClick={() => navigate('/connect')}>
                  <PlusIcon size={16} className="mr-1" /> Add contact
                </Button>
              </div>
            )}
            {data.contacts.map((c) => (
              <ContactRow
                key={c.id}
                contact={c}
                last={data.conversations[c.id]?.at(-1)}
                selected={c.id === activeId}
                onPick={() => setActiveContact(c.id)}
              />
            ))}
          </div>
          <div className="flex items-center gap-2 border-t border-border/40 bg-muted/20 p-3">
            <Avatar name={data.displayName} />
            <div className="min-w-0 flex-1 truncate text-sm font-medium">{data.displayName}</div>
            <Button variant="ghost" size="icon" onClick={handleLock} aria-label="Lock vault" title="Lock vault">
              <LogOutIcon size={18} />
            </Button>
          </div>
        </aside>

        {!active ? (
          <section className="hidden flex-1 flex-col items-center justify-center p-6 text-center text-muted-foreground md:flex">
            <ShieldCheckIcon size={48} className="mb-4 opacity-70" />
            <p className="max-w-md">Pick a contact, or add one with a code. Compare the safety number before trusting a contact.</p>
          </section>
        ) : (
          <section className="flex min-w-0 flex-1 flex-col">
            <div className="flex items-center gap-2 border-b border-border/40 bg-muted/20 px-3 py-2 sm:px-4">
              <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setActiveContact(null)} aria-label="Back to contacts">
                <ArrowLeftIcon size={20} />
              </Button>
              <Avatar name={active.name} />
              <div className="flex min-w-0 flex-1 items-center gap-2 font-medium">
                <span className="truncate">{active.name}</span>
                {active.verified ? (
                  <ShieldCheckIcon size={16} className="shrink-0 text-primary" aria-label="Verified" />
                ) : (
                  <ShieldAlertIcon size={16} className="shrink-0 text-amber-500" aria-label="Not verified" />
                )}
              </div>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Remove contact"
                title="Remove contact"
                onClick={() => {
                  if (window.confirm(`Remove ${active.name} and the whole conversation from this device?`)) removeContact(active.id);
                }}
              >
                <Trash2Icon size={18} />
              </Button>
            </div>

            {!active.verified && (
              <div className={`${typing ? 'hidden md:flex' : 'flex'} items-start justify-between gap-3 border-b border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm`}>
                <div>
                  <div className="font-medium text-amber-700 dark:text-amber-300">Verify this contact</div>
                  <div className="text-xs text-amber-700/80 dark:text-amber-300/80">
                    Compare these digits by voice or in person. Same digits on both phones = nobody is in the middle.
                  </div>
                  <code className="mt-1 block font-mono text-sm tracking-wider">{active.safetyNumber}</code>
                </div>
                <Button size="sm" onClick={() => markVerified(active.id)}>
                  <CheckIcon size={16} className="mr-1" /> They match
                </Button>
              </div>
            )}

            {active.pendingHello && !messages.some((m) => m.from === 'them') && (
              <div className={`${typing ? 'hidden md:block' : ''} border-b border-border/40 bg-muted/30 px-4 py-2 text-xs text-muted-foreground`}>
                {active.name} adds you automatically when they open the app (within 3 days). You can already write.
              </div>
            )}

            <div
              ref={listRef}
              onScroll={(e) => {
                const l = e.currentTarget;
                stickToBottom.current = l.scrollHeight - l.scrollTop - l.clientHeight < 80;
              }}
              className="flex flex-1 flex-col overflow-y-auto overscroll-contain px-4 py-3"
            >
              <div className="mt-auto">
                {messages.map((m) => (
                  <Bubble key={m.id} msg={m} onRetry={() => retry(active.id, m.id)} />
                ))}
              </div>
            </div>

            <div className="flex items-end gap-2 border-t border-border/40 p-3">
              <textarea
                rows={1}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onFocus={() => setTyping(true)}
                onBlur={() => setTimeout(() => setTyping(false), 400)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    send();
                  }
                }}
                placeholder="Type a message…"
                className="min-h-10 flex-1 resize-none rounded-md border border-border bg-background px-3 py-2 text-base"
              />
              <Button onClick={send} onMouseDown={(e) => e.preventDefault()} disabled={!draft.trim()} aria-label="Send">
                <SendIcon size={16} />
              </Button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
};

const RelayBadge: React.FC<{ connected: number; total: number }> = ({ connected, total }) => (
  <span
    className={`ml-1 rounded-full px-2 py-0.5 text-[10px] ${connected ? 'bg-primary/20' : 'bg-destructive/15 text-destructive'}`}
    title="Relays connected"
  >
    {connected}/{total} relays
  </span>
);

const ContactRow: React.FC<{ contact: Contact; last?: Message; selected: boolean; onPick: () => void }> = ({
  contact,
  last,
  selected,
  onPick,
}) => (
  <button
    type="button"
    onClick={onPick}
    className={`flex w-full cursor-pointer items-center gap-3 border-b border-border/20 px-3 py-3 text-left hover:bg-muted/40 ${selected ? 'bg-muted/60' : ''}`}
  >
    <Avatar name={contact.name} />
    <div className="min-w-0 flex-1">
      <div className="flex items-center gap-1 font-medium">
        <span className="truncate">{contact.name}</span>
        {!contact.verified && <ShieldAlertIcon size={14} className="shrink-0 text-amber-500" />}
      </div>
      <div className="truncate text-xs text-muted-foreground">{last ? last.text : 'No messages yet'}</div>
    </div>
  </button>
);

const Bubble: React.FC<{ msg: Message; onRetry: () => void }> = ({ msg, onRetry }) => {
  const mine = msg.from === 'me';
  return (
    <div className={`mb-2 flex ${mine ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-[75%] rounded-lg px-3 py-2 text-sm ${mine ? 'bg-primary text-primary-foreground' : 'bg-muted'}`}>
        <span className="whitespace-pre-wrap break-words">{msg.text}</span>
        <div className="mt-1 flex items-center justify-end gap-1 text-[10px] opacity-80">
          {new Date(msg.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          {msg.status === 'sending' && <ClockIcon size={10} aria-label="Sending" />}
          {msg.status === 'sent' && <CheckIcon size={10} aria-label="Sent" />}
          {msg.status === 'failed' && (
            <button type="button" onClick={onRetry} className="flex cursor-pointer items-center gap-0.5 underline">
              <AlertCircleIcon size={10} /> not sent, retry
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default Chat;
