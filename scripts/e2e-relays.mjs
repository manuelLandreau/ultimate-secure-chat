import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const URL = process.argv[2] ?? 'http://localhost:4179/ultimate-secure-chat/';
const PASS = 'correct horse battery';
const launch = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' };
const browser = await chromium.launch({ ...launch, headless: true });
const step = (s) => console.log(`- ${s}`);

async function profile(name) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await open(ctx);
  await page.getByPlaceholder('Display name').fill(name);
  await page.getByPlaceholder('Passphrase (10').fill(PASS);
  await page.getByPlaceholder('Confirm passphrase').fill(PASS);
  await page.locator('button[type=submit]').click();
  await page.waitForURL(/#\/chat/);
  return { ctx, page };
}

async function open(ctx) {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.goto(URL);
  return page;
}

async function unlock(ctx, pass = PASS) {
  const page = await open(ctx);
  await page.getByPlaceholder('Vault passphrase').fill(pass);
  await page.locator('button[type=submit]').click();
  return page;
}

const bubbles = (page, text) => page.locator('section .whitespace-pre-wrap', { hasText: text });
const openChat = async (page, name) => {
  if (await page.getByPlaceholder('Type a message').isVisible()) return;
  await page.locator('aside button', { hasText: name }).click();
};
const say = async (page, text) => {
  await page.getByPlaceholder('Type a message').fill(text);
  await page.getByRole('button', { name: 'Send' }).click();
  await page.getByLabel('Sent').last().waitFor({ timeout: 15000 });
};

const alice = await profile('Alice');
const bob = await profile('Bob');

step('Alice creates an invitation, then closes the app');
await alice.page.goto(URL + '#/connect');
await alice.page.getByText('Invite someone').click();
const code = await alice.page.locator('textarea[readonly]').inputValue();
if (process.env.SHOTS) await alice.page.screenshot({ path: `${process.env.SHOTS}/invite.png`, fullPage: true });
assert.match(code, /^USC2:[A-Za-z0-9_-]+\.$/);
step(`code is ${code.length} chars`);
await alice.page.close();

step('Bob pastes the code the way a messenger mangles it and writes before Alice is back');
await bob.page.goto(URL + '#/connect');
await bob.page.getByText('Someone invited me').click();
await bob.page.getByPlaceholder('USC2:').fill(
  `Add me on Ultimate Secure Chat (${URL}). Open it and paste this invitation:\n\n${code.slice(0, 40)}\n${code.slice(40)}\nà plus`,
);
await bob.page.getByText('Valid invitation').waitFor();
if (process.env.SHOTS) await bob.page.screenshot({ path: `${process.env.SHOTS}/join.png`, fullPage: true });
await bob.page.getByRole('button', { name: 'Add Alice' }).click();
await bob.page.waitForURL(/#\/chat/);
await say(bob.page, 'message sent while Alice was offline');

step('Alice reopens and unlocks: Bob and his message must be there');
alice.page = await unlock(alice.ctx);
await alice.page.locator('aside button', { hasText: 'Bob' }).waitFor({ timeout: 30000 });
await openChat(alice.page, 'Bob');
await bubbles(alice.page, 'message sent while Alice was offline').waitFor({ timeout: 30000 });

const sn = async (p) => (await p.locator('code').first().textContent()).trim();
assert.equal(await sn(alice.page), await sn(bob.page), 'safety numbers differ');
step(`safety number matches on both sides: ${await sn(alice.page)}`);

step('relay badge reports live connections');
await alice.page.getByText(/^[1-9]\/\d relays$/).waitFor({ timeout: 15000 });

step('live exchange both ways');
await say(alice.page, 'hello Bob, live');
await bubbles(bob.page, 'hello Bob, live').waitFor({ timeout: 30000 });
await say(bob.page, 'hello Alice, live');
await bubbles(alice.page, 'hello Alice, live').waitFor({ timeout: 30000 });

step('Bob closes the app, Alice writes, Bob reopens and gets it');
await bob.page.close();
await say(alice.page, 'written while Bob was away');
bob.page = await unlock(bob.ctx);
await openChat(bob.page, 'Alice');
await bubbles(bob.page, 'written while Bob was away').waitFor({ timeout: 30000 });

step('Bob loses the network (phone asleep, tunnel…), comes back, still receives live messages');
await bob.ctx.setOffline(true);
await bob.page.getByText(/^0\/\d relays$/).waitFor({ timeout: 60000 });
await bob.ctx.setOffline(false);
await bob.page.getByText(/^[1-9]\/\d relays$/).waitFor({ timeout: 60000 });
await say(alice.page, 'after the network came back');
await bubbles(bob.page, 'after the network came back').waitFor({ timeout: 30000 });

step('each message appears exactly once (several relays deliver the same event)');
await new Promise((r) => setTimeout(r, 3000));
for (const [p, t] of [
  [alice.page, 'message sent while Alice was offline'],
  [alice.page, 'hello Alice, live'],
  [bob.page, 'hello Bob, live'],
  [bob.page, 'written while Bob was away'],
  [bob.page, 'after the network came back'],
]) {
  assert.equal(await bubbles(p, t).count(), 1, `duplicate or missing: ${t}`);
}

step('nothing readable at rest: the vault in localStorage holds no plaintext');
const storage = await bob.page.evaluate(() => JSON.stringify(localStorage));
assert.ok(storage.includes('usc.vault.v2') && storage.length > 1000, 'vault missing: the leak check would prove nothing');
for (const leak of ['written while Bob was away', 'Alice', code.slice(5, 30)]) {
  assert.ok(!storage.includes(leak), `plaintext found in localStorage: ${leak}`);
}

step('a wrong passphrase does not open the vault');
const intruder = await unlock(bob.ctx, 'wrong passphrase!!');
await intruder.getByText('Wrong passphrase').waitFor({ timeout: 15000 });

step('removing a contact clears it from the list');
bob.page = await unlock(bob.ctx);
await openChat(bob.page, 'Alice');
bob.page.once('dialog', (d) => d.accept());
await bob.page.getByRole('button', { name: 'Remove contact' }).click();
await bob.page.getByText('No contacts yet.').waitFor({ timeout: 10000 });

if (process.env.SHOTS) {
  await alice.page.screenshot({ path: `${process.env.SHOTS}/chat.png` });
  await bob.page.screenshot({ path: `${process.env.SHOTS}/chat-bob.png` });
}
console.log('\nALL CHECKS PASSED');
await browser.close();
