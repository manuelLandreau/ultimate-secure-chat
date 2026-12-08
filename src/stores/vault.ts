import { SealedBlob, VaultKey, newVaultKey, openWithPassphrase, sealWithKey } from '../crypto/passphrase';
import { Contact, Message, PendingInvite } from '../messaging/protocol';

const VAULT_KEY = 'usc.vault.v2';
const LEGACY_KEYS = ['usc.vault.v1', 'usc.app.v1', 'usc.iceConfig.v1'];

export interface VaultData {
  v: 2;
  displayName: string;
  contacts: Contact[];
  invites: PendingInvite[];
  conversations: Record<string, Message[]>;
  redeemedCodes?: string[];
}

export function vaultExists(): boolean {
  return !!localStorage.getItem(VAULT_KEY);
}

export function dropLegacyData(): void {
  for (const k of LEGACY_KEYS) localStorage.removeItem(k);
}

export function wipeVault(): void {
  localStorage.removeItem(VAULT_KEY);
}

export async function createVault(passphrase: string, displayName: string) {
  const vaultKey = await newVaultKey(passphrase);
  const data: VaultData = {
    v: 2,
    displayName,
    contacts: [],
    invites: [],
    conversations: {},
  };
  await saveVault(vaultKey, data);
  return { data, vaultKey };
}

export async function unlockVault(passphrase: string): Promise<{ data: VaultData; vaultKey: VaultKey }> {
  const raw = localStorage.getItem(VAULT_KEY);
  if (!raw) throw new Error('No vault present');
  const { plaintext, vaultKey } = await openWithPassphrase(JSON.parse(raw) as SealedBlob, passphrase);
  return { data: JSON.parse(plaintext) as VaultData, vaultKey };
}

export async function saveVault(vaultKey: VaultKey, data: VaultData): Promise<void> {
  localStorage.setItem(VAULT_KEY, JSON.stringify(await sealWithKey(vaultKey, JSON.stringify(data))));
}
