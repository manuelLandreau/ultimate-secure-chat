export type IceMode = 'wan' | 'lan';

const DEFAULT_WAN_STUN = ['stun:stun.cloudflare.com:3478'];

export interface IceConfig {
  mode: IceMode;
  stunUrls: string[];
}

const STORAGE_KEY = 'usc.iceConfig.v1';

export function loadIceConfig(): IceConfig {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return { mode: 'wan', stunUrls: DEFAULT_WAN_STUN };
  try {
    const parsed = JSON.parse(raw) as IceConfig;
    if (parsed.mode !== 'lan' && parsed.mode !== 'wan') throw new Error('bad mode');
    if (!Array.isArray(parsed.stunUrls)) throw new Error('bad stunUrls');
    return parsed;
  } catch {
    return { mode: 'wan', stunUrls: DEFAULT_WAN_STUN };
  }
}

export function saveIceConfig(cfg: IceConfig): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
}

export function defaultStunUrls(): string[] {
  return [...DEFAULT_WAN_STUN];
}

export function toRtcConfiguration(cfg: IceConfig): RTCConfiguration {
  if (cfg.mode === 'lan') return { iceServers: [] };
  return { iceServers: cfg.stunUrls.length ? [{ urls: cfg.stunUrls }] : [] };
}
