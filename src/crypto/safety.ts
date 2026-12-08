import { sha256 } from '@noble/hashes/sha2.js';

export function safetyNumber(pubA: Uint8Array, pubB: Uint8Array): string {
  const [first, second] = compareBytes(pubA, pubB) <= 0 ? [pubA, pubB] : [pubB, pubA];
  let h = new Uint8Array(first.length + second.length);
  h.set(first, 0);
  h.set(second, first.length);
  // 5200 iterations: Signal's safety-number hardening, slows down precomputing collisions.
  for (let i = 0; i < 5200; i++) h = sha256(h);
  const groups: string[] = [];
  for (let g = 0; g < 6; g++) {
    let n = 0n;
    for (const b of h.slice(g * 5, g * 5 + 5)) n = (n << 8n) | BigInt(b);
    groups.push((n % 100000n).toString().padStart(5, '0'));
  }
  return groups.join(' ');
}

function compareBytes(a: Uint8Array, b: Uint8Array): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i];
  return a.length - b.length;
}
