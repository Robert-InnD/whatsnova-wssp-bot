const crypto = require('crypto');
const { getDatabase } = require('./chatHistory');

const USER_ROLES = ['admin', 'agent', 'viewer'];
const ROLE_LABELS = {
  admin: 'Administrador',
  agent: 'Agente',
  viewer: 'Solo lectura'
};
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 horas
const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MS = 5 * 60 * 1000; // 5 minutos

function initAuthTables() {
  const db = getDatabase();
  db.exec(`
    CREATE TABLE IF NOT EXISTS app_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('admin', 'agent', 'viewer')),
      active INTEGER NOT NULL DEFAULT 1,
      failed_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      last_login_at TEXT
    );
    CREATE TABLE IF NOT EXISTS app_sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES app_users(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      username TEXT NOT NULL DEFAULT 'sistema',
      action TEXT NOT NULL,
      detail TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_audit_log_id ON audit_log (id DESC);
  `);
}

initAuthTables();

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (typeof password !== 'string' || typeof storedHash !== 'string') return false;
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const expected = Buffer.from(keyHex, 'hex');
  const received = crypto.scryptSync(password, salt, expected.length);
  return expected.length === received.length && crypto.timingSafeEqual(expected, received);
}

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token || '')).digest('hex');
}

function normalizeUsername(value) {
  const username = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) {
    throw new Error('El usuario debe tener entre 3 y 40 caracteres (letras, números, punto, guion o guion bajo).');
  }
  return username;
}

function validatePassword(password) {
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    throw new Error('La contraseña debe tener entre 8 y 128 caracteres.');
  }
  return password;
}

function sanitizeUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    role: row.role,
    roleLabel: ROLE_LABELS[row.role] || row.role,
    active: Boolean(row.active),
    lockedUntil: row.locked_until || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastLoginAt: row.last_login_at || null
  };
}

