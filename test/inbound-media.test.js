const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { saveInboundMedia, sanitizeFilename } = require('../bot/inboundMedia');
const { createMessageHandler } = require('../bot/messageHandler');

test('saveInboundMedia descarga y guarda archivos multimedia con extensión segura', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wssp-inbound-'));
  try {
    const mockClient = {
      async decryptFile() {
        return Buffer.from('fake-pdf-content');
      }
    };
    const result = await saveInboundMedia(mockClient, {
      type: 'document',
      mimetype: 'application/pdf',
      filename: '../contrato:final.pdf'
    }, tempDir);

    assert.ok(result.url.startsWith('/inbound/'));
    assert.ok(result.url.endsWith('.pdf'));
    assert.equal(result.type, 'document');
    assert.equal(result.name, sanitizeFilename('../contrato:final.pdf'));
    assert.equal(fs.readdirSync(tempDir).length, 1);

    // Ignorar tipos no multimedia
    const ignored = await saveInboundMedia(mockClient, { type: 'chat' }, tempDir);
    assert.equal(ignored, null);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('messageHandler guarda metadata multimedia descargada y envía aviso específico por tipo', async () => {
  const saved = [];
  const sent = [];
  const client = { async sendText(to, text) { sent.push({ to, text }); } };
  const handler = createMessageHandler({
    getClient: () => client,
    loadConfig: () => ({ aiEnabled: true }),
    getAIReply: async () => 'No debe llamarse',
    downloadMedia: async (_c, msg) => ({
      url: '/inbound/demo.pdf',
      type: msg.type,
      name: 'comprobante.pdf',
      mime: 'application/pdf'
    }),
    saveChatMessage: (contact, role, content, source, media) => saved.push({ contact, role, content, source, media }),
    addLog: () => {},
    batchDelayMs: 0
  });

  await handler({ from: '51900000055@c.us', type: 'document', body: '' });
  assert.equal(saved[0].media.url, '/inbound/demo.pdf');
  assert.equal(saved[0].content, '[Documento recibido] comprobante.pdf');
  assert.ok(sent[0].text.includes('comprobante.pdf'));
});

test('messageHandler detecta miniaturas JPEG base64 de WPPConnect y no guarda texto basura', async () => {
  const saved = [];
  const fakeThumb = '/9j/' + 'A'.repeat(120);
  const handler = createMessageHandler({
    getClient: () => ({ async sendText() {} }),
    loadConfig: () => ({ aiEnabled: false }),
    getAIReply: async () => 'No debe llamarse',
    downloadMedia: async () => ({
      url: '/inbound/foto.jpg',
      type: 'image',
      name: 'foto.jpg',
      mime: 'image/jpeg'
    }),
    saveChatMessage: (contact, role, content, source, media) => saved.push({ contact, role, content, source, media }),
    addLog: () => {},
    batchDelayMs: 0
  });

  await handler({ from: '51900000077@c.us', type: 'image', body: fakeThumb, caption: 'Mi foto' });
  assert.equal(saved.length, 1);
  assert.equal(saved[0].content, '[Imagen recibida] Mi foto');
  assert.equal(saved[0].media.url, '/inbound/foto.jpg');
});

test('saveInboundMedia usa downloadMedia como fallback cuando decryptFile falla en stickers', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wssp-sticker-'));
  try {
    const fakeWebp = Buffer.from('RIFFxxxxWEBPVP8 ').toString('base64');
    const mockClient = {
      async decryptFile() {
        throw new Error('Error trying to download the file.');
      },
      async downloadMedia() {
        return `data:image/webp;base64,${fakeWebp}`;
      }
    };
    const result = await saveInboundMedia(mockClient, { type: 'sticker', mimetype: 'image/webp' }, tempDir);
    assert.ok(result.url.endsWith('.webp'));
    assert.equal(result.type, 'sticker');
    assert.equal(result.mime, 'image/webp');
    assert.equal(fs.readdirSync(tempDir).length, 1);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
