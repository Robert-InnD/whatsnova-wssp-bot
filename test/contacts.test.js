const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('el nombre persiste por contacto, respeta ediciones manuales y llega a la IA', () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wssp-contact-test-'));
  const script = `
    const assert = require('node:assert/strict');
    const store = require('./bot/chatHistory');
    store.saveChatMessage('123', 'user', 'hola');
    store.saveChatMessage('456@lid', 'user', 'hola');
    store.saveContactName('123', 'Anita', 'whatsapp');
    store.saveContactName('123', 'Ana', 'customer');
    store.saveContactName('123', 'Otro perfil', 'whatsapp');
    assert.equal(store.getContact('123').name, 'Ana');
    store.saveContactName('123', 'Ana López', 'manual');
    store.saveContactName('123', 'Cambio automático', 'customer');
    assert.equal(store.getContact('123').name, 'Ana López');
    assert.equal(store.getContact('456@lid'), null);
    assert.equal(store.getConversationSummaries().find(c => c.contact === '123').name, 'Ana López');
    assert.throws(() => store.saveContactName('123', 'x'.repeat(121)));
    const config = require('./bot/config');
    config.loadConfig = () => ({ aiEnabled: true, provider: 'custom', proxyUrl: 'http://localhost:1234/v1', model: 'test', systemPrompt: 'Asistente', autoReplyPrefix: '' });
    let payload;
    global.fetch = async (_url, options) => {
      payload = JSON.parse(options.body);
      return { ok: true, json: async () => ({ choices: [{ message: { content: 'Hola' } }] }) };
    };
    const { getAIReply, getAvailableProxyModels, getAIHealth } = require('./bot/aiService');
    (async () => {
      global.fetch = async () => ({ ok: false, status: 502, text: async () => 'invalidated oauth token for user' });
      await assert.rejects(getAvailableProxyModels(), /servicio rechazó la sesión local/);
      assert.equal(getAIHealth().verified, false);
      assert.match(getAIHealth().error, /sesión local/);
      global.fetch = async (_url, options) => {
        payload = JSON.parse(options.body);
        return { ok: true, json: async () => ({ choices: [{ message: { content: 'Hola' } }] }) };
      };
      assert.equal(await getAIReply('hola', '123'), 'Hola');
      assert.equal(getAIHealth().verified, true);
      assert.equal(getAIHealth().error, null);
      assert.match(payload.messages[0].content, /Ana López/);
      assert.ok(!payload.messages[0].content.includes('Otro perfil'));
      store.saveChatMessage('123', 'user', '¿A qué hora abren?');
      store.saveChatMessage('123', 'user', 'Y la carta');
      store.saveChatMessage('123', 'assistant', 'Aquí está la carta');
      store.saveChatMessage('123', 'assistant', '📎 Carta.pdf');
      await getAIReply('¿A qué hora abren?\\nY la carta', '123', { currentMessages: ['¿A qué hora abren?', 'Y la carta'], afterMedia: true });
      assert.equal(payload.messages.filter(item => item.role === 'user' && item.content === 'Y la carta').length, 1);
      assert.equal(payload.messages.some(item => item.content === '¿A qué hora abren?\\nY la carta'), false);
      assert.match(payload.messages[0].content, /Responde cualquier otra consulta/);
      assert.throws(() => config.validateConfigUpdate({ model: '' }), /Selecciona un modelo/);
    })().catch(error => { console.error(error); process.exitCode = 1; });
  `;
  try {
    execFileSync(process.execPath, ['-e', script], { cwd: path.resolve(__dirname, '..'), env: { ...process.env, WSSP_DATA_DIR: dataDir }, stdio: 'pipe' });
    const verify = `const s = require('./bot/chatHistory'); if (s.getContact('123').name !== 'Ana López') process.exit(1)`;
    execFileSync(process.execPath, ['-e', verify], { cwd: path.resolve(__dirname, '..'), env: { ...process.env, WSSP_DATA_DIR: dataDir }, stdio: 'pipe' });
  } finally { fs.rmSync(dataDir, { recursive: true, force: true }); }
});
