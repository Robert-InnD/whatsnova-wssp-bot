const assert = require('node:assert/strict');
const test = require('node:test');

const { createCallHandler } = require('../bot/callHandler');
const { validateConfigUpdate } = require('../bot/config');

test('validateConfigUpdate valida ajustes de llamadas', () => {
  assert.deepEqual(
    validateConfigUpdate({ autoRejectCalls: true, autoReplyOnCall: false, callReplyMessage: 'Escríbeme.' }),
    { autoRejectCalls: true, autoReplyOnCall: false, callReplyMessage: 'Escríbeme.' }
  );
  assert.throws(() => validateConfigUpdate({ autoRejectCalls: 'si' }));
});

test('createCallHandler registra llamadas, rechaza si está activado y responde por mensaje', async () => {
  const rejected = [];
  const sent = [];
  const saved = [];
  const client = {
    async rejectCall(id) { rejected.push(id); },
    async sendText(to, text) { sent.push({ to, text }); }
  };

  const handler = createCallHandler({
    getClient: () => client,
    loadConfig: () => ({
      autoRejectCalls: true,
      autoReplyOnCall: true,
      callReplyMessage: 'No puedo atender llamadas ahora.'
    }),
    saveChatMessage: (contact, role, content, source, media) => saved.push({ contact, role, content, source, media }),
    addLog: () => {}
  });

  await handler({ id: 'call-1', peerJid: '51900000010@c.us', isVideo: false });
  assert.deepEqual(rejected, ['call-1']);
  assert.equal(saved[0].media.type, 'call');
  assert.equal(saved[0].content, '[Llamada entrante] (rechazada automáticamente)');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].text, 'No puedo atender llamadas ahora.');

  await handler({ id: 'call-2', peerJid: '51900000010@c.us', isVideo: true });
  assert.deepEqual(rejected, ['call-1', 'call-2']);
  assert.equal(saved[2].media.type, 'videocall');
});

test('createCallHandler ignora llamadas grupales y respeta autoRejectCalls=false', async () => {
  const rejected = [];
  const sent = [];
  const saved = [];
  const handler = createCallHandler({
    getClient: () => ({
      async rejectCall(id) { rejected.push(id); },
      async sendText(to, text) { sent.push({ to, text }); }
    }),
    loadConfig: () => ({ autoRejectCalls: false, autoReplyOnCall: false, callReplyMessage: 'Hola' }),
    saveChatMessage: (contact, role, content, source, media) => saved.push({ contact, role, content, source, media }),
    addLog: () => {}
  });

  await handler({ id: 'g-1', peerJid: '123@g.us', isGroup: true });
  assert.equal(saved.length, 0);

  await handler({ id: 'call-3', peerJid: '51900000020@c.us', isVideo: false });
  assert.equal(rejected.length, 0);
  assert.equal(sent.length, 0);
  assert.equal(saved.length, 1);
});
