const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { startOAuthProxy, stopOAuthProxy, syncOAuthCredentials } = require('../bot/oauthProxy');

test('proxy aísla el token y no modifica ni copia el refresh token de Codex', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'wssp-test-home-'));
  const previous = process.env.CHATGPT_LOCAL_HOME;
  const access = `header.${Buffer.from(JSON.stringify({exp: Math.floor(Date.now()/1000)+3600})).toString('base64url')}.signature`;
  const original = JSON.stringify({ auth_mode: 'chatgpt', tokens: { access_token: access, refresh_token: 'secreto', account_id: 'cuenta' } });
  fs.writeFileSync(path.join(home, 'auth.json'), original);
  process.env.CHATGPT_LOCAL_HOME = home;
  const before = new Set(fs.readdirSync(os.tmpdir()).filter(name => name.startsWith('wssp-bot-auth-')));
  let isolatedDir;
  try {
    const firstProxy = await startOAuthProxy('http://127.0.0.1:0/v1');
    isolatedDir = fs.readdirSync(os.tmpdir()).filter(name => name.startsWith('wssp-bot-auth-') && !before.has(name));
    assert.equal(isolatedDir.length, 1);
    const copyPath = path.join(os.tmpdir(), isolatedDir[0], 'auth.json');
    const copy = JSON.parse(fs.readFileSync(copyPath, 'utf8'));
    assert.equal(copy.tokens.access_token, access);
    assert.equal(copy.tokens.refresh_token, undefined);
    syncOAuthCredentials();
    assert.equal(fs.readFileSync(path.join(home, 'auth.json'), 'utf8'), original);
    assert.equal(await startOAuthProxy('http://127.0.0.1:0/v1'), firstProxy);
    const renewedAccess = `header.${Buffer.from(JSON.stringify({exp: Math.floor(Date.now()/1000)+7200, version: 2})).toString('base64url')}.signature`;
    const renewed = JSON.stringify({ auth_mode: 'chatgpt', tokens: { access_token: renewedAccess, refresh_token: 'secreto-nuevo', account_id: 'cuenta' } });
    fs.writeFileSync(path.join(home, 'auth.json'), renewed);
    const nextProxy = await startOAuthProxy('http://127.0.0.1:0/v1');
    assert.notEqual(nextProxy, firstProxy, 'el proxy debe recargar la sesión renovada');
    assert.equal(fs.existsSync(copyPath), false);
    assert.equal(fs.readFileSync(path.join(home, 'auth.json'), 'utf8'), renewed);
    await stopOAuthProxy();
    assert.equal(fs.existsSync(copyPath), false);
  } finally {
    await stopOAuthProxy();
    if (previous === undefined) delete process.env.CHATGPT_LOCAL_HOME; else process.env.CHATGPT_LOCAL_HOME = previous;
    fs.rmSync(home, { recursive: true, force: true });
  }
});
