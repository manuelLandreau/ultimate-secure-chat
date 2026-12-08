# Ultimate Secure Chat

An end-to-end encrypted messenger that runs entirely in the browser, with no account, no phone number and no server of its own. Messages travel through **several independent relays** that only ever see sealed envelopes.

[![Live app](https://img.shields.io/badge/Live-app-green)](https://manuellandreau.github.io/ultimate-secure-chat/)

> **Educational project.** It exists to show, piece by piece, how a decentralised encrypted messenger works. It has not been audited. If your safety depends on it, use [Signal](https://signal.org), [SimpleX](https://simplex.chat) or [Briar](https://briarproject.org).

---

## Contents

1. [The idea in one picture](#1-the-idea-in-one-picture)
2. [Why relays and not "pure peer-to-peer"](#2-why-relays-and-not-pure-peer-to-peer)
3. [Adding a contact: the invitation code](#3-adding-a-contact-the-invitation-code)
4. [Sending a message: three envelopes](#4-sending-a-message-three-envelopes)
5. [The safety number: catching a man in the middle](#5-the-safety-number-catching-a-man-in-the-middle)
6. [What is stored on the phone](#6-what-is-stored-on-the-phone)
7. [Who sees what](#7-who-sees-what)
8. [Known limits](#8-known-limits)
9. [Code map](#9-code-map)
10. [Run it, test it](#10-run-it-test-it)

---

## 1. The idea in one picture

```mermaid
flowchart LR
    subgraph AlicePhone["Alice's phone"]
        A[App + encrypted vault]
    end
    subgraph Relays["Public Nostr relays (run by different people)"]
        R1[(nos.lol)]
        R2[(nostr.mom)]
        R3[(relay.snort.social)]
        R4[(nostr.data.haus)]
    end
    subgraph BobPhone["Bob's phone"]
        B[App + encrypted vault]
    end
    A -- "sealed envelope" --> R1 & R2 & R3 & R4
    R1 & R2 & R3 & R4 -- "sealed envelope" --> B
```

- The app is a static web page (a PWA) served by GitHub Pages. GitHub serves the code, never your messages.
- Every message is encrypted **on the sender's phone** and decrypted **on the recipient's phone**. In between it is just noise.
- It is published to **four relays at once**. If one disappears, is blocked or is seized, the others still deliver. Anyone can run a relay, and you can change the list in *Settings*.
- If the recipient's app is closed, the relays keep the envelope **for up to 3 days**. The recipient gets it the next time they open the app.

Relays speak [Nostr](https://nostr.com), an open protocol with hundreds of independently operated servers. We use only its "dumb pipe" part: post an envelope addressed to a key, fetch envelopes addressed to your keys.

## 2. Why relays and not "pure peer-to-peer"

The first version connected the two browsers directly with WebRTC. On phones it mostly failed, and the reasons are educational:

```mermaid
flowchart TB
    P1[Phone A on 4G] -->|"behind the carrier's NAT (CGNAT): no public address"| X{{"Who opens the door first?"}}
    P2[Phone B on home Wi-Fi] -->|"behind a home router NAT"| X
    X -->|"often: nobody can"| F[Direct connection impossible]
```

- **No public address.** Most phones sit behind their carrier's NAT. Two such phones cannot "call" each other without a third machine helping (a TURN relay).
- **Both must be awake at the same moment.** Phones freeze apps in the background, so the connection dies as soon as you switch to Signal to send the code.
- **A browser cannot use Tor**, which is how [Briar](https://briarproject.org) solves this with a native app.

So the design choice is: **direct when possible (planned), relay always available (done)**. The relays are not trusted with anything readable (see [section 7](#7-who-sees-what)).

## 3. Adding a contact: the invitation code

Adding someone takes **one code, sent once, in one direction**. The other person does not need to be online.

```mermaid
sequenceDiagram
    autonumber
    actor Alice
    participant AA as Alice's app
    participant R as Relays
    participant BA as Bob's app
    actor Bob

    Alice->>AA: "Invite someone"
    Note over AA: new key pair just for Bob (kA)<br/>+ 32 random bytes (secret)
    AA-->>Alice: code USC2:… (≈100 chars) and QR
    Alice->>Bob: sends the code (Signal, SMS, in person…)
    Note over Alice,AA: Alice can close the app now
    Bob->>BA: "I received a code" + paste
    Note over BA: new key pair just for Alice (kB)<br/>adds Alice as a contact
    BA->>R: hello { name: "Bob", secret } sealed to kA
    Note over R: holds the envelope<br/>(cannot read it)
    Alice->>AA: opens the app later
    AA->>R: "anything for kA?"
    R-->>AA: the hello envelope
    Note over AA: opens it, checks the secret,<br/>adds Bob (key kB), forgets the invitation
```

What the code contains:

| Bytes | Content | Why |
|---|---|---|
| 32 | Alice's public key **for this contact only** | so Bob knows where to send |
| 32 | random secret | so only a code holder can answer the invitation |
| 4 | creation time | codes expire after 24 h |
| rest | Alice's display name | shown in Bob's contact list |

It ends with a `.`, so the app can ignore whatever a messenger adds before or after it ("here you go: … thanks!"), and it survives line breaks inserted in the middle.

**One key pair per contact.** Alice never reuses a key across contacts, so the keys alone do not reveal that they belong to the same person, and a leaked key exposes one conversation only. A relay can still link them: the app asks for all of them over one connection, from one IP address (see [limits](#8-known-limits)).

**The code is a capability.** Whoever holds it first can become "Bob". That is why it is single use (Alice accepts one hello, Bob's app refuses to redeem it twice), can only be redeemed within 24 h, and why you must check the safety number ([section 5](#5-the-safety-number-catching-a-man-in-the-middle)).

**Timing.** Bob must use the code within 24 h. Alice then has up to 3 days (the relays' mailbox duration) to open her app and receive Bob's hello. If that window is missed, Bob can remove the contact and ask for a new code.

## 4. Sending a message: three envelopes

We follow the Nostr "gift wrap" standard ([NIP-59](https://github.com/nostr-protocol/nips/blob/master/59.md)) with the audited [NIP-44 v2](https://github.com/nostr-protocol/nips/blob/master/44.md) encryption. We did **not** invent any cryptography.

```mermaid
flowchart TB
    subgraph W["3. Gift wrap: what the relay stores"]
        direction TB
        WH["from: a throw-away key (new for every message)<br/>to: Bob's key for Alice<br/>date: randomised up to 2 days in the past<br/>expires: in 3 days"]
        subgraph S["2. Seal: encrypted for Bob, signed by Alice's key for Bob"]
            direction TB
            SH["signature proves who wrote it"]
            subgraph M["1. Rumor: the actual message, never signed"]
                MT["{ t: 'msg', text: 'Salut Bob' }"]
            end
        end
    end
```

1. **Rumor**: the message itself. It is deliberately not signed, so if it ever leaks, it cannot be proven to come from you.
2. **Seal**: the rumor encrypted to the recipient (NIP-44: ECDH on secp256k1 → HKDF → ChaCha20 + HMAC-SHA256, padded to hide the length) and signed with the sender's per-contact key.
3. **Gift wrap**: the seal encrypted again, this time from a **random key used once**, so the relay cannot tell who sent it. Only the recipient's key is visible, so the relay can deliver it.

On reception the app peels the layers and accepts the message only if all of these hold:

```mermaid
flowchart LR
    E[Envelope from a relay] --> D1{addressed to one<br/>of my keys?}
    D1 -- no --> X[drop]
    D1 -- yes --> D2{decrypts and<br/>seal signature valid?}
    D2 -- no --> X
    D2 -- yes --> D3{signed by THE key<br/>of that contact?}
    D3 -- no --> X
    D3 -- yes --> D4{already have<br/>this message id?}
    D4 -- yes --> X
    D4 -- no --> OK[show it]
```

The same message arrives from several relays; the last check (by message id) makes it appear once.

## 5. The safety number: catching a man in the middle

The invitation code travels through a channel you do not fully control. Suppose someone intercepts it and answers first:

```mermaid
sequenceDiagram
    actor Alice
    actor Mallory
    actor Bob
    Alice->>Mallory: code (intercepted on the way)
    Mallory->>Alice: hello, pretending to be "Bob"
    Note over Alice: Alice now talks to Mallory's key
    Note over Alice,Bob: Safety numbers: Alice sees 12345…, Bob sees 98765…<br/>They differ: the link is not direct
```

Both apps compute a **safety number** from the two per-contact public keys (sorted, hashed 5 200 times with SHA-256, shown as 30 digits, the same scheme as Signal). If Alice and Bob read their numbers to each other over a voice call or in person and they **match**, nobody sits in the middle. Tap *They match* and the warning goes away.

## 6. What is stored on the phone

Everything is in one encrypted block in the browser's `localStorage`:

```mermaid
flowchart LR
    P[Your passphrase] -->|"PBKDF2-SHA256, 600 000 rounds, random salt"| K[256-bit key<br/>kept in memory only<br/>while unlocked]
    K -->|"AES-256-GCM, fresh random IV per save"| V[("usc.vault.v2<br/>name, contacts,<br/>per-contact private keys,<br/>pending invitations,<br/>message history")]
```

- The passphrase never leaves the device and is never stored. Lose it and the vault is unrecoverable (that is the point).
- *Lock* forgets the key. Someone holding the locked phone sees one encrypted blob.
- The only plaintext settings are the theme and the relay list.

## 7. Who sees what

| Observer | Message text | Who talks to whom | That you use the app | Your IP address |
|---|---|---|---|---|
| Your contact | ✅ | ✅ | ✅ | ❌ |
| A relay | ❌ | ❌ (only random-looking keys) | ✅ (envelopes for your keys) | ✅ |
| Your ISP / Wi-Fi | ❌ (TLS) | ❌ | ✅ (connections to relays) | ✅ |
| GitHub (hosts the app) | ❌ | ❌ | ✅ (page download) | ✅ |
| Someone with your locked phone | ❌ | ❌ | ✅ | n/a |
| Someone with your **unlocked** phone | ✅ | ✅ | ✅ | n/a |

## 8. Known limits

- **IP address.** Relays (and GitHub when loading the app) see your IP. A browser app cannot route through Tor; a VPN helps, Tor Browser on desktop helps more.
- **Your contacts are linkable by a relay.** Per-contact keys hide nothing from a relay that watches your connection: the app subscribes to all your keys at once. A relay learns "this IP has N conversations", not with whom.
- **Busy accounts.** Some relays return at most ~500 envelopes per request. More than that addressed to you within 5 days on one relay, and that relay may skip some (the others usually still deliver them).
- **Two tabs.** Opening the app in two tabs of the same browser makes them overwrite each other's vault. Use one.
- **No forward secrecy yet.** If someone steals a per-contact private key (by unlocking your vault), they can decrypt the envelopes still stored on relays for that contact (up to 3 days). Signal-style ratcheting is the next big step.
- **No push notifications.** There is no server to wake your phone; messages arrive when you open the app.
- **3-day mailbox.** An envelope not picked up within 3 days is deleted by well-behaved relays and lost.
- **Text only.** Files and pictures are disabled for now (relays limit event size).
- **Single device.** The vault lives in one browser on one device.
- **The web page itself is a trust point.** If someone could change the code served by GitHub Pages, they could change the app. Installing it as a PWA pins a version until the next update.

## 9. Code map

| File | Role |
|---|---|
| `src/messaging/code.ts` | invitation code: encode, decode leniently, expiry |
| `src/messaging/protocol.ts` | pairing, building envelopes, opening and checking them |
| `src/messaging/relays.ts` | relay list, publish to all, subscribe |
| `src/crypto/safety.ts` | safety number |
| `src/crypto/passphrase.ts` | passphrase → key, vault encryption |
| `src/stores/vault.ts` | load / save the sealed vault |
| `src/stores/appStore.ts` | app state, incoming events, sending, deduplication |
| `src/pages/*` | screens: unlock, chat, add contact, settings |

Libraries doing the cryptography: [`nostr-tools`](https://github.com/nbd-wtf/nostr-tools) (NIP-44 / NIP-59), built on the audited [`@noble`](https://paulmillr.com/noble/) libraries, and the browser's Web Crypto API.

## 10. Run it, test it

```bash
npm install
npm run dev            # http://localhost:5173/ultimate-secure-chat/
npm test               # unit tests: code format, pairing, rejections
```

End-to-end test with two isolated browsers (Alice and Bob) against the **real public relays**. It needs Google Chrome installed, or set `CHROME_PATH`:

```bash
npm run build
npx vite preview --port 4179 &
npm run test:e2e
```

It checks: pairing while the inviter is offline, a message written before the contact ever opened the app, live messages both ways, delivery to a closed app on reopen, no duplicates, no plaintext in storage, a wrong passphrase refused, removing a contact.

Why the app always asks relays for the last 5 days instead of "what's new since last time": NIP-59 backdates each envelope by a random amount (up to 2 days) so its timestamp does not reveal when it was sent. A "since last seen" cursor would therefore skip messages. Asking for the whole window costs some duplicates, which the app drops by message id.

Check which relays currently accept this kind of envelope:

```bash
npm run probe:relays
```

## License

MIT
