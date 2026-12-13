const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { createMessageHandler } = require('../bot/messageHandler');
const { isTransientAIError } = require('../bot/aiService');

test('pausa de IA por contacto guarda mensajes sin responder y respeta el indicador de escribiendo', async () => {
  const sent = [];
  const saved = [];
  const events = [];
  const contactState = { '51900000001': { ai_paused: true } };

  const client = {
    async sendText(to, text) { sent.push({ to, text }); },
    async startTyping(to) { events.push(`start:${to}`); },
    async stopTyping(to) { events.push(`stop:${to}`); }
  };

  const handler = createMessageHandler({
    getClient: () => client,
    loadConfig: () => ({ aiEnabled: true }),
    getAIReply: async () => 'Respuesta IA',
    saveChatMessage: (contact, role, content, source) => saved.push({ contact, role, content, source }),
    getContact: contact => contactState[contact] || null,
    addLog: () => {},
    batchDelayMs: 0
  });

  await handler({ from: '51900000001@c.us', body: 'Hola, necesito ayuda' });
  assert.equal(sent.length, 0);
  assert.equal(saved.length, 1);
  assert.equal(events.length, 0);

  await handler({ from: '51900000002@c.us', body: 'Hola, ¿atienden hoy?' });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].text, 'Respuesta IA');
  assert.deepEqual(events, ['start:51900000002@c.us', 'stop:51900000002@c.us']);
});

test('mensajes multimedia sin texto se registran y reciben aviso salvo stickers o IA pausada', async () => {
  const sent = [];
  const saved = [];
  const client = { async sendText(to, text) { sent.push({ to, text }); } };

  const handler = createMessageHandler({
    getClient: () => client,
    loadConfig: () => ({ aiEnabled: true }),
    getAIReply: async () => 'No debe llamarse',
    saveChatMessage: (contact, role, content, source) => saved.push({ contact, role, content, source }),
    getContact: contact => contact === '51900000009' ? { ai_paused: true } : null,
    addLog: () => {},
    batchDelayMs: 0
  });

  await handler({ from: '51900000003@c.us', type: 'ptt', body: '' });
  assert.equal(saved.length, 2);
  assert.equal(saved[0].content, '[Nota de voz recibida]');
  assert.equal(sent.length, 1);

  await handler({ from: '51900000003@c.us', type: 'sticker', body: '' });
  assert.equal(saved.length, 3);
  assert.equal(saved[2].content, '[Sticker recibido]');
  assert.equal(sent.length, 1);

  await handler({ from: '51900000009@c.us', type: 'image', body: '', caption: 'Comprobante' });
  assert.equal(saved.length, 4);
  assert.equal(saved[3].content, '[Imagen recibida] Comprobante');
  assert.equal(sent.length, 1);
});

test('isTransientAIError distingue errores temporales de errores de autenticación', () => {
  assert.equal(isTransientAIError(new Error('Error HTTP 429: rate limit')), true);
  assert.equal(isTransientAIError(new Error('Error HTTP 503: unavailable')), true);
  assert.equal(isTransientAIError(new Error('fetch failed')), true);
  assert.equal(isTransientAIError(new Error('Error HTTP 401: Unauthorized')), false);
  assert.equal(isTransientAIError(new Error('Error HTTP 400: Bad Request')), false);
});

test('chatHistory soporta pausa de IA, estado de contacto, backup JSON y filtro por fecha', () => {
  const { execFileSync } = require('node:child_process');
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wssp-improve-'));
  const script = `
    const assert = require('node:assert/strict');
    const store = require(${JSON.stringify(path.resolve(__dirname, '../bot/chatHistory'))});
    store.saveChatMessage('51911112222', 'user', 'Quiero saber el precio de la promoción');
    const paused = store.setContactAiPaused('51911112222', true);
    assert.equal(paused.ai_paused, true);

    const updated = store.setContactStatus('51911112222', 'follow_up');
    assert.equal(updated.status, 'follow_up');
    assert.throws(() => store.setContactStatus('51911112222', 'invalid'));

    const summary = store.getConversationSummaries().find(item => item.contact === '51911112222');
    assert.equal(summary.ai_paused, true);
    assert.equal(summary.status, 'follow_up');

    const futureSearch = store.searchIncomingMessages(['promocion'], { since: '2099-01-01' });
    assert.equal(futureSearch.targets.length, 0);

    const currentSearch = store.searchIncomingMessages(['promocion'], { since: '2020-01-01' });
    assert.equal(currentSearch.targets.length, 1);

    const backup = store.exportBackupData();
    assert.equal(backup.contacts.length, 1);
    assert.equal(backup.messages.length, 1);
    assert.ok(backup.exportedAt);
  `;

  try {
    execFileSync(process.execPath, ['-e', script], {
      env: { ...process.env, WSSP_DATA_DIR: tempDir },
      stdio: 'pipe'
    });
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('formatForWhatsApp convierte negritas Markdown **texto** y encabezados a formato WhatsApp', () => {
  const { formatForWhatsApp } = require('../bot/aiService');
  assert.equal(formatForWhatsApp('### Horarios\nAtendemos **lunes a sábado** con __descuento__.'), '*Horarios*\nAtendemos *lunes a sábado* con _descuento_.');
  assert.equal(formatForWhatsApp('Precio: *S/ 200* normal'), 'Precio: *S/ 200* normal');
});
