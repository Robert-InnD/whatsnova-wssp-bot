/**
 * routes/server.js
 * Servidor Express con API REST, OpenClaw Gateway y servicio de archivos estáticos para la UI Web.
 */

const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const multer = require('multer');
const { getState, getLogs, sendMessage, requestWhatsAppStart, QR_PATH } = require('../bot/whatsapp');
const { loadConfig, saveConfig } = require('../bot/config');
const { testAIConnection, getAvailableProxyModels, getAIHealth } = require('../bot/aiService');
const { beginCodexLogin, getCodexAuthStatus } = require('../bot/codexAuth');
const { createAdminService } = require('../bot/adminService');
const { createMediaAnalyzer, SUPPORTED: ANALYZABLE_MEDIA } = require('../bot/mediaAnalysis');
const {
  USER_ROLES,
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
} = require('../bot/auth');
const {
  DATA_DIR,
  INBOUND_DIR,
  getConversationSummaries,
  getConversationMessages,
  saveContactName,
  setContactAiPaused,
  setContactStatus,
  exportBackupData,
  getCrmStats,
  getBusinessProfile,
  saveBusinessProfile,
  getBusinessKnowledge,
  saveBusinessKnowledge,
  deleteBusinessKnowledge,
  getPromotions,
  savePromotion,
  deletePromotion,
  saveMediaAsset,
  getMediaAssets,
  getMediaAsset,
  getMediaAnalysis,
  saveMediaAnalysis,
  deleteMediaAsset
} = require('../bot/chatHistory');
const { 
  getAuthStatus, 
  logoutOpenAi,
  startGatewayProcess,
  getAvailableModels
} = require('../bot/openclaw');

const app = express();
const adminService = createAdminService({ sendMessage, getWhatsAppState: getState });
const mediaAnalyzer = createMediaAnalyzer();
const PORT = process.env.PORT || 3000;
const HOST = '127.0.0.1';
const dashboardToken = crypto.randomBytes(32).toString('hex');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const ALLOWED_UPLOAD_TYPES = new Set([
  'image/jpeg', 'image/png', 'image/webp', 'image/gif',
  'application/pdf', 'text/plain',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation'
]);

const ALLOWED_UPLOAD_EXTENSIONS = new Set([
  '.jpg', '.jpeg', '.png', '.webp', '.gif',
  '.pdf', '.txt',
  '.doc', '.docx',
  '.xls', '.xlsx',
  '.ppt', '.pptx'
]);

fs.mkdirSync(UPLOAD_DIR, { recursive: true });
const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, callback) => callback(null, UPLOAD_DIR),
    filename: (_req, file, callback) => {
      const extension = path.extname(file.originalname || '').toLowerCase();
      callback(null, `${crypto.randomUUID()}${extension}`);
    }
  }),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
  fileFilter: (_req, file, callback) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (ALLOWED_UPLOAD_TYPES.has(file.mimetype) && ALLOWED_UPLOAD_EXTENSIONS.has(ext)) {
      return callback(null, true);
    }
    const err = new Error('Tipo o extensión de archivo no permitidos. Sube imágenes, PDF, documentos, hojas de cálculo o texto.');
    err.status = 400;
    callback(err);
  }
});

app.use(express.json({ limit: '500kb' }));

function readCookie(req, name) {
  const cookie = req.headers.cookie || '';
  const prefix = `${name}=`;
  return cookie.split(';').map(part => part.trim()).find(part => part.startsWith(prefix))?.slice(prefix.length);
}

function issueDashboardSession(req, res, next) {
  if (req.path === '/' || req.path === '/index.html') {
    res.setHeader('Set-Cookie', `wssp_dashboard=${dashboardToken}; Path=/; HttpOnly; SameSite=Strict`);
  }
  next();
}

function requireDashboardSession(req, res, next) {
  const token = readCookie(req, 'wssp_dashboard');
  const received = token ? Buffer.from(token) : null;
  const expected = Buffer.from(dashboardToken);
  if (!received || received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) {
    return res.status(401).json({ error: 'Abre el panel desde http://127.0.0.1:3000 para crear una sesión local.' });
  }
  next();
}

function setAuthCookie(res, token) {
  res.setHeader('Set-Cookie', `wssp_auth=${token}; Path=/; HttpOnly; SameSite=Strict`);
}

function clearAuthCookie(res) {
  res.setHeader('Set-Cookie', 'wssp_auth=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0');
}

