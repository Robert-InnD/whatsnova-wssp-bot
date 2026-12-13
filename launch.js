const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { startApplication, stopApplication } = require('./index');

const PANEL_URL = 'http://127.0.0.1:3000/';

function log(message) {
  console.log(`[Lanzador] ${message}`);
}

function getAuthCandidates() {
  const candidates = [];
  if (process.env.CHATGPT_LOCAL_HOME) candidates.push(path.join(process.env.CHATGPT_LOCAL_HOME, 'auth.json'));
  if (process.env.CODEX_HOME) candidates.push(path.join(process.env.CODEX_HOME, 'auth.json'));
  candidates.push(path.join(os.homedir(), '.chatgpt-local', 'auth.json'));
  candidates.push(path.join(os.homedir(), '.codex', 'auth.json'));
  return candidates;
}

function hasCodexAuth() {
  return getAuthCandidates().some(candidate => fs.existsSync(candidate));
}

function openPanel() {
  if (process.platform === 'win32') {
    spawn('cmd.exe', ['/c', 'start', '', PANEL_URL], { detached: true, stdio: 'ignore', windowsHide: false }).unref();
  }
}

async function main() {
  console.log('\n🤖 WhatsApp Bot + Codex OAuth\n================================');
  if (!hasCodexAuth()) log('No se encontró una sesión local de Codex. El panel estará disponible para revisarla.');
  else log('Sesión local de Codex detectada.');

  const startup = startApplication().then(() => null, error => error);
  // El panel debe abrirse mientras WhatsApp espera que se escanee el QR.
  let panelReady = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      const response = await fetch(PANEL_URL, { signal: AbortSignal.timeout(500) });
      if (response.ok) { panelReady = true; break; }
    } catch (_) {}
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  if (panelReady) {
    log(`Panel listo en ${PANEL_URL}`);
    openPanel();
  } else {
    log(`El panel aún no responde en ${PANEL_URL}.`);
  }
  const startupError = await startup;
  if (startupError) throw startupError;
  log('Presiona Ctrl+C para cerrar los procesos iniciados por este lanzador.');
}

async function shutdown() {
  log('Cerrando procesos iniciados por el lanzador...');
  await stopApplication();
  process.exit(0);
}

process.once('SIGINT', () => { void shutdown(); });
process.once('SIGTERM', () => { void shutdown(); });
process.once('SIGBREAK', () => { void shutdown(); });

main().catch(error => {
  console.error(`[Lanzador] ${error.message}`);
  void stopApplication();
  process.exit(1);
});
