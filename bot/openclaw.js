/**
 * bot/openclaw.js
 * Integración con OpenClaw Gateway y gestión completa de sesiones OAuth de ChatGPT/OpenAI.
 */

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const defaultGatewayUrl = 'http://127.0.0.1:18789';
let gatewayProcess = null;

function getOpenClawInvocation(args) {
  if (process.platform !== 'win32') {
    return { command: 'openclaw', args };
  }

  const mjsPath = path.join(os.homedir(), 'AppData', 'Roaming', 'npm', 'node_modules', 'openclaw', 'openclaw.mjs');
  if (fs.existsSync(mjsPath)) {
    return {
      command: process.execPath,
      args: [mjsPath, ...args]
    };
  }

  return { command: 'openclaw', args };
}

function getOpenClawConfigPath() {
  return path.join(os.homedir(), '.openclaw', 'openclaw.json');
}

function readOpenClawConfig() {
  const file = getOpenClawConfigPath();
  if (!fs.existsSync(file)) {
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    console.error('Error leyendo openclaw.json:', err.message);
    return null;
  }
}

function writeOpenClawConfig(config) {
  const file = getOpenClawConfigPath();
  try {
    fs.writeFileSync(file, JSON.stringify(config, null, 2), 'utf8');
    return true;
  } catch (err) {
    console.error('Error guardando openclaw.json:', err.message);
    throw err;
  }
}

function getGatewaySettings() {
  const config = readOpenClawConfig();
  const port = process.env.OPENCLAW_GATEWAY_PORT || config?.gateway?.port || 18789;
  const baseUrl = process.env.OPENCLAW_GATEWAY_URL || `http://127.0.0.1:${port}`;
  const token =
    process.env.OPENCLAW_GATEWAY_TOKEN ||
    config?.gateway?.auth?.token ||
    process.env.OPENCLAW_GATEWAY_PASSWORD ||
    config?.gateway?.auth?.password ||
    '';

  return {
    baseUrl,
    port,
    hasToken: Boolean(token),
    token,
    authMode: config?.gateway?.auth?.mode || 'token'
  };
}

function runOpenClawJson(args, timeoutMs = 8000) {
  return new Promise((resolve) => {
    const invocation = getOpenClawInvocation(args);
    const child = spawn(invocation.command, invocation.args, { windowsHide: true });
    let stdout = '';
    const timer = setTimeout(() => {
      child.kill();
      resolve(null);
    }, timeoutMs);

    child.stdout.on('data', d => stdout += d.toString());
    child.on('close', () => {
      clearTimeout(timer);
      try {
        resolve(JSON.parse(stdout));
      } catch (e) {
        resolve(null);
      }
    });
    child.on('error', () => {
      clearTimeout(timer);
      resolve(null);
    });
  });
}

/**
 * Consulta la lista de modelos disponibles para la cuenta OpenAI actual
 */
async function getAvailableModels() {
  const [listParsed, statusParsed] = await Promise.all([
    runOpenClawJson(['models', 'list', '--json']),
    runOpenClawJson(['models', 'status', '--json'])
  ]);

  const allowedList = statusParsed?.allowed || [];
  const allowedSet = new Set(Array.isArray(allowedList) ? allowedList : []);
  const defaultModel = statusParsed?.resolvedDefault || statusParsed?.defaultModel || 'openai/gpt-5.5';

  if (listParsed && Array.isArray(listParsed.models)) {
    const valid = listParsed.models
      .filter(m => m.available && m.key && m.key.startsWith('openai/') && (allowedSet.size === 0 || allowedSet.has(m.key)))
      .map(m => ({
        key: m.key,
        name: m.name || m.key.replace('openai/', ''),
        fast: /mini|nano|o4-mini|flash/i.test(m.key),
        default: m.key === defaultModel
      }));

    if (valid.length > 0) {
      return { models: valid, defaultModel };
    }
  }

  // Fallback leyendo openclaw.json si el CLI tarda o no responde
  const config = readOpenClawConfig();
  const fallbackKeys = Object.keys(config?.agents?.defaults?.models || {});
  const fallback = fallbackKeys.map(k => ({
    key: k,
    name: k.replace('openai/', ''),
    fast: /mini|nano|o4-mini|flash/i.test(k),
    default: k === defaultModel
  }));

  return { models: fallback, defaultModel };
}

/**
 * Cierra la sesión de OpenAI en OpenClaw.
 * Elimina perfiles de openclaw.json Y ejecuta el CLI para revocar de la SQLite del agente.
 */