function requireAuth(req, res, next) {
  const token = readCookie(req, 'wssp_auth');
  const user = getSessionUser(token);
  if (!user) {
    return res.status(401).json({
      error: hasAnyUsers() ? 'Inicia sesión para continuar.' : 'Configura el usuario administrador inicial para continuar.',
      authRequired: true,
      initialized: hasAnyUsers()
    });
  }
  req.user = user;
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Inicia sesión para continuar.', authRequired: true });
    if (!roles.includes(req.user.role)) {
      logAudit(req.user, 'access_denied', `${req.method} ${req.path}`);
      return res.status(403).json({ error: 'No tienes permisos suficientes para esta acción.' });
    }
    next();
  };
}

app.use(issueDashboardSession);

// Servir la interfaz web estática
app.use(express.static(path.resolve(__dirname, '../public')));
app.use('/api', requireDashboardSession);

// ── Autenticación y estado inicial (sin sesión de usuario) ─────────────────
app.get('/api/auth/status', (req, res) => {
  const user = getSessionUser(readCookie(req, 'wssp_auth'));
  res.json({
    initialized: hasAnyUsers(),
    authenticated: Boolean(user),
    user: user || null,
    roles: USER_ROLES
  });
});

app.post('/api/auth/setup', (req, res) => {
  try {
    const user = setupInitialAdmin(req.body || {});
    const session = createSession(user.id);
    setAuthCookie(res, session.token);
    res.status(201).json({ user, expiresAt: session.expiresAt });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.post('/api/auth/login', (req, res) => {
  try {
    const result = authenticate(req.body?.username, req.body?.password);
    setAuthCookie(res, result.token);
    res.json({ user: result.user, expiresAt: result.expiresAt });
  } catch (error) {
    res.status(401).json({ error: error.message });
  }
});

app.post('/api/auth/logout', (req, res) => {
  const token = readCookie(req, 'wssp_auth');
  const user = getSessionUser(token);
  if (user) logAudit(user, 'logout', '');
  revokeSession(token);
  clearAuthCookie(res);
  res.json({ success: true });
});

// Todas las demás rutas requieren usuario autenticado y rol válido
app.use('/api', requireAuth);
app.use('/uploads', requireDashboardSession, requireAuth, express.static(UPLOAD_DIR, { fallthrough: false }));
app.use('/inbound', requireDashboardSession, requireAuth, express.static(INBOUND_DIR, { fallthrough: false }));

// ── Gestión de usuarios, roles y auditoría (solo Admin) ────────────────────
app.get('/api/users', requireRole('admin'), (_req, res) => {
  res.json({ users: listUsers(), roles: USER_ROLES });
});

app.post('/api/users', requireRole('admin'), (req, res) => {
  try {
    const user = createUser(req.body || {}, req.user);
    res.status(201).json({ user });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.put('/api/users/:id', requireRole('admin'), (req, res) => {
  try {
    const user = updateUser(req.params.id, req.body || {}, req.user);
    res.json({ user });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.get('/api/audit', requireRole('admin'), (req, res) => {
  res.json({ entries: getAuditLog(req.query.limit) });
});

app.put('/api/mode', requireRole('admin'), (req, res) => {
  try {
    const mode = req.body?.mode;
    if (!['ai_bot', 'crm'].includes(mode)) {
      return res.status(400).json({ error: 'Modo inválido. Usa "ai_bot" o "crm".' });
    }
    const updated = saveConfig({ operationMode: mode, aiEnabled: mode === 'ai_bot' });
    logAudit(req.user, 'mode_changed', mode);
    const { apiKey, ...publicConfig } = updated;
    res.json({ success: true, config: { ...publicConfig, hasApiKey: Boolean(apiKey && apiKey.trim()) } });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

function withMediaUrl(asset) {
  return { ...asset, url: `/uploads/${encodeURIComponent(asset.stored_name)}` };
}

// ── Endpoints de WhatsApp y QR ──────────────────────────────────────────────
app.get('/api/status', (req, res) => {
  const state = getState();
  res.json({
    ...state,
    hasDiskQr: fs.existsSync(QR_PATH)
  });
});

app.post('/api/whatsapp/reconnect', requireRole('admin'), (req, res) => {
  logAudit(req.user, 'whatsapp_reconnect', '');
  res.json(requestWhatsAppStart());
});

app.get('/api/qr.png', requireRole('admin'), (req, res) => {
  if (fs.existsSync(QR_PATH)) {
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    return fs.createReadStream(QR_PATH).pipe(res);
  }
  res.status(404).send('QR no disponible aún');
});

app.get('/api/logs', requireRole('admin'), (req, res) => {
  res.json(getLogs());
});

app.post('/api/send', requireRole('admin', 'agent'), async (req, res) => {
  const { to, message = '', mediaId = null } = req.body;
  if (!to || typeof message !== 'string' || (!message.trim() && mediaId == null)) {
    return res.status(400).json({ error: 'Indica el contacto y escribe un mensaje o adjunta un archivo.' });
  }

  try {
    const result = await sendMessage(to, message, mediaId);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── CRM: conversaciones, negocio, promociones y biblioteca ─────────────────
app.get('/api/crm/overview', (req, res) => {
  res.json({ stats: getCrmStats(), conversations: getConversationSummaries() });
});

app.get('/api/crm/conversations', (req, res) => {
  res.json({ conversations: getConversationSummaries(req.query.limit) });
});

app.get('/api/crm/conversations/:contact/messages', (req, res) => {
  res.json({ messages: getConversationMessages(req.params.contact, req.query.limit) });
});

app.put('/api/crm/conversations/:contact/name', requireRole('admin', 'agent'), (req, res) => {
  try {
    res.json({ contact: saveContactName(req.params.contact, req.body?.name, 'manual') });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.put('/api/crm/conversations/:contact/ai-paused', requireRole('admin', 'agent'), (req, res) => {
  try {
    const contact = setContactAiPaused(req.params.contact, req.body?.paused);
    logAudit(req.user, 'contact_ai_toggle', `${req.params.contact}: paused=${contact.ai_paused}`);
    res.json({ contact });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.put('/api/crm/conversations/:contact/status', requireRole('admin', 'agent'), (req, res) => {
  try {
    res.json({ contact: setContactStatus(req.params.contact, req.body?.status) });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.get('/api/crm/export', requireRole('admin'), (req, res) => {
  logAudit(req.user, 'crm_export', 'backup json');
  const payload = exportBackupData();
  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="whatsnova-backup-${stamp}.json"`);
  res.send(JSON.stringify(payload, null, 2));
});

// Asistente privado del administrador; buscar y redactar nunca envían mensajes.
app.get('/api/admin/session', requireRole('admin'), (_req, res) => res.json(adminService.snapshot()));
app.post('/api/admin/chat', requireRole('admin'), async (req, res) => {
  try { res.json(await adminService.chat(req.body?.message)); }
  catch (error) { res.status(400).json({ error: error.message }); }
});
app.post('/api/admin/send', requireRole('admin'), (req, res) => {
  try {
    const job = adminService.startJob(req.body || {});
    logAudit(req.user, 'admin_bulk_send', `${job.targets.length} destinatarios`);
    res.status(202).json({ job });
  }
  catch (error) { res.status(400).json({ error: error.message }); }
});
app.get('/api/admin/jobs/:id', requireRole('admin'), (req, res) => {
  const job = adminService.getJob(req.params.id);
  if (!job) return res.status(404).json({ error: 'Envío no encontrado.' });
  res.json({ job });
});

app.get('/api/business/profile', (req, res) => {
  res.json({ profile: getBusinessProfile() });
});

app.put('/api/business/profile', requireRole('admin'), (req, res) => {
  try {
    res.json({ success: true, profile: saveBusinessProfile(req.body) });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.get('/api/business/knowledge', (_req, res) => res.json({ entries: getBusinessKnowledge() }));
app.post('/api/business/knowledge', requireRole('admin'), (req, res) => {
  try { res.json({ entry: saveBusinessKnowledge(req.body) }); }
  catch (error) { res.status(400).json({ error: error.message }); }
});
app.delete('/api/business/knowledge/:id', requireRole('admin'), (req, res) => {
  if (!deleteBusinessKnowledge(req.params.id)) return res.status(404).json({ error: 'No se encontró el texto solicitado.' });
  res.json({ success: true });
});

app.get('/api/business/promotions', (req, res) => {
  res.json({ promotions: getPromotions() });
});

app.post('/api/business/promotions', requireRole('admin'), (req, res) => {
  try {
    res.json({ success: true, promotion: savePromotion(req.body) });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.delete('/api/business/promotions/:id', requireRole('admin'), (req, res) => {
  res.json({ success: deletePromotion(req.params.id) });
});

app.get('/api/business/media', (req, res) => {
  res.json({ media: getMediaAssets().map(withMediaUrl) });
});

app.post('/api/business/media', requireRole('admin'), upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Selecciona un archivo para subir.' });
  try {
    const asset = saveMediaAsset({
      originalName: req.file.originalname,
      storedName: req.file.filename,
      mimeType: req.file.mimetype,
      byteSize: req.file.size
    });
    let analysisWarning = null;
    if (ANALYZABLE_MEDIA.has(asset.mime_type)) {
      try { mediaAnalyzer.schedule(asset.id); }
      catch (_) { analysisWarning = 'El archivo se guardó, pero no se pudo iniciar el análisis.'; }
    }
    res.status(201).json({ success: true, asset: withMediaUrl(getMediaAsset(asset.id)), analysisWarning });
  } catch (error) {
    fs.unlink(req.file.path, () => {});
    res.status(400).json({ error: error.message });
  }
});

app.get('/api/business/media/:id/analysis', (req, res) => {
  const analysis = getMediaAnalysis(req.params.id);
  if (!analysis) return res.status(404).json({ error: 'No se encontró el archivo.' });
  res.json({ analysis });
});
app.post('/api/business/media/:id/analyze', requireRole('admin'), (req, res) => {
  try { res.json({ started: mediaAnalyzer.schedule(req.params.id) }); }
  catch (error) { res.status(400).json({ error: error.message }); }
});
app.put('/api/business/media/:id/analysis', requireRole('admin'), (req, res) => {
  try { res.json({ analysis: saveMediaAnalysis(req.params.id, req.body) }); }
  catch (error) { res.status(400).json({ error: error.message }); }
});

app.delete('/api/business/media/:id', requireRole('admin'), (req, res) => {
  const asset = deleteMediaAsset(req.params.id);
  if (!asset) return res.status(404).json({ error: 'Archivo no encontrado.' });
  const target = path.resolve(UPLOAD_DIR, asset.stored_name);
  if (target.startsWith(`${UPLOAD_DIR}${path.sep}`)) {
    fs.unlink(target, () => {});
  }
  res.json({ success: true });
});

// ── Endpoints de OpenClaw & ChatGPT Normal OAuth ─────────────────────────────
app.get('/api/openclaw/status', async (req, res) => {
  try {
    const config = loadConfig();
    const status = config.provider === 'oauth-proxy'
      ? await getCodexAuthStatus(config.proxyUrl)
      : await getAuthStatus();
    res.json({ ...status, aiHealth: getAIHealth() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/openclaw/login', requireRole('admin'), (req, res) => {
  try {
    const useDeviceCode = Boolean(req.body?.deviceCode);
    const result = beginCodexLogin(useDeviceCode);
    logAudit(req.user, 'openai_login_start', useDeviceCode ? 'device-code' : 'browser');
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/openclaw/logout', requireRole('admin'), async (req, res) => {
  try {
    const result = await logoutOpenAi();
    logAudit(req.user, 'openai_logout', '');
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/openclaw/start-gateway', requireRole('admin'), (req, res) => {
  try {
    const result = startGatewayProcess();
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/openclaw/models', requireRole('admin'), async (req, res) => {
  try {
    const config = loadConfig();
    const data = config.provider === 'oauth-proxy'
      ? await getAvailableProxyModels()
      : await getAvailableModels();
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Configuración General de IA ─────────────────────────────────────────────
app.get('/api/config', (req, res) => {
  const { apiKey, ...publicConfig } = loadConfig();
  res.json({
    ...publicConfig,
    hasApiKey: Boolean(apiKey && apiKey.trim())
  });
});

app.post('/api/config', requireRole('admin'), (req, res) => {
  try {
    const current = loadConfig();
    const payload = { ...req.body };
    // Si no envió apiKey o viene vacía pero ya existía una guardada, conservarla a menos que explícitamente se pida borrar
    if (payload.apiKey === undefined && current.apiKey) {
      payload.apiKey = current.apiKey;
    }
    const updated = saveConfig(payload);
    logAudit(req.user, 'config_updated', `provider=${updated.provider}, mode=${updated.operationMode}, aiEnabled=${updated.aiEnabled}`);
    const { apiKey, ...publicConfig } = updated;
    res.json({
      success: true,
      config: {
        ...publicConfig,
        hasApiKey: Boolean(apiKey && apiKey.trim())
      }
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/ai/test', requireRole('admin'), async (req, res) => {
  try {
    const testResult = await testAIConnection();
    res.json(testResult);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.use((error, _req, res, _next) => {
  if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ error: 'El archivo supera el límite de 10 MB.' });
  }
  if (error instanceof multer.MulterError) {
    return res.status(400).json({ error: 'No se pudo procesar el archivo.' });
  }
  if (error?.status === 400 || error?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: error.type === 'entity.parse.failed' ? 'JSON inválido en la solicitud.' : error.message });
  }
  console.error('[Server Error]:', error);
  res.status(500).json({ error: 'Error inesperado en el servidor.' });
});

function startServer() {
  return app.listen(PORT, HOST, () => {
    console.log(`\n======================================================`);
    console.log(`🚀 Panel Web disponible en: http://${HOST}:${PORT}`);
    console.log(`======================================================\n`);
  });
}

module.exports = { startServer, app };
