const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('búsqueda local y envío revisado preservan destinatarios, límites e idempotencia', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'whatsnova-admin-test-'));
  const script = `
    const assert = require('node:assert/strict');
    const crypto = require('node:crypto');
    const store = require('./bot/chatHistory');
    const { createAdminService, localIntent } = require('./bot/adminService');
    store.saveChatMessage('111', 'user', '¿Tienen alguna promoción?');
    store.saveChatMessage('222@lid', 'user', '¿Hay descuentos esta semana?');
    store.saveChatMessage('333', 'user', '¿Cuál es el horario?');
    store.saveChatMessage('444', 'assistant', 'Tenemos una promoción');
    store.saveContactName('111', 'Ana', 'manual');
    let sent = [];
    const svc = createAdminService({ repository: store, delayMs: 0, getWhatsAppState: () => ({ connected: true, clientReady: true }),
      sendMessage: async (contact, message) => { sent.push({contact, message}); if (contact === '222@lid') throw Error('send failed'); },
      interpret: async () => ({action: 'help'}) });
    (async () => {
      const found = await svc.chat('Revisa todos los chats y dime los que preguntaron por alguna promoción');
      assert.equal(found.search.scanned, 3);
      assert.deepEqual(found.search.targets.map(t => t.contact).sort(), ['111', '222@lid']);
      assert.match(found.reply, /coincidencias/);
      assert.equal(sent.length, 0);
      const draft = await svc.chat('Ahora envíales que Tenemos una nueva oferta');
      assert.equal(draft.draft, 'Tenemos una nueva oferta');
      assert.equal(sent.length, 0);
      assert.equal(localIntent('Envíales: Hola clientes').text, 'Hola clientes');
      const args = { requestId: crypto.randomUUID(), searchId: found.search.id, contacts: ['111', '222@lid'], message: 'Tenemos una nueva oferta' };
      assert.throws(() => svc.startJob(args), /confirmar/);
      assert.throws(() => svc.startJob({ ...args, confirmed: true, contacts: ['333'] }), /destinatarios/);
      assert.throws(() => svc.startJob({ ...args, confirmed: true, contacts: Array.from({length: 21}, (_, i) => String(i)) }), /20/);
      const started = svc.startJob({ ...args, confirmed: true });
      assert.equal(started.status, 'running');
      for (let i = 0; i < 100 && svc.getJob(args.requestId).status === 'running'; i++) await new Promise(resolve => setTimeout(resolve, 5));
      const job = svc.getJob(args.requestId);
      assert.equal(job.status, 'finished');
      assert.deepEqual(job.targets.map(t => t.status), ['sent', 'uncertain']);
      assert.equal(sent.length, 2);
      assert.equal(svc.startJob({ ...args, confirmed: true }).id, args.requestId);
      assert.equal(sent.length, 2);
      assert.throws(() => svc.startJob({ ...args, requestId: crypto.randomUUID(), confirmed: true, contacts: ['111'] }), /ya contactados/);
      const current = svc.snapshot();
      assert.ok(current.search.targets.find(t => t.contact === '111').sent_at);
      assert.equal(current.search.targets.find(t => t.contact === '222@lid').sent_at, null);
      assert.match(current.messages.at(-1).content, /1 confirmado/);
    })().catch(e => { console.error(e); process.exitCode = 1; });
  `;
  try { execFileSync(process.execPath, ['-e', script], { cwd: path.resolve(__dirname, '..'), env: { ...process.env, WSSP_DATA_DIR: dir }, stdio: 'pipe' }); }
  catch (error) { throw new Error(error.stderr?.toString() || error.message); }
  finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
