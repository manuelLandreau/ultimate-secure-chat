# Ultimate Secure Chat

A decentralized, end-to-end encrypted peer-to-peer chat PWA. No account, no backend, no central server. Built for scenarios where private communication matters more than convenience.

[![GitHub](https://img.shields.io/badge/GitHub-Repository-blue?logo=github)](https://github.com/manuelLandreau/ultimate-secure-chat)
[![Live Demo](https://img.shields.io/badge/Live-Demo-green?logo=web)](https://ultimate-secure-chat.vercel.app)

> Educational / research project. Not audited. If your life depends on it, use Signal.

## Threat model

- **In scope**: passive network surveillance, operator intercept, lost/stolen phone (while locked), scraping of hosted infra (there is none).
- **Out of scope**: compromised endpoints, keyloggers, screen capture, coercion of a peer who has already received your message, metadata leaked to STUN at connect time.

## What it does

- **E2E encryption** per session. Each conversation uses a freshly derived AES-256-GCM key from an X25519 exchange, signed by a long-term Ed25519 identity.
- **No signaling server**. The handshake payload (SDP + ephemeral key + signed identity) is exchanged **in person via QR code** or via a channel the two peers already trust.
- **No account**. Identity is a local Ed25519 key, stored encrypted by passphrase (PBKDF2-SHA256, 600k iterations, AES-GCM).
- **Safety number**. After handshake, both devices show the same 30-digit number, derived from both identity pubkeys. Verifying it out loud defeats MITM.
- **Synchronous only**. Both peers must be online. No relays, no inboxes.
- **PWA**. Installable on mobile and desktop. Fully offline-capable after install.

## Connectivity

WebRTC data channel between peers. Two modes:

| Mode | How | Pros | Cons |
|---|---|---|---|
| **WAN** (default) | STUN server (Cloudflare by default, configurable) to discover public address. | Works between any two devices that aren't both behind symmetric NAT. | STUN sees an IP-to-IP connection attempt (metadata). Never sees your messages. |
| **LAN-only** | No STUN, no server at all. | Zero third parties. | Both peers must be on the same WiFi or local network. |

Change mode or STUN server in Settings. STUN never has access to your messages — WebRTC data is end-to-end encrypted via DTLS before our own AES-GCM layer is added on top.

**CGNAT caveat**: two mobile devices on 4G/5G may fail to connect even with STUN, because of symmetric NAT. No TURN relay is provided. Use WiFi.

## Cryptography

| Purpose | Primitive |
|---|---|
| Identity signature | Ed25519 |
| Ephemeral key exchange | X25519 |
| Key derivation | HKDF-SHA256 |
| Vault (passphrase) | PBKDF2-SHA256 (600k iter) → AES-256-GCM |
| Message encryption | AES-256-GCM, fresh nonce per message |
| Safety number | 5200 × SHA256 of sorted identity pubkeys → 30 digits |

Based on [@noble/curves](https://github.com/paulmillr/noble-curves) and the Web Crypto API.

### Why signed, authenticated DH

The ephemeral X25519 public keys are signed by each peer's long-term Ed25519 identity. A MITM who swaps keys cannot forge a signature. If they generate their own identity, the safety number changes — and the human catches it by reading the 30 digits aloud.

### What's persisted locally

- Encrypted vault (localStorage): the Ed25519 private key, sealed by passphrase.
- Plain (localStorage): display name, contact list, message history. These are not yet sealed by the passphrase — see "Known limits".

### Known limits

- Message history and contact list are stored unencrypted in localStorage. A physical attacker with access to the unlocked device sees them. Planned: migrate the entire app state into the passphrase-sealed vault.
- No forward-secrecy ratchet (Signal's Double Ratchet). Each session uses one ephemeral pair. If a device is compromised and the identity key stolen, past *session* messages cannot be decrypted retroactively (the ephemeral is gone), but anyone impersonating the compromised identity can start new sessions.
- No padding or metadata-hiding beyond what WebRTC provides.

## Running locally

Requires Node 18+.

```bash
npm install
npm run dev
```

Open the printed URL. Create a vault. Click **Add contact**.

## Testing between two real devices

The flow is designed for in-person handoff via QR:

1. Device A: **Add contact** → **Invite someone** → shows QR.
2. Device B: **Add contact** → **Join an invitation** → scans A's QR, shows its own response QR.
3. Device A: **Scan their response** → scans B's QR.
4. Both devices show the same **safety number**. Compare it out loud. Click **Mark verified**.
5. Chat.

If scanning isn't possible, both sides offer **Copy as text / Paste text instead** for use with any trusted channel.

## Stack

React 18 · TypeScript · Vite 6 · TailwindCSS 4 · Zustand · WebRTC · @noble/curves · qr-scanner · qrcode · vite-plugin-pwa

## License

See [LICENSE](LICENSE).
