import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { Identity } from '../crypto/identity';
import { ConnectedSession } from '../p2p/session';

export interface Contact {
  fingerprint: string;
  name: string;
  identityPub: string;
  safetyNumber: string;
  verified: boolean;
  lastSeen?: number;
}

export interface Message {
  id: string;
  from: 'me' | 'them';
  ts: number;
  kind: 'text' | 'image' | 'file';
  content: string;
  meta?: { name: string; size: number; type: string };
}

export interface Conversation {
  fingerprint: string;
  messages: Message[];
}

interface PersistedState {
  displayName: string | null;
  contacts: Contact[];
  conversations: Record<string, Conversation>;
}

interface AppState extends PersistedState {
  identity: Identity | null;
  activeFingerprint: string | null;
  sessions: Record<string, ConnectedSession>;

  setDisplayName(name: string): void;
  unlock(identity: Identity): void;
  lock(): void;

  upsertContact(c: Contact): void;
  markContactVerified(fp: string, verified: boolean): void;
  updateContactSeen(fp: string): void;
  setActiveFingerprint(fp: string | null): void;

  registerSession(fp: string, session: ConnectedSession): void;
  dropSession(fp: string): void;
  getSession(fp: string): ConnectedSession | undefined;

  appendMessage(fp: string, msg: Message): void;
  clearConversation(fp: string): void;
}

const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      displayName: null,
      contacts: [],
      conversations: {},
      identity: null,
      activeFingerprint: null,
      sessions: {},

      setDisplayName: (name) => set({ displayName: name }),
      unlock: (identity) => set({ identity }),
      lock: () => {
        for (const s of Object.values(get().sessions)) s.close();
        set({ identity: null, sessions: {}, activeFingerprint: null });
      },

      upsertContact: (c) => {
        const existing = get().contacts.find((x) => x.fingerprint === c.fingerprint);
        if (existing) {
          set({
            contacts: get().contacts.map((x) =>
              x.fingerprint === c.fingerprint ? { ...x, name: c.name, safetyNumber: c.safetyNumber } : x,
            ),
          });
        } else {
          set({ contacts: [...get().contacts, c] });
        }
        if (!get().conversations[c.fingerprint]) {
          set({
            conversations: {
              ...get().conversations,
              [c.fingerprint]: { fingerprint: c.fingerprint, messages: [] },
            },
          });
        }
      },

      markContactVerified: (fp, verified) => {
        set({
          contacts: get().contacts.map((c) =>
            c.fingerprint === fp ? { ...c, verified } : c,
          ),
        });
      },

      updateContactSeen: (fp) => {
        set({
          contacts: get().contacts.map((c) =>
            c.fingerprint === fp ? { ...c, lastSeen: Date.now() } : c,
          ),
        });
      },

      setActiveFingerprint: (fp) => set({ activeFingerprint: fp }),

      registerSession: (fp, session) => {
        const prev = get().sessions[fp];
        if (prev) prev.close();
        session.onMessage((wire, decrypted) => {
          get().appendMessage(fp, {
            id: wire.id,
            from: 'them',
            ts: wire.ts,
            kind: wire.kind,
            content: decrypted,
            meta: wire.meta,
          });
          get().updateContactSeen(fp);
        });
        session.onClose(() => {
          session.close();
          if (get().sessions[fp] !== session) return;
          const next = { ...get().sessions };
          delete next[fp];
          set({ sessions: next });
          get().updateContactSeen(fp);
        });
        set({ sessions: { ...get().sessions, [fp]: session } });
      },

      dropSession: (fp) => {
        const next = { ...get().sessions };
        const s = next[fp];
        if (s) s.close();
        delete next[fp];
        set({ sessions: next });
      },

      getSession: (fp) => get().sessions[fp],

      appendMessage: (fp, msg) => {
        const convo = get().conversations[fp] ?? { fingerprint: fp, messages: [] };
        set({
          conversations: {
            ...get().conversations,
            [fp]: { ...convo, messages: [...convo.messages, msg] },
          },
        });
      },

      clearConversation: (fp) => {
        set({
          conversations: {
            ...get().conversations,
            [fp]: { fingerprint: fp, messages: [] },
          },
        });
      },
    }),
    {
      name: 'usc.app.v1',
      storage: createJSONStorage(() => localStorage),
      partialize: (s): PersistedState => ({
        displayName: s.displayName,
        contacts: s.contacts,
        conversations: s.conversations,
      }),
    },
  ),
);

export default useAppStore;
