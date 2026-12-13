const fs = require('fs');
const path = require('path');

const CONFIG_PATH = path.resolve(__dirname, '../config.json');

const defaultConfig = {
  aiEnabled: false,
  operationMode: 'ai_bot', // 'ai_bot' | 'crm'
  provider: 'oauth-proxy', // 'oauth-proxy' | 'openclaw' | 'openai-api' | 'custom'
  proxyUrl: 'http://127.0.0.1:10531/v1',
  apiKey: '',
  model: 'gpt-6-luna',
  systemPrompt: 'Eres un asistente de WhatsApp servicial, conciso y amigable. Responde de forma clara y directa.',
  autoReplyPrefix: '🤖 ',
  autoRejectCalls: false,
  autoReplyOnCall: true,
  callReplyMessage: 'Hola, por el momento no puedo atender llamadas. Escríbeme tu consulta por aquí y te respondo enseguida.'
};

const ALLOWED_PROVIDERS = new Set(['oauth-proxy', 'openclaw', 'openai-api', 'custom']);
const ALLOWED_MODES = new Set(['ai_bot', 'crm']);
const MAX_LENGTHS = {
  proxyUrl: 2048,
  apiKey: 512,
  model: 160,
  systemPrompt: 4000,
  autoReplyPrefix: 100,
  callReplyMessage: 1000
};

function assertString(value, field) {
  if (typeof value !== 'string' || value.length > MAX_LENGTHS[field]) {
    throw new Error(`Valor inválido para "${field}".`);
  }
  return value;
}

function validateProxyUrl(value) {
  const url = new URL(assertString(value, 'proxyUrl'));
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('"proxyUrl" debe ser una URL HTTP(S) sin credenciales incrustadas.');
  }
  return url.toString().replace(/\/$/, '');
}

function validateConfigUpdate(newConfig) {
  if (!newConfig || typeof newConfig !== 'object' || Array.isArray(newConfig)) {
    throw new Error('La configuración debe ser un objeto JSON.');
  }

  const allowedFields = new Set(Object.keys(defaultConfig));
  const update = {};
  for (const [key, value] of Object.entries(newConfig)) {
    if (!allowedFields.has(key)) {
      throw new Error(`El campo "${key}" no está permitido.`);
    }
    if (key === 'aiEnabled' || key === 'autoRejectCalls' || key === 'autoReplyOnCall') {
      if (typeof value !== 'boolean') throw new Error(`"${key}" debe ser booleano.`);
      update[key] = value;
    } else if (key === 'operationMode') {
      if (typeof value !== 'string' || !ALLOWED_MODES.has(value)) {
        throw new Error('Modo operativo no permitido. Usa "ai_bot" o "crm".');
      }
      update[key] = value;
    } else if (key === 'provider') {
      if (typeof value !== 'string' || !ALLOWED_PROVIDERS.has(value)) {
        throw new Error('Proveedor de IA no permitido.');
      }
      update[key] = value;
    } else if (key === 'proxyUrl') {
      update[key] = validateProxyUrl(value);
    } else if (key === 'model') {
      if (!assertString(value, key).trim()) throw new Error('Selecciona un modelo antes de guardar.');
      update[key] = value.trim();
    } else {
      update[key] = assertString(value, key);
    }
  }
  return update;
}

function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const data = fs.readFileSync(CONFIG_PATH, 'utf-8');
      return { ...defaultConfig, ...JSON.parse(data) };
    }
  } catch (err) {
    console.error('Error al cargar config.json:', err.message);
  }
  return { ...defaultConfig };
}

function saveConfig(newConfig) {
  try {
    const current = loadConfig();
    const patch = validateConfigUpdate(newConfig);
    if (patch.operationMode === 'crm' && patch.aiEnabled === undefined) {
      patch.aiEnabled = false;
    } else if (patch.operationMode === 'ai_bot' && patch.aiEnabled === undefined) {
      patch.aiEnabled = true;
    }
    const updated = { ...current, ...patch };
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(updated, null, 2), 'utf-8');
    return updated;
  } catch (err) {
    console.error('Error al guardar config.json:', err.message);
    throw err;
  }
}

module.exports = { loadConfig, saveConfig, defaultConfig, validateConfigUpdate };
