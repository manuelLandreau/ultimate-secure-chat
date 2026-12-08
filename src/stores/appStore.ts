import { create } from 'zustand';
import type { NostrEvent } from 'nostr-tools/pure';
import { VaultKey } from '../crypto/passphrase';
import { INVITE_TTL_SECONDS, decodeInviteCode } from '../messaging/code';
import {
  Contact,
  Message,
  MESSAGE_TTL_SECONDS,
  acceptInvite,
  createInvite,
  openIncoming,
  sealPayload,
} from '../messaging/protocol';
import { RelayLink, loadRelays } from '../messaging/relays';
import { VaultData, saveVault } from './vault';

interface AppState {
  data: VaultData | null;
  activeContactId: string | null;
  relays: { connected: number; total: number };
  saveError: string | null;

  start(data: VaultData, vaultKey: VaultKey): void;
  lock(): void;
  reconnect(): void;
  setActiveContact(id: string | null): void;
  markVerified(id: string): void;
  removeContact(id: string): void;
  newInvite(): { code: string; pub: string };
  redeemCode(text: string): Contact;
  sendText(contactId: string, text: string): Promise<void>;
  retry(contactId: string, messageId: string): Promise<void>;
}

let vaultKey: VaultKey | null = null;
let link: RelayLink | null = null;
let statusTimer: ReturnType<typeof setInterval> | null = null;
let saveChain: Promise<void> = Promise.resolve();
const seenEvents = new Set<string>();
let earlyEvents: NostrEvent[] = [];