async function logoutOpenAi() {
  // 1. Limpiar openclaw.json (perfiles guardados en memoria)
  const config = readOpenClawConfig();
  let removedFromJson = 0;
  if (config?.auth?.profiles) {
    for (const key of Object.keys(config.auth.profiles)) {
      if (key.startsWith('openai:') || config.auth.profiles[key].provider === 'openai') {
        delete config.auth.profiles[key];
        removedFromJson++;
      }
    }
    writeOpenClawConfig(config);
  }

  // 2. Intentar revocar vía CLI (afecta la SQLite del agente donde están los tokens reales)
  try {
    const invocation = getOpenClawInvocation(['models', 'auth', 'logout', '--provider', 'openai', '--all']);
    await new Promise((resolve) => {
      const child = spawn(invocation.command, invocation.args, { windowsHide: true, stdio: 'ignore' });
      const t = setTimeout(() => { child.kill(); resolve(); }, 8000);
      child.on('close', () => { clearTimeout(t); resolve(); });
      child.on('error', () => { clearTimeout(t); resolve(); });
    });
    console.log('[OpenClaw] Revocación CLI completada.');
  } catch (err) {
    console.warn('[OpenClaw] No se pudo revocar vía CLI:', err.message);
  }

  console.log(`[OpenClaw] Sesión cerrada. Perfiles JSON eliminados: ${removedFromJson}.`);
  return {
    ok: true,
    message: 'Cuenta de ChatGPT desvinculada correctamente. Ahora puedes iniciar sesión con tu cuenta.'
  };
}

/**
 * Ejecuta el login interactivo de OpenAI mediante OpenClaw con --force.
 * Utiliza login-chatgpt.bat (o login-device-code.bat) para garantizar TTY completo y soporte en Windows.
 */
function beginOpenAiLogin(useDeviceCode = false) {
  const batFileName = useDeviceCode ? 'login-device-code.bat' : 'login-chatgpt.bat';
  const batPath = path.resolve(__dirname, '..', batFileName);

  console.log('[OpenClaw] Lanzando login: deviceCode=' + useDeviceCode + ', bat=' + batPath);

  if (process.platform === 'win32') {
    // 1. Lanzar el .bat en una ventana interactiva visible
    try {
      spawn('powershell.exe', [
        '-NoProfile',
        '-Command',
        'Start-Process -FilePath "' + batPath + '"'
      ], { detached: true, stdio: 'ignore' }).unref();
    } catch (e) {
      console.warn('[OpenClaw] Error en Start-Process:', e.message);
    }

    // 2. Como respaldo, abrir la carpeta seleccionando el archivo .bat
    try {
      spawn('explorer.exe', ['/select,', batPath], { detached: true, stdio: 'ignore' }).unref();
    } catch (_) {}
  } else {
    const cmd = 'openclaw models auth login --provider openai --force' + (useDeviceCode ? ' --device-code' : '');
    spawn('sh', ['-c', cmd], { detached: true, stdio: 'ignore' }).unref();
  }

  return {
    ok: true,
    message: 'Se ejecuto el asistente. Si no ves la ventana negra, haz doble clic en "' + batFileName + '" en la carpeta del bot.'
  };
}

/**
 * Comprueba si el Gateway local de OpenClaw está activo y respondiendo
 */
async function checkGatewayHealth() {
  const gateway = getGatewaySettings();
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2000);
    const res = await fetch(`${gateway.baseUrl}/`, { signal: controller.signal });
    clearTimeout(timeout);
    return res.status < 500;
  } catch (err) {
    return false;
  }
}

/**
 * Inicia el Gateway de OpenClaw en segundo plano
 */
function startGatewayProcess() {
  const invocation = getOpenClawInvocation(['gateway']);
  console.log(`[OpenClaw] Iniciando Gateway en background: ${invocation.command} ${invocation.args.join(' ')}`);

  gatewayProcess = spawn(invocation.command, invocation.args, {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    shell: false
  });
  gatewayProcess.unref();

  return { ok: true, message: 'Gateway iniciado en background en http://127.0.0.1:18789' };
}

/**
 * Obtiene el estado de las credenciales y perfiles OAuth de OpenClaw.
 * Usa el CLI para leer el estado real del SQLite del agente (no solo openclaw.json).
 */