function logAudit(user, action, detail = '') {
  const db = getDatabase();
  db.prepare('INSERT INTO audit_log (user_id, username, action, detail, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(user?.id ?? null, user?.username || 'sistema', String(action).slice(0, 80), String(detail).slice(0, 400), new Date().toISOString());
}

function getAuditLog(limit = 50) {
  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
  return getDatabase()
    .prepare('SELECT id, user_id, username, action, detail, created_at FROM audit_log ORDER BY id DESC LIMIT ?')
    .all(safeLimit);
}

function countUsers() {
  return Number(getDatabase().prepare('SELECT COUNT(*) AS n FROM app_users').get()?.n || 0);
}

function hasAnyUsers() {
  return countUsers() > 0;
}

function listUsers() {
  return getDatabase()
    .prepare('SELECT id, username, display_name, role, active, locked_until, created_at, updated_at, last_login_at FROM app_users ORDER BY id ASC')
    .all()
    .map(sanitizeUser);
}

function createUser({ username, displayName, password, role = 'agent' }, actor = null) {
  const safeUsername = normalizeUsername(username);
  const safeDisplayName = typeof displayName === 'string' && displayName.trim() ? displayName.trim().slice(0, 80) : safeUsername;
  validatePassword(password);
  if (!USER_ROLES.includes(role)) throw new Error('Rol inválido. Usa admin, agent o viewer.');

  const db = getDatabase();
  const exists = db.prepare('SELECT id FROM app_users WHERE username = ?').get(safeUsername);
  if (exists) throw new Error('Ese nombre de usuario ya existe.');

  const now = new Date().toISOString();
  const result = db.prepare(`
    INSERT INTO app_users (username, display_name, password_hash, role, active, created_at, updated_at)
    VALUES (?, ?, ?, ?, 1, ?, ?)
  `).run(safeUsername, safeDisplayName, hashPassword(password), role, now, now);

  const created = sanitizeUser(db.prepare('SELECT * FROM app_users WHERE id = ?').get(Number(result.lastInsertRowid)));
  logAudit(actor || created, 'user_created', `${created.username} (${created.role})`);
  return created;
}

function setupInitialAdmin({ username, displayName, password }) {
  if (hasAnyUsers()) {
    throw new Error('El administrador inicial ya fue configurado.');
  }
  return createUser({ username, displayName, password, role: 'admin' }, null);
}

function updateUser(id, input = {}, actor = null) {
  const userId = Number(id);
  if (!Number.isSafeInteger(userId) || userId <= 0) throw new Error('Usuario inválido.');
  const db = getDatabase();
  const current = db.prepare('SELECT * FROM app_users WHERE id = ?').get(userId);
  if (!current) throw new Error('Usuario no encontrado.');

  const nextRole = input.role !== undefined ? input.role : current.role;
  const nextActive = input.active !== undefined ? Boolean(input.active) : Boolean(current.active);
  const nextDisplayName = input.displayName !== undefined
    ? (typeof input.displayName === 'string' && input.displayName.trim() ? input.displayName.trim().slice(0, 80) : current.display_name)
    : current.display_name;
  if (!USER_ROLES.includes(nextRole)) throw new Error('Rol inválido.');

  // Evitar dejar el sistema sin administradores activos
  if (current.role === 'admin' && Boolean(current.active) && (nextRole !== 'admin' || !nextActive)) {
    const activeAdmins = Number(db.prepare("SELECT COUNT(*) AS n FROM app_users WHERE role = 'admin' AND active = 1 AND id != ?").get(userId)?.n || 0);
    if (activeAdmins === 0) {
      throw new Error('Debe permanecer al menos un administrador activo.');
    }
  }

  let nextHash = current.password_hash;
  if (input.password !== undefined && input.password !== '') {
    validatePassword(input.password);
    nextHash = hashPassword(input.password);
  }

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE app_users
    SET display_name = ?, role = ?, active = ?, password_hash = ?, failed_attempts = 0, locked_until = NULL, updated_at = ?
    WHERE id = ?
  `).run(nextDisplayName, nextRole, Number(nextActive), nextHash, now, userId);

  if (!nextActive || input.password) {
    db.prepare('DELETE FROM app_sessions WHERE user_id = ?').run(userId);
  }

  const updated = sanitizeUser(db.prepare('SELECT * FROM app_users WHERE id = ?').get(userId));
  logAudit(actor, 'user_updated', `${updated.username} (${updated.role}, activo=${updated.active})`);
  return updated;
}

function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  const createdAt = new Date(now).toISOString();
  const expiresAt = new Date(now + SESSION_TTL_MS).toISOString();
  const db = getDatabase();
  db.prepare('DELETE FROM app_sessions WHERE expires_at <= ?').run(createdAt);
  db.prepare('INSERT INTO app_sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .run(hashToken(token), userId, createdAt, expiresAt);
  return { token, expiresAt };
}

function revokeSession(token) {
  if (!token) return;
  getDatabase().prepare('DELETE FROM app_sessions WHERE token_hash = ?').run(hashToken(token));
}

function getSessionUser(token) {
  if (!token || typeof token !== 'string') return null;
  const db = getDatabase();
  const now = new Date().toISOString();
  const row = db.prepare(`
    SELECT u.id, u.username, u.display_name, u.role, u.active, u.locked_until, u.created_at, u.updated_at, u.last_login_at, s.expires_at
    FROM app_sessions s
    JOIN app_users u ON u.id = s.user_id
    WHERE s.token_hash = ?
  `).get(hashToken(token));
  if (!row || row.expires_at <= now || !row.active) {
    if (row) db.prepare('DELETE FROM app_sessions WHERE token_hash = ?').run(hashToken(token));
    return null;
  }
  return sanitizeUser(row);
}

function authenticate(username, password) {
  const safeUsername = typeof username === 'string' ? username.trim().toLowerCase() : '';
  if (!safeUsername || typeof password !== 'string') {
    throw new Error('Ingresa usuario y contraseña.');
  }
  const db = getDatabase();
  const row = db.prepare('SELECT * FROM app_users WHERE username = ?').get(safeUsername);
  const now = Date.now();
  const nowIso = new Date(now).toISOString();

  if (!row || !row.active) {
    logAudit(null, 'login_failed', safeUsername);
    throw new Error('Credenciales inválidas.');
  }
  if (row.locked_until && row.locked_until > nowIso) {
    throw new Error('Cuenta bloqueada temporalmente por intentos fallidos. Inténtalo en unos minutos.');
  }
  if (!verifyPassword(password, row.password_hash)) {
    const attempts = Number(row.failed_attempts || 0) + 1;
    const lockedUntil = attempts >= MAX_FAILED_ATTEMPTS ? new Date(now + LOCK_DURATION_MS).toISOString() : null;
    db.prepare('UPDATE app_users SET failed_attempts = ?, locked_until = ?, updated_at = ? WHERE id = ?')
      .run(attempts, lockedUntil, nowIso, row.id);
    logAudit(sanitizeUser(row), lockedUntil ? 'account_locked' : 'login_failed', `intento ${attempts}`);
    throw new Error(lockedUntil
      ? 'Demasiados intentos fallidos. Cuenta bloqueada por 5 minutos.'
      : 'Credenciales inválidas.');
  }

  db.prepare('UPDATE app_users SET failed_attempts = 0, locked_until = NULL, last_login_at = ?, updated_at = ? WHERE id = ?')
    .run(nowIso, nowIso, row.id);
  const user = sanitizeUser(db.prepare('SELECT * FROM app_users WHERE id = ?').get(row.id));
  const session = createSession(user.id);
  logAudit(user, 'login_ok', '');
  return { user, ...session };
}

module.exports = {
  USER_ROLES,
  ROLE_LABELS,
  hasAnyUsers,
  listUsers,
  createUser,
  setupInitialAdmin,
  updateUser,
  authenticate,
  createSession,
  revokeSession,
  getSessionUser,
  logAudit,
  getAuditLog
};
