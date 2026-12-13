/**
 * bot/whatsapp.js
 * Sesión de WhatsApp con WPPConnect, soporte de QR en memoria y disco,
 * logs en tiempo real y conexión con el proxy de IA Codex.
 */

const wppconnect = require('@wppconnect-team/wppconnect');
const path = require('path');
const fs = require('fs');
const { getAIReply } = require('./aiService');
const { loadConfig } = require('./config');
const { saveChatMessage, saveContactName, getContact, getMediaAssets, getMediaAsset, DATA_DIR, INBOUND_DIR } = require('./chatHistory');
const { saveInboundMedia } = require('./inboundMedia');
const { createCallHandler } = require('./callHandler');
const { chooseMedia, sendLibraryAsset } = require('./mediaService');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');

const SESSION_NAME = 'wssp-bot-session';
const QR_PATH = path.resolve(__dirname, '../qr/qr.png');

let client = null;
let startingPromise = null;
const { createMessageHandler, historyContact } = require('./messageHandler');

const state = {
  status: 'DISCONNECTED', // DISCONNECTED | INITIALIZING | QRCODE | CONNECTED | ERROR
  sessionName: SESSION_NAME,
  connected: false,
  qrBase64: null,
  attempts: 0,
  userPhone: null,
  lastError: null,
  lastUpdated: new Date().toISOString()
};

// Historial de eventos / mensajes recientes (máximo 100)
const logs = [];

function addLog(type, message, meta = {}) {
  const item = {
    id: Date.now() + Math.random().toString(36).substring(2, 5),
    time: new Date().toLocaleTimeString(),
    type, // 'info' | 'qr' | 'msg_in' | 'msg_out' | 'error' | 'ai'
    message,
    meta
  };
  logs.unshift(item);
  if (logs.length > 100) logs.pop();
  console.log(`[${item.time}] [${type.toUpperCase()}] ${message}`);
}

function getClient() {
  return client;
}

function getState() {
  return { ...state, clientReady: Boolean(client) };
}

function getLogs() {
  return logs;
}

/**
 * Enviar mensaje saliente a través del bot
 */
async function sendMessage(to, text, mediaId = null) {
  if (!client) {
    throw new Error('El bot no está conectado a WhatsApp.');
  }

  // Mantener identificadores de conversaciones existentes (por ejemplo @lid)
  // y normalizar solo números escritos manualmente desde el CRM.
  const rawRecipient = String(to || '').trim();
  let formatted = rawRecipient.includes('@')
    ? rawRecipient
    : `${rawRecipient.replace(/[^0-9]/g, '')}@c.us`;
  if (formatted === '@c.us') {
    throw new Error('Ingresa un número o contacto válido.');
  }

  let result;
  let savedText = text;
  if (mediaId != null) {
    const asset = getMediaAsset(mediaId);
    if (!asset) throw new Error('No se encontró el archivo en la biblioteca.');
    const filename = await sendLibraryAsset(client, formatted, asset, UPLOAD_DIR, text || '');
    savedText = [`📎 ${filename}`, text].filter(Boolean).join('\n');
  } else {
    result = await client.sendText(formatted, text);
  }
  saveChatMessage(historyContact(formatted), 'assistant', savedText, 'manual');
  addLog('msg_out', `Para ${formatted}: ${savedText}`);
  return { recipient: historyContact(formatted), result };
}

const onMessage = createMessageHandler({
  getClient, loadConfig, getAIReply, saveChatMessage, saveContactName, getContact,
  downloadMedia: (activeClient, msg) => saveInboundMedia(activeClient, msg, INBOUND_DIR),
  getMediaAssets, chooseMedia,
  sendMedia: (activeClient, to, asset) => sendLibraryAsset(activeClient, to, asset, UPLOAD_DIR), addLog
});

const onIncomingCall = createCallHandler({ getClient, loadConfig, saveChatMessage, addLog });

/**
 * Inicializar la sesión de WhatsApp
 */