async function getAuthStatus() {
  const gateway = getGatewaySettings();
  const isRunning = await checkGatewayHealth();

  // Leer estado real del CLI (incluye perfiles en SQLite del agente)
  const statusParsed = await runOpenClawJson(['models', 'status', '--json'], 12000);

  const profiles = [];
  let openaiUsable = false;

  if (statusParsed) {
    const oauthProfiles = statusParsed?.auth?.oauth?.profiles || [];
    const unusable = statusParsed?.auth?.unusableProfiles || [];
    const unusableMap = new Map(unusable.map(u => [u.profileId, u]));

    for (const p of oauthProfiles) {
      if (p.provider !== 'openai') continue;

      const u = unusableMap.get(p.profileId);
      let sessionStatus = p.status || 'unknown';
      let cooldownUntil = null;
      let remainingMs = p.remainingMs || null;

      if (u) {
        if (u.kind === 'cooldown') {
          sessionStatus = 'cooldown';
          cooldownUntil = u.until;
          remainingMs = u.remainingMs;
        } else if (u.kind === 'expired' || sessionStatus === 'expired') {
          sessionStatus = 'expired';
        }
      }

      profiles.push({
        profileId: p.profileId,
        provider: 'openai',
        email: p.profileId.replace('openai:', ''),
        status: sessionStatus,
        expiresAt: p.expiresAt || null,
        remainingMs,
        cooldownUntil,
        needsRefresh: sessionStatus === 'expired' || sessionStatus === 'cooldown'
      });
    }

    // La cuenta es usable si hay al menos un perfil que NO está expirado ni en cooldown
    openaiUsable = profiles.some(p => p.status === 'ok');
  }

  const defaultModel = statusParsed?.resolvedDefault || 'openai/gpt-5.5';

  return {
    openaiUsable,
    profiles,
    gateway: {
      baseUrl: gateway.baseUrl,
      port: gateway.port,
      hasToken: gateway.hasToken,
      authMode: gateway.authMode,
      isRunning
    },
    defaultModel
  };
}

/**
 * Envía un mensaje al Gateway de OpenClaw (Chat Completions) con reintentos y fallback.
 * Emula el patrón de Lectora Fichas Nobel: model=openclaw/default + x-openclaw-model header.
 */
async function sendOpenClawChat(messages, model = 'openai/gpt-5.5', conversationId = 'wssp') {
  const gateway = getGatewaySettings();

  if (!gateway.token) {
    throw new Error('No se encontró el token de autenticación del Gateway en ~/.openclaw/openclaw.json');
  }

  const isRunning = await checkGatewayHealth();
  if (!isRunning) {
    console.log('[OpenClaw] Gateway apagado, intentando levantarlo...');
    startGatewayProcess();
    await new Promise(r => setTimeout(r, 3500));
  }

  const endpoint = `${gateway.baseUrl}/v1/chat/completions`;

  const basePayload = {
    model: 'openclaw/default',
    user: `wssp-v2:${conversationId}`,
    messages: messages.map(m => ({
      role: m.role,
      content: typeof m.content === 'string' ? m.content : JSON.stringify(m.content)
    }))
  };

  function parseGatewayError(text) {
    try {
      const j = JSON.parse(text);
      let msg = j?.error?.message || text;
      // El mensaje puede ser JSON embebido
      try {
        const inner = JSON.parse(msg);
        msg = inner?.error?.message || msg;
      } catch (_) {}
      return msg;
    } catch (_) {
      return text;
    }
  }

  async function callGateway(modelOverride) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45000);
    try {
      return await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${gateway.token}`,
          'Content-Type': 'application/json',
          'x-openclaw-model': modelOverride
        },
        body: JSON.stringify(basePayload),
        signal: controller.signal
      });
    } finally {
      clearTimeout(timeout);
    }
  }

  // Intento 1: modelo pedido
  let response = await callGateway(model);

  if (!response.ok) {
    const text = await response.text();
    const errMsg = parseGatewayError(text);

    // Detectar si el error es por sesión expirada/cooldown y dar un mensaje claro
    if (response.status === 400 && (errMsg.includes('model is not supported') || errMsg.includes('model_not_found'))) {
      throw new Error(
        `⚠️ La sesión de ChatGPT está EXPIRADA o el modelo no está disponible.\n` +
        `Ve al panel web (http://localhost:3000) → sección ChatGPT Gateway → "Renovar Sesión".\n` +
        `Detalle: ${errMsg}`
      );
    }
    if (response.status === 401 || errMsg.includes('auth') || errMsg.includes('expired')) {
      throw new Error(
        `⚠️ Sesión de ChatGPT expirada. Ve al panel web y pulsa "Renovar Sesión".\nDetalle: ${errMsg}`
      );
    }

    throw new Error(`OpenClaw Gateway (HTTP ${response.status}): ${errMsg}`);
  }

  const data = await response.json();
  const content = data?.choices?.[0]?.message?.content;

  if (typeof content !== 'string') {
    throw new Error('OpenClaw Gateway no devolvió un mensaje válido de assistant.');
  }

  return content.trim();
}

module.exports = {
  getGatewaySettings,
  beginOpenAiLogin,
  logoutOpenAi,
  checkGatewayHealth,
  startGatewayProcess,
  getAuthStatus,
  getAvailableModels,
  sendOpenClawChat
};
