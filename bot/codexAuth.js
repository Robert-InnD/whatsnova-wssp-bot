const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

function getCodexAuthPath() {
  const candidates = [];
  if (process.env.CHATGPT_LOCAL_HOME) candidates.push(path.join(process.env.CHATGPT_LOCAL_HOME, 'auth.json'));
  if (process.env.CODEX_HOME) candidates.push(path.join(process.env.CODEX_HOME, 'auth.json'));
  candidates.push(path.join(os.homedir(), '.chatgpt-local', 'auth.json'));
  candidates.push(path.join(os.homedir(), '.codex', 'auth.json'));
  return candidates.find(candidate => fs.existsSync(candidate)) || null;
}

function decodeJwtPayload(token) {
  try {
    const payload = token?.split('.')[1];
    return payload ? JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) : null;
  } catch (_) {
    return null;
  }
}

async function checkProxyHealth(proxyUrl) {
  try {
    const url = new URL(proxyUrl || 'http://127.0.0.1:10531/v1');
    url.pathname = '/health';
    url.search = '';
    const response = await fetch(url, { signal: AbortSignal.timeout(2500) });
    return response.ok;
  } catch (_) {
    return false;
  }
}

/**
 * Estado de la sesión que usa el proxy local. Solo expone datos de pantalla;
 * nunca devuelve tokens ni otro material de autenticación.
 */
async function getCodexAuthStatus(proxyUrl) {
  const authPath = getCodexAuthPath();
  let profile = null;

  if (authPath) {
    try {
      const auth = JSON.parse(fs.readFileSync(authPath, 'utf8'));
      const claims = decodeJwtPayload(auth?.tokens?.id_token);
      const accessClaims = decodeJwtPayload(auth?.tokens?.access_token);
      const expiresAt = Number.isFinite(accessClaims?.exp) ? accessClaims.exp * 1000 : null;
      profile = {
        email: claims?.email || claims?.name || 'Cuenta de Codex',
        status: !auth?.tokens?.access_token || !auth?.tokens?.account_id || (expiresAt && expiresAt <= Date.now()) ? 'expired' : 'ok',
        expiresAt,
        provider: 'codex-oauth'
      };
    } catch (_) {
      profile = { email: 'Credencial de Codex no legible', status: 'expired', provider: 'codex-oauth' };
    }
  }

  return {
    provider: 'codex-oauth',
    profiles: profile ? [profile] : [],
    gateway: {
      isRunning: await checkProxyHealth(proxyUrl),
      name: 'Proxy OAuth de Codex'
    }
  };
}

/**
 * Abre una consola interactiva para el OAuth oficial de Codex.
 * El proceso debe ser visible: el usuario completa el login en el navegador
 * y Codex recibe el callback local antes de que la consola termine.
 */
function beginCodexLogin(useDeviceCode = false) {
  const batFileName = useDeviceCode ? 'login-codex-device.bat' : 'login-codex.bat';
  const batPath = path.resolve(__dirname, '..', batFileName);

  if (process.platform !== 'win32') {
    throw new Error('El inicio de sesión desde el panel está implementado para Windows. Ejecuta `codex login` en tu terminal.');
  }

  // Al estar el servidor sin una consola propia, un proceso separado de cmd
  // crea una ventana visible. No usamos `start`: cmd interpreta el primer
  // texto entre comillas como título y, con rutas que tienen espacios,
  // terminaba buscando erróneamente el archivo "OAuth\\".
  const child = spawn('cmd.exe', ['/k', batPath], {
    detached: true,
    stdio: 'ignore',
    windowsHide: false
  });
  child.unref();

  return {
    ok: true,
    message: 'Se abrió una consola de Codex. Completa el inicio de sesión en el navegador y vuelve al panel cuando termine.'
  };
}

module.exports = { beginCodexLogin, getCodexAuthStatus };
