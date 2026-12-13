const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { pathToFileURL } = require('url');

function resolveProxyModule() {
  const candidates = [
    process.env.OAUTH_PROXY_ROOT && path.join(process.env.OAUTH_PROXY_ROOT, 'dist', 'index.js'),
    process.env.OAUTH_PROXY_ROOT && path.join(process.env.OAUTH_PROXY_ROOT, 'packages', 'openai-oauth', 'dist', 'index.js'),
    path.resolve(__dirname, '..', '..', 'whatsnova-openai-oauth', 'dist', 'index.js')
  ].filter(Boolean);
  return candidates.find(candidate => fs.existsSync(candidate)) || candidates[0];
}
const PROXY_MODULE = resolveProxyModule();

let runningProxy = null;
let startingProxy = null;
let temporaryAuthDir = null;
let sourceAuthFile = null;
let loadedCredentialFingerprint = null;

function clearTemporaryAuth() {
  if (temporaryAuthDir) fs.rmSync(temporaryAuthDir, { recursive: true, force: true });
  temporaryAuthDir = null;
  sourceAuthFile = null;
  loadedCredentialFingerprint = null;
}
process.once('exit', clearTemporaryAuth);

// El proxy de referencia puede renovar tokens y reescribir el archivo que recibe.
// Usar una copia temporal sin refresh token evita modificar la sesión compartida.
function syncOAuthCredentials() {
  if (!temporaryAuthDir || !sourceAuthFile) return;
  const auth = JSON.parse(fs.readFileSync(sourceAuthFile, 'utf8'));
  const tokens = auth.tokens || {};
  if (!tokens.access_token || !tokens.account_id) {
    throw new Error('La sesión local de Codex no contiene las credenciales necesarias.');
  }
  let claims;
  try { claims = JSON.parse(Buffer.from(tokens.access_token.split('.')[1], 'base64url').toString('utf8')); } catch (_) {}
  if (claims?.exp && claims.exp * 1000 <= Date.now()) {
    throw new Error('La sesión local de Codex caducó. Renueva la sesión de Codex y vuelve a intentarlo.');
  }
  const isolated = { tokens: { access_token: tokens.access_token, account_id: tokens.account_id } };
  fs.writeFileSync(path.join(temporaryAuthDir, 'auth.json'), JSON.stringify(isolated), { mode: 0o600 });
  return credentialFingerprint(auth);
}

function credentialFingerprint(auth) {
  return crypto.createHash('sha256').update(JSON.stringify([auth?.tokens?.access_token, auth?.tokens?.account_id])).digest('hex');
}

function findAuthFile() {
  const candidates = [
    process.env.CHATGPT_LOCAL_HOME && path.join(process.env.CHATGPT_LOCAL_HOME, 'auth.json'),
    process.env.CODEX_HOME && path.join(process.env.CODEX_HOME, 'auth.json'),
    path.join(os.homedir(), '.chatgpt-local', 'auth.json'),
    path.join(os.homedir(), '.codex', 'auth.json')
  ].filter(Boolean);
  return candidates.find(candidate => fs.existsSync(candidate)) || null;
}

async function createOAuthProxy(proxyUrl) {
  if (!fs.existsSync(PROXY_MODULE)) {
    throw new Error(`No se encontró el componente OAuth local en: ${PROXY_MODULE}`);
  }

  const authFile = findAuthFile();
  if (!authFile) {
    throw new Error('No existe una sesión de Codex. Ejecuta login-codex.bat primero.');
  }

  const url = new URL(proxyUrl || 'http://127.0.0.1:10531/v1');
  if (!['127.0.0.1', 'localhost'].includes(url.hostname)) {
    throw new Error('El proxy OAuth integrado solo puede usar una dirección local.');
  }
  const port = Number(url.port || 10531);
  temporaryAuthDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wssp-bot-auth-'));
  sourceAuthFile = authFile;
  try {
    loadedCredentialFingerprint = syncOAuthCredentials();
    const { startOpenAIOAuthServer } = await import(pathToFileURL(PROXY_MODULE).href);
    runningProxy = await startOpenAIOAuthServer({
      host: '127.0.0.1',
      port,
      authFilePath: path.join(temporaryAuthDir, 'auth.json')
    });
  } catch (error) {
    clearTemporaryAuth();
    throw error;
  }
  console.log(`[OAuth] Proxy integrado activo en ${runningProxy.url}`);
  return runningProxy;
}

async function startOAuthProxy(proxyUrl) {
  if (startingProxy) return startingProxy;
  if (runningProxy) {
    const currentFile = findAuthFile();
    const currentAuth = currentFile && JSON.parse(fs.readFileSync(currentFile, 'utf8'));
    if (currentFile === sourceAuthFile && credentialFingerprint(currentAuth) === loadedCredentialFingerprint) return runningProxy;
  }
  startingProxy = (async () => {
    // El proxy de referencia conserva su primer token en memoria. Al cambiar la
    // sesión de Codex, recrearlo hace que lea la nueva copia temporal.
    if (runningProxy) {
      const previous = runningProxy;
      runningProxy = null;
      try { await previous.close(); } finally { clearTemporaryAuth(); }
    }
    return createOAuthProxy(proxyUrl);
  })();
  try { return await startingProxy; } finally { startingProxy = null; }
}

async function stopOAuthProxy() {
  if (startingProxy) await startingProxy.catch(() => {});
  if (!runningProxy) return;
  const proxy = runningProxy;
  runningProxy = null;
  try { await proxy.close(); } finally { clearTemporaryAuth(); }
}

module.exports = { startOAuthProxy, stopOAuthProxy, syncOAuthCredentials };
