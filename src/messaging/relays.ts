import { SimplePool, type SubCloser } from 'nostr-tools/pool';
import type { NostrEvent } from 'nostr-tools/pure';
import { normalizeURL } from 'nostr-tools/utils';
import { GIFT_WRAP_KIND, RELAY_LOOKBACK_SECONDS } from './protocol';

export const DEFAULT_RELAYS = [
  'wss://nos.lol',
  'wss://nostr.mom',
  'wss://relay.snort.social',
  'wss://nostr.data.haus',
];

const STORAGE_KEY = 'usc.relays.v1';
const RETRY_DOWN_RELAY_MS = 15_000;

export function loadRelays(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (Array.isArray(parsed) && parsed.length && parsed.every((u) => typeof u === 'string')) return parsed;
  } catch {
    return [...DEFAULT_RELAYS];
  }
  return [...DEFAULT_RELAYS];
}

export function saveRelays(urls: string[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(urls));
}

// Every (re)subscription asks for the whole retention window instead of "since
// last seen": gift wraps carry a created_at randomly backdated by up to two
// days, so any moving cursor (ours or the library's reconnect cursor) skips
// messages. Duplicates are cheap, the store drops them by id.
export class RelayLink {
  private pool = new SimplePool({ enablePing: true, enableReconnect: false });
  private subs = new Map<string, SubCloser>();
  private lastAttempt = new Map<string, number>();
  private pubs: string[] = [];
  private onEvent: (e: NostrEvent) => void = () => {};

  constructor(readonly urls: string[]) {}

  listen(recipientPubs: string[], onEvent: (e: NostrEvent) => void): void {
    this.pubs = recipientPubs;
    this.onEvent = onEvent;
    for (const url of this.urls) this.subscribe(url);
  }

  heal(force = false): void {
    const up = this.connectedSet();
    for (const url of this.urls) {
      const stale = Date.now() - (this.lastAttempt.get(url) ?? 0) > RETRY_DOWN_RELAY_MS;
      if (force || (!up.has(normalizeURL(url)) && stale)) this.subscribe(url);
    }
  }

  private subscribe(url: string): void {
    this.subs.get(url)?.close();
    this.subs.delete(url);
    this.lastAttempt.set(url, Date.now());
    if (!this.pubs.length) return;
    const since = Math.floor(Date.now() / 1000) - RELAY_LOOKBACK_SECONDS;
    this.subs.set(
      url,
      this.pool.subscribeMany([url], { kinds: [GIFT_WRAP_KIND], '#p': this.pubs, since }, { onevent: this.onEvent }),
    );
  }

  async publish(event: NostrEvent): Promise<number> {
    const results = await Promise.allSettled(this.pool.publish(this.urls, event, { maxWait: 8000 }));
    return results.filter((r) => r.status === 'fulfilled').length;
  }

  connectedCount(): number {
    const up = this.connectedSet();
    return this.urls.filter((u) => up.has(normalizeURL(u))).length;
  }

  private connectedSet(): Set<string> {
    const up = new Set<string>();
    for (const [url, ok] of this.pool.listConnectionStatus()) if (ok) up.add(normalizeURL(url));
    return up;
  }

  close(): void {
    for (const s of this.subs.values()) s.close();
    this.subs.clear();
    this.pool.close(this.urls);
  }
}
