import { Identity, identityFromJson, identityToJson } from '../crypto/identity';
import { SealedBlob, open as openBlob, seal as sealBlob } from '../crypto/passphrase';

const VAULT_KEY = 'usc.vault.v1';

export function vaultExists(): boolean {
  return !!localStorage.getItem(VAULT_KEY);
}

export function wipeVault(): void {
  localStorage.removeItem(VAULT_KEY);
}

export async function saveIdentity(identity: Identity, passphrase: string): Promise<void> {
  const sealed = await sealBlob(identityToJson(identity), passphrase);
  localStorage.setItem(VAULT_KEY, JSON.stringify(sealed));
}

export async function loadIdentity(passphrase: string): Promise<Identity> {
  const raw = localStorage.getItem(VAULT_KEY);
  if (!raw) throw new Error('No vault present');
  const sealed = JSON.parse(raw) as SealedBlob;
  const json = await openBlob(sealed, passphrase);
  return identityFromJson(json);
}
