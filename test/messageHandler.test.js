const test = require('node:test');
const assert = require('node:assert/strict');
const { createMessageHandler, historyContact, introducedName } = require('../bot/messageHandler');

function setup(enabled = true, getAIReply = async text => `respuesta ${text}`) {
  const sent = [], saved = [];
  const onMessage = createMessageHandler({
    batchDelayMs: 0,
    getClient: () => ({ sendText: async (to, body) => sent.push({ to, body }) }),
    loadConfig: () => ({ aiEnabled: enabled }), getAIReply,
    saveChatMessage: (...args) => saved.push(args), addLog: () => {}
  });
  return { onMessage, sent, saved };
}
const message = body => ({ from: '51999999999@c.us', body });

test('desactivar respuestas conserva mensajes sin enviar respuestas', async () => {
  const { onMessage, sent, saved } = setup(false);
  await onMessage(message('hola'));
  assert.deepEqual(sent, []);
  assert.deepEqual(saved, [['51999999999', 'user', 'hola', 'whatsapp']]);
});

test('mensajes consecutivos del mismo contacto se procesan en orden', async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const { onMessage, sent, saved } = setup(true, async text => {
    if (text === 'primero') await gate;
    return `respuesta ${text}`;
  });
  const first = onMessage(message('primero'));
  const second = onMessage(message('segundo'));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(saved.length, 1);
  release();
  await Promise.all([first, second]);
  assert.deepEqual(sent.map(item => item.body), ['respuesta primero', 'respuesta segundo']);
  assert.deepEqual(saved.map(item => item[2]), ['primero', 'respuesta primero', 'segundo', 'respuesta segundo']);
});

test('se preservan identificadores y se normalizan los números para el historial', () => {
  assert.equal(historyContact('51999999999@c.us'), '51999999999');
  assert.equal(historyContact('12345@lid'), '12345@lid');
});


test('reconoce presentaciones explícitas sin guardar frases como nombres', () => {
  assert.equal(introducedName('Hola, me llamo Ana María.'), 'Ana María');
  assert.equal(introducedName('Mi nombre es juan'), 'juan');
  assert.equal(introducedName('Me llamo Ana y quiero consultar'), '');
  assert.equal(introducedName('Cuánto cuesta'), '');
});

test('toma el nombre de WhatsApp y la presentación del cliente', async () => {
  const names = [];
  const onMessage = createMessageHandler({
    batchDelayMs: 0,
    getClient: () => ({}), loadConfig: () => ({ aiEnabled: false }),
    getAIReply: async () => '', saveChatMessage: () => {},
    saveContactName: (...args) => names.push(args), addLog: () => {}
  });
  await onMessage({ ...message('Me llamo Ana'), sender: { pushname: 'Anita' } });
  assert.deepEqual(names, [['51999999999', 'Anita', 'whatsapp'], ['51999999999', 'Ana', 'customer']]);
});


test('agrupa mensajes cercanos sin mezclar contactos y divide respuestas en párrafos', async () => {
  const saved = [], sent = [], calls = [];
  const onMessage = createMessageHandler({
    batchDelayMs: 25, maxBatchWaitMs: 100,
    getClient: () => ({ sendText: async (to, text) => sent.push({ to, text }) }),
    loadConfig: () => ({ aiEnabled: true }),
    getAIReply: async (text, contact, options) => { calls.push({ text, contact, parts: options.currentMessages }); return 'Primera respuesta.\n\nSegunda respuesta.'; },
    saveChatMessage: (...args) => saved.push(args), addLog: () => {}
  });
  const tasks = [onMessage(message('Hola')), onMessage(message('quisiera información')),
    onMessage({ from: 'otro@lid', body: 'Una pregunta' })];
  await Promise.all(tasks);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls.find(item => item.contact === '51999999999'),
    { contact: '51999999999', text: 'Hola\nquisiera información', parts: ['Hola', 'quisiera información'] });
  assert.deepEqual(saved.filter(item => item[0] === '51999999999' && item[1] === 'user').map(item => item[2]), ['Hola', 'quisiera información']);
  assert.deepEqual(sent.filter(item => item.to === '51999999999@c.us').map(item => item.text), ['Primera respuesta.', 'Segunda respuesta.']);
});

test('al detener el bot se procesan los mensajes que están esperando', async () => {
  const saved = [];
  const onMessage = createMessageHandler({ batchDelayMs: 5000, getClient: () => ({}),
    loadConfig: () => ({ aiEnabled: false }), getAIReply: async () => '',
    saveChatMessage: (...args) => saved.push(args), addLog: () => {} });
  const received = onMessage(message('Pendiente'));
  await onMessage.flush();
  await received;
  assert.equal(saved[0][2], 'Pendiente');
});

test('guarda el mensaje recibido aunque WhatsApp se desconecte mientras espera', async () => {
  const saved = [];
  const onMessage = createMessageHandler({ batchDelayMs: 0, getClient: () => null,
    loadConfig: () => ({ aiEnabled: true }), getAIReply: async () => '',
    saveChatMessage: (...args) => saved.push(args), addLog: () => {} });
  await onMessage(message('Hola'));
  assert.deepEqual(saved, [['51999999999', 'user', 'Hola', 'whatsapp']]);
});