async function startWhatsApp() {
  const sessionsDir = path.resolve(__dirname, '../sessions');
  const qrDir = path.resolve(__dirname, '../qr');

  if (!fs.existsSync(qrDir)) {
    fs.mkdirSync(qrDir, { recursive: true });
  }

  state.status = 'INITIALIZING';
  state.lastError = null;
  state.qrBase64 = null;
  state.lastUpdated = new Date().toISOString();
  addLog('info', 'Iniciando Puppeteer y WhatsApp Web...');

  try {
    client = await wppconnect.create({
      session: SESSION_NAME,
      folderNameToken: sessionsDir,

      catchQR: async (base64QrImg, asciiQR, attempts, urlCode) => {
        state.status = 'QRCODE';
        state.qrBase64 = base64QrImg;
        state.attempts = attempts;
        state.lastUpdated = new Date().toISOString();

        // Guardar PNG en disco
        try {
          const base64Data = base64QrImg.replace(/^data:image\/png;base64,/, '');
          fs.writeFileSync(QR_PATH, Buffer.from(base64Data, 'base64'));
          addLog('qr', `Nuevo código QR generado (intento ${attempts}). Listo para escanear en pantalla o disco.`);
        } catch (e) {
          addLog('error', `No se pudo guardar qr.png: ${e.message}`);
        }
      },

      statusFind: (statusSession, session) => {
        state.lastUpdated = new Date().toISOString();
        addLog('info', `Estado de sesión [${session}]: ${statusSession}`);

        if (statusSession === 'inChat' || statusSession === 'isLogged') {
          state.status = 'INITIALIZING';
          state.connected = false;
          state.qrBase64 = null;
        } else if (statusSession === 'notLogged') {
          state.status = 'QRCODE';
          state.connected = false;
        } else if (statusSession === 'browserClose' || statusSession === 'qrReadFail') {
          state.status = 'DISCONNECTED';
          state.connected = false;
        }
      },

      puppeteerOptions: {
        headless: true,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-accelerated-2d-canvas',
          '--no-first-run',
          '--no-zygote',
          '--disable-gpu'
        ]
      },

      autoClose: 0, // No cerrar automáticamente para dar tiempo al usuario
      disableWelcome: true,
      updatesLog: false,
      tokenStore: 'file'
    });

    // Obtener información del usuario conectado
    try {
      const hostDevice = await client.getHostDevice();
      if (hostDevice && hostDevice.id) {
        state.userPhone = hostDevice.id.user || hostDevice.id._serialized;
        addLog('info', `Vinculado al número: +${state.userPhone}`);
      }
    } catch (e) {
      // Ignorar si getHostDevice aún no está listo
    }

    // Registrar listener de mensajes
    client.onMessage(onMessage);

    // Registrar listener de llamadas entrantes
    if (typeof client.onIncomingCall === 'function') {
      client.onIncomingCall(onIncomingCall);
    }

    // Listener de cambios de estado
    client.onStateChange((stateName) => {
      addLog('info', `Cambio de estado: ${stateName}`);
      if (['CONFLICT', 'UNPAIRED', 'UNLAUNCHED'].includes(stateName)) {
        state.status = 'DISCONNECTED';
        state.connected = false;
        addLog('error', 'Sesión terminada o desvinculada');
      }
    });

    state.status = 'CONNECTED';
    state.connected = true;
    state.qrBase64 = null;
    state.lastUpdated = new Date().toISOString();
    addLog('info', '✅ Conexión establecida con éxito con WhatsApp Web');

    return client;
  } catch (err) {
    state.status = 'ERROR';
    state.connected = false;
    state.qrBase64 = null;
    state.lastUpdated = new Date().toISOString();
    state.lastError = /phone not connected/i.test(err.message)
      ? 'El teléfono no está conectado. Comprueba que tenga conexión a Internet y vuelve a intentar.'
      : 'No se pudo conectar WhatsApp. Vuelve a intentar y revisa la sesión en tu teléfono.';
    addLog('error', `Error al iniciar WhatsApp: ${err.message}`);
    throw err;
  }
}

function requestWhatsAppStart() {
  if (client && state.connected) return { started: false, message: 'WhatsApp ya está conectado.' };
  if (startingPromise) return { started: false, message: 'La conexión ya está en curso.' };
  startingPromise = (async () => {
    if (client) await stopWhatsApp();
    await startWhatsApp();
  })().catch(error => {
    state.status = 'ERROR';
    state.connected = false;
    state.lastError ||= 'No se pudo reiniciar WhatsApp. Cierra el bot y vuelve a intentarlo.';
    addLog('error', `Fallo al conectar WhatsApp: ${error.message}`);
  }).finally(() => { startingPromise = null; });
  return { started: true, message: 'Intentando conectar WhatsApp.' };
}

async function stopWhatsApp() {
  await onMessage.flush();
  if (!client) return;
  const activeClient = client;
  client = null;
  state.status = 'DISCONNECTED';
  state.connected = false;
  state.lastUpdated = new Date().toISOString();
  if (typeof activeClient.close === 'function') {
    await activeClient.close();
  }
}

module.exports = {
  startWhatsApp,
  requestWhatsAppStart,
  getClient,
  getState,
  getLogs,
  sendMessage,
  stopWhatsApp,
  QR_PATH
};