const useAppStore = create<AppState>()((set, get) => {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') link?.heal(true);
  });

  function update(fn: (d: VaultData) => VaultData) {
    const current = get().data;
    if (!current) return;
    const next = fn(current);
    set({ data: next });
    const key = vaultKey;
    if (!key) return;
    saveChain = saveChain
      .then(() => saveVault(key, next))
      .then(() => {
        if (get().saveError) set({ saveError: null });
      })
      .catch((e) => set({ saveError: `Could not save to this device: ${e instanceof Error ? e.message : String(e)}` }));
  }

  function listen() {
    const d = get().data;
    if (!d || !link) return;
    const pubs = [...d.contacts.map((c) => c.myPub), ...d.invites.map((i) => i.myPub)];
    link.listen(pubs, onEvent);
  }

  function connect() {
    link?.close();
    link = new RelayLink(loadRelays());
    listen();
    for (const c of get().data?.contacts ?? []) if (c.pendingHello) link.publish(c.pendingHello);
    if (statusTimer) clearInterval(statusTimer);
    const tick = () => {
      link?.heal();
      set({ relays: { connected: link?.connectedCount() ?? 0, total: link?.urls.length ?? 0 } });
    };
    tick();
    statusTimer = setInterval(tick, 2000);
  }

  function onEvent(event: NostrEvent) {
    if (seenEvents.has(event.id)) return;
    seenEvents.add(event.id);
    handle(event);
  }

  function handle(event: NostrEvent) {
    const d = get().data;
    if (!d) return;
    const r = openIncoming(event, d.contacts, d.invites);
    if (r.type === 'contact') {
      update((x) => ({
        ...x,
        contacts: [...x.contacts, r.contact],
        invites: x.invites.filter((i) => i.myPub !== r.contact.myPub),
        conversations: { ...x.conversations, [r.contact.id]: x.conversations[r.contact.id] ?? [] },
      }));
      listen();
      const retry = earlyEvents;
      earlyEvents = [];
      retry.forEach(handle);
    } else if (r.type === 'message') {
      update((x) => {
        const list = x.conversations[r.contactId] ?? [];
        if (list.some((m) => m.id === r.message.id)) return x;
        const next = [...list, r.message].sort((a, b) => a.ts - b.ts);
        return {
          ...x,
          contacts: x.contacts.map((c) => (c.id === r.contactId ? { ...c, pendingHello: undefined } : c)),
          conversations: { ...x.conversations, [r.contactId]: next },
        };
      });
    } else if (r.type === 'early') {
      earlyEvents.push(event);
    }
  }

  function setStatus(contactId: string, id: string, patch: Partial<Message>) {
    update((x) => ({
      ...x,
      conversations: {
        ...x.conversations,
        [contactId]: (x.conversations[contactId] ?? []).map((m) => (m.id === id ? { ...m, ...patch } : m)),
      },
    }));
  }

  async function publishText(contact: Contact, text: string, replacing?: string) {
    const { event, rumorId, ts } = sealPayload({ t: 'msg', text }, contact.myPriv, contact.theirPub);
    const pending: Message = { id: rumorId, from: 'me', ts, text, status: 'sending' };
    update((x) => {
      const list = (x.conversations[contact.id] ?? []).filter((m) => m.id !== replacing);
      return { ...x, conversations: { ...x.conversations, [contact.id]: [...list, pending] } };
    });
    const acks = (await link?.publish(event)) ?? 0;
    setStatus(contact.id, rumorId, { status: acks > 0 ? 'sent' : 'failed' });
  }

  return {
    data: null,
    activeContactId: null,
    relays: { connected: 0, total: 0 },
    saveError: null,

    start(data, key) {
      vaultKey = key;
      const now = Math.floor(Date.now() / 1000);
      set({ data });
      update((x) => ({
        ...x,
        invites: x.invites.filter((i) => now - i.createdAt < INVITE_TTL_SECONDS + MESSAGE_TTL_SECONDS),
        conversations: Object.fromEntries(
          Object.entries(x.conversations).map(([id, list]) => [
            id,
            list.map((m) => (m.status === 'sending' ? { ...m, status: 'failed' as const } : m)),
          ]),
        ),
      }));
      connect();
    },

    lock() {
      link?.close();
      link = null;
      vaultKey = null;
      if (statusTimer) clearInterval(statusTimer);
      statusTimer = null;
      seenEvents.clear();
      earlyEvents = [];
      set({ data: null, activeContactId: null, relays: { connected: 0, total: 0 }, saveError: null });
    },

    reconnect() {
      if (get().data) connect();
    },

    setActiveContact: (id) => set({ activeContactId: id }),

    markVerified(id) {
      update((x) => ({ ...x, contacts: x.contacts.map((c) => (c.id === id ? { ...c, verified: true } : c)) }));
    },

    removeContact(id) {
      update((x) => {
        const conversations = { ...x.conversations };
        delete conversations[id];
        return { ...x, contacts: x.contacts.filter((c) => c.id !== id), conversations };
      });
      if (get().activeContactId === id) set({ activeContactId: null });
      listen();
    },

    newInvite() {
      const d = get().data;
      if (!d) throw new Error('Vault is locked');
      const { invite, code } = createInvite(d.displayName);
      update((x) => ({ ...x, invites: [...x.invites, invite] }));
      listen();
      return { code, pub: invite.myPub };
    },

    redeemCode(text) {
      const d = get().data;
      if (!d) throw new Error('Vault is locked');
      const code = decodeInviteCode(text);
      if (d.invites.some((i) => i.myPub === code.inviterPub)) throw new Error('This is your own invitation code.');
      if (d.contacts.some((c) => c.theirPub === code.inviterPub)) throw new Error('This contact is already in your list.');
      if (d.redeemedCodes?.includes(code.inviterPub)) throw new Error('You already used this code. Ask for a new one.');
      const { contact, hello } = acceptInvite(code, d.displayName);
      update((x) => ({
        ...x,
        contacts: [...x.contacts, contact],
        conversations: { ...x.conversations, [contact.id]: [] },
        redeemedCodes: [...(x.redeemedCodes ?? []), code.inviterPub],
      }));
      listen();
      link?.publish(hello).then((acks) => {
        if (!acks) console.error('hello not accepted by any relay');
      });
      return contact;
    },

    async sendText(contactId, text) {
      const contact = get().data?.contacts.find((c) => c.id === contactId);
      if (contact) await publishText(contact, text);
    },

    async retry(contactId, messageId) {
      const d = get().data;
      const contact = d?.contacts.find((c) => c.id === contactId);
      const msg = d?.conversations[contactId]?.find((m) => m.id === messageId);
      if (contact && msg) await publishText(contact, msg.text, messageId);
    },
  };
});

export default useAppStore;
