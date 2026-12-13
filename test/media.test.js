const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chooseMedia, sendLibraryAsset } = require('../bot/mediaService');
const { createMessageHandler } = require('../bot/messageHandler');

const pdf = { id: 1, original_name: 'Carta Ejemplo.pdf', stored_name: 'carta.pdf', mime_type: 'application/pdf' };
const photo = { id: 2, original_name: 'Foto local.jpg', stored_name: 'local.jpg', mime_type: 'image/jpeg' };
const photo2 = { id: 3, original_name: 'Foto entrada.jpg', stored_name: 'entrada.jpg', mime_type: 'image/jpeg' };

test('reconoce solicitudes de biblioteca y evita enviar archivos no relacionados', () => {
  assert.equal(chooseMedia('Envíame la carta por favor', [pdf, photo]).asset.id, 1);
  assert.equal(chooseMedia('Quiero ver el catálogo', [pdf, photo]).asset.id, 1);
  assert.equal(chooseMedia('¿Me puedes mandar un PDF?', [pdf, photo]).asset.id, 1);
  assert.equal(chooseMedia('y la carta?\\', [pdf, photo]).asset.id, 1);
  assert.equal(chooseMedia('Un PDF?\\', [pdf, photo]).asset.id, 1);
  assert.equal(chooseMedia('¿La carta en PDF?', [pdf, photo]).asset.id, 1);
  assert.equal(chooseMedia('Un PDF?', [{ ...pdf, id: 8, mime_type: 'application/msword' }, pdf]).asset.id, 1);
  assert.equal(chooseMedia('Mándame una foto del local', [pdf, photo, photo2]).asset.id, 2);
  assert.equal(chooseMedia('Envíame una foto', [pdf]).kind, 'not_found');
  assert.equal(chooseMedia('Envíame una foto', [photo, photo2]).kind, 'clarify');
  assert.equal(chooseMedia('tienes fotos de alumnos', [photo]).kind, 'not_found');
  assert.equal(chooseMedia('Te envío una foto', [photo]), null);
  assert.equal(chooseMedia('¿Cuál es el horario?', [pdf, photo]), null);
  assert.equal(chooseMedia('¿Cuánto cuesta la carta?', [pdf, photo]), null);
});

test('envía el archivo real de la biblioteca y rechaza rutas fuera de ella', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wssp-media-test-'));
  try {
    fs.writeFileSync(path.join(dir, 'carta.pdf'), 'contenido de prueba');
    let sent;
    const client = { sendFile: async (...args) => { sent = args; } };
    assert.equal(await sendLibraryAsset(client, '123@c.us', pdf, dir, 'Aquí está'), 'Carta Ejemplo.pdf');
    assert.equal(sent[0], '123@c.us');
    assert.equal(fs.readFileSync(sent[1], 'utf8'), 'contenido de prueba');
    assert.equal(sent[2].filename, 'Carta Ejemplo.pdf');
    assert.equal(sent[2].caption, 'Aquí está');
    await assert.rejects(sendLibraryAsset(client, '123@c.us', { ...pdf, stored_name: '../fuera.pdf' }, dir));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('el bot envía la coincidencia, pregunta si hay varias y acepta la selección', async () => {
  const texts = [], files = [], saved = [];
  let aiCalls = 0;
  const onMessage = createMessageHandler({
    batchDelayMs: 0,
    getClient: () => ({ sendText: async (_to, text) => texts.push(text) }),
    loadConfig: () => ({ aiEnabled: true }),
    getAIReply: async () => { aiCalls++; return 'respuesta'; },
    saveChatMessage: (...item) => saved.push(item), addLog: () => {},
    getMediaAssets: () => [pdf, photo, photo2], chooseMedia,
    sendMedia: async (_client, to, asset) => { files.push({ to, id: asset.id }); return asset.original_name; }
  });
  const msg = body => ({ from: '123@c.us', body });
  await onMessage(msg('Envíame una foto'));
  assert.match(texts[0], /Cuál/);
  assert.equal(files.length, 0);
  await onMessage(msg('La foto del local'));
  assert.deepEqual(files, [{ to: '123@c.us', id: 2 }]);
  assert.ok(saved.some(item => item[2] === '📎 Foto local.jpg'));
  assert.match(texts[1], /aquí te envío/);
  assert.equal(texts[2], 'respuesta');
  assert.equal(aiCalls, 1);
  await onMessage(msg('¿Cuál es el horario?'));
  assert.equal(aiCalls, 2);
});

test('no envía archivos cuando las respuestas automáticas están pausadas', async () => {
  let sent = false;
  const onMessage = createMessageHandler({
    batchDelayMs: 0, getClient: () => ({}), loadConfig: () => ({ aiEnabled: false }),
    getAIReply: async () => '', saveChatMessage: () => {}, addLog: () => {},
    getMediaAssets: () => [pdf], chooseMedia, sendMedia: async () => { sent = true; } });
  await onMessage({ from: '123@c.us', body: 'Envíame la carta' });
  assert.equal(sent, false);
});


test('agrupa una solicitud dividida y envía saludo, archivo y respuesta a otra pregunta', async () => {
  const events = [];
  const onMessage = createMessageHandler({ batchDelayMs: 25,
    getClient: () => ({ sendText: async (_to, text) => events.push(['texto', text]) }),
    loadConfig: () => ({ aiEnabled: true }), saveChatMessage: () => {}, addLog: () => {},
    getMediaAssets: () => [pdf, photo], chooseMedia,
    sendMedia: async (_client, _to, asset) => { events.push(['archivo', asset.id]); return asset.original_name; },
    getAIReply: async (body, _contact, options) => {
      assert.equal(body, 'Hola, ¿a qué hora abren?\nY la carta');
      assert.equal(options.afterMedia, true);
      return 'Abrimos a las 9. ¿Te ayudo con algo más?';
    }
  });
  await Promise.all([onMessage({ from: '123@c.us', body: 'Hola, ¿a qué hora abren?' }),
    onMessage({ from: '123@c.us', body: 'Y la carta' })]);
  assert.deepEqual(events, [['texto', 'Claro, aquí te envío Carta Ejemplo.pdf.'], ['archivo', 1],
    ['texto', 'Abrimos a las 9. ¿Te ayudo con algo más?']]);
});


test('envía varios archivos pedidos por separado y usa una despedida si falla la IA', async () => {
  const events = [];
  const onMessage = createMessageHandler({ batchDelayMs: 20,
    getClient: () => ({ sendText: async (_to, text) => events.push(['texto', text]) }),
    loadConfig: () => ({ aiEnabled: true }), saveChatMessage: () => {}, addLog: () => {},
    getMediaAssets: () => [pdf, photo], chooseMedia,
    sendMedia: async (_client, _to, asset) => { events.push(['archivo', asset.id]); return asset.original_name; },
    getAIReply: async () => { throw new Error('IA no disponible'); }
  });
  await Promise.all([onMessage({ from: '123@c.us', body: 'Envíame la carta' }),
    onMessage({ from: '123@c.us', body: 'y la foto del local' })]);
  assert.deepEqual(events, [['texto', 'Claro, aquí te envío Carta Ejemplo.pdf.'], ['archivo', 1],
    ['texto', 'Claro, aquí te envío Foto local.jpg.'], ['archivo', 2], ['texto', '¿Necesitas ayuda con algo más?']]);
});
