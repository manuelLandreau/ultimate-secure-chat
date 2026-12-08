import { generateSecretKey, getPublicKey, finalizeEvent } from 'nostr-tools/pure';
import { createRumor, createSeal } from 'nostr-tools/nip59';
import { encrypt, getConversationKey } from 'nostr-tools/nip44';

const RELAYS = process.argv.slice(2).length
  ? process.argv.slice(2)
  : [
      'wss://relay.damus.io',
      'wss://nos.lol',
      'wss://relay.primal.net',
      'wss://nostr.mom',
      'wss://offchain.pub',
      'wss://relay.snort.social',
      'wss://relay.0xchat.com',
      'wss://nostr.oxtr.dev',
      'wss://relay.nostr.net',
      'wss://nostr-pub.wellorder.net',
    ];

function makeWrap(recipientPub) {
  const sender = generateSecretKey();
  const rumor = createRumor({ kind: 14, content: 'x'.repeat(3000), tags: [] }, sender);
  const seal = createSeal(rumor, sender, recipientPub);
  const wrapKey = generateSecretKey();
  return finalizeEvent(
    {
      kind: 1059,
      content: encrypt(JSON.stringify(seal), getConversationKey(wrapKey, recipientPub)),
      created_at: Math.floor(Date.now() / 1000) - Math.floor(Math.random() * 172800),
      tags: [
        ['p', recipientPub],
        ['expiration', String(Math.floor(Date.now() / 1000) + 3600)],
      ],
    },
    wrapKey,
  );
}

function probe(url) {
  return new Promise((resolve) => {
    const recipientPub = getPublicKey(generateSecretKey());
    const ev = makeWrap(recipientPub);
    const t0 = Date.now();
    const out = { url, publish: '?', read: '?', ms: 0 };
    let ws;
    const done = () => {
      out.ms = Date.now() - t0;
      try { ws.close(); } catch {}
      resolve(out);
    };
    const timer = setTimeout(done, 10000);
    try {
      ws = new WebSocket(url);
    } catch (e) {
      out.publish = 'connect error';
      clearTimeout(timer);
      return resolve(out);
    }
    ws.onerror = () => { out.publish = out.publish === '?' ? 'ws error' : out.publish; };
    ws.onopen = () => ws.send(JSON.stringify(['EVENT', ev]));
    ws.onmessage = (m) => {
      const msg = JSON.parse(m.data);
      if (msg[0] === 'OK') {
        out.publish = msg[2] ? 'ok' : `rejected: ${msg[3]}`;
        if (!msg[2]) { clearTimeout(timer); return done(); }
        ws.send(JSON.stringify(['REQ', 's', { kinds: [1059], '#p': [recipientPub], since: ev.created_at - 10 }]));
      } else if (msg[0] === 'EVENT' && msg[2].id === ev.id) {
        out.read = 'ok';
      } else if (msg[0] === 'EOSE') {
        if (out.read === '?') out.read = 'missing';
        clearTimeout(timer);
        done();
      } else if (msg[0] === 'AUTH') {
        out.publish = 'wants AUTH';
      } else if (msg[0] === 'CLOSED' || msg[0] === 'NOTICE') {
        out.read = `${msg[0]}: ${msg[msg.length - 1]}`;
      }
    };
  });
}

const results = await Promise.all(RELAYS.map(probe));
for (const r of results) console.log(r.url.padEnd(36), 'publish:', r.publish.padEnd(30), 'read:', r.read, `${r.ms}ms`);
