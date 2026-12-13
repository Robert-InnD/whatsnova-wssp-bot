/**
 * wssp-bot - WhatsApp Bot con WPPConnect
 * Punto de entrada principal
 */

const { requestWhatsAppStart, stopWhatsApp } = require('./bot/whatsapp');
const { startServer } = require('./routes/server');
const { loadConfig } = require('./bot/config');
const { startOAuthProxy, stopOAuthProxy } = require('./bot/oauthProxy');

let server = null;
let started = false;

async function startApplication() {
  if (started) return;
  console.log('🤖 Iniciando wssp-bot...');

  const config = loadConfig();
  if (config.provider === 'oauth-proxy') {
    try {
      await startOAuthProxy(config.proxyUrl);
    } catch (proxyError) {
      console.warn(`[OAuth Proxy] Advertencia: ${proxyError.message}. El servidor web se iniciará normalmente.`);
    }
  }

  server = startServer();
  started = true;
  requestWhatsAppStart();
}

async function stopApplication() {
  if (!started && !server) return;
  started = false;
  await stopWhatsApp().catch(error => console.error('[WhatsApp] Error al cerrar:', error.message));
  await new Promise(resolve => server ? server.close(resolve) : resolve());
  server = null;
  await stopOAuthProxy().catch(error => console.error('[OAuth] Error al cerrar:', error.message));
}

if (require.main === module) {
  startApplication().catch(error => {
    console.error(`Error al iniciar wssp-bot: ${error.message}`);
    process.exit(1);
  });
}

module.exports = { startApplication, stopApplication };

