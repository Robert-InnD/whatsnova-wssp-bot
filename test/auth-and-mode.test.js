const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { validateConfigUpdate } = require('../bot/config');

test('validateConfigUpdate valida operationMode ai_bot y crm', () => {
  assert.deepEqual(validateConfigUpdate({ operationMode: 'ai_bot' }), { operationMode: 'ai_bot' });
  assert.deepEqual(validateConfigUpdate({ operationMode: 'crm' }), { operationMode: 'crm' });
  assert.throws(() => validateConfigUpdate({ operationMode: 'invalid' }));
});

test('auth gestiona admin inicial, roles, bloqueo por intentos, sesiones y auditoría', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wssp-auth-'));
  const authPath = path.resolve(__dirname, '../bot/auth');
  const script = `
    const assert = require('node:assert/strict');
    const auth = require(${JSON.stringify(authPath)});

    assert.equal(auth.hasAnyUsers(), false);
    const admin = auth.setupInitialAdmin({ username: 'admin', displayName: 'Admin', password: 'Password123!' });
    assert.equal(admin.role, 'admin');
    assert.equal(auth.hasAnyUsers(), true);
    assert.throws(() => auth.setupInitialAdmin({ username: 'admin2', password: 'Password123!' }));

    // No se puede desactivar o degradar al último admin activo
    assert.throws(() => auth.updateUser(admin.id, { role: 'agent' }, admin));
    assert.throws(() => auth.updateUser(admin.id, { active: false }, admin));

    // Crear agente y usuario de solo lectura
    const agent = auth.createUser({ username: 'agente1', displayName: 'Agente', password: 'Password123!', role: 'agent' }, admin);
    const viewer = auth.createUser({ username: 'lector1', displayName: 'Lector', password: 'Password123!', role: 'viewer' }, admin);
    assert.equal(agent.role, 'agent');
    assert.equal(viewer.role, 'viewer');

    // Login correcto y sesión válida
    const login = auth.authenticate('agente1', 'Password123!');
    assert.equal(auth.getSessionUser(login.token).username, 'agente1');

    // Revocar sesión
    auth.revokeSession(login.token);
    assert.equal(auth.getSessionUser(login.token), null);

    // Bloqueo tras 5 intentos fallidos
    for (let i = 0; i < 4; i++) {
      assert.throws(() => auth.authenticate('lector1', 'WrongPass!'), /Credenciales inválidas/);
    }
    assert.throws(() => auth.authenticate('lector1', 'WrongPass!'), /bloqueada/);
    assert.throws(() => auth.authenticate('lector1', 'Password123!'), /bloqueada/);

    // Desactivar usuario invalida su sesión
    const s2 = auth.authenticate('agente1', 'Password123!');
    auth.updateUser(agent.id, { active: false }, admin);
    assert.equal(auth.getSessionUser(s2.token), null);

    assert.ok(auth.getAuditLog(20).length >= 6);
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
