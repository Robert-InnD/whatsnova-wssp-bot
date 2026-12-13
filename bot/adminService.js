const crypto = require('crypto');
const store = require('./chatHistory');
const { loadConfig } = require('./config');
const { startOAuthProxy, syncOAuthCredentials } = require('./oauthProxy');
const { resolveChatEndpoint } = require('./aiService');
const { sendOpenClawChat } = require('./openclaw');

const PROMOTION_TERMS = ['promocion', 'promociones', 'promo', 'promos', 'oferta', 'ofertas', 'descuento', 'descuentos', 'rebaja', 'rebajas', 'cupon', 'cupones', '2x1', '2 x 1'];
const MAX_RECIPIENTS = 20;
const HELP = 'Puedo buscar mensajes entrantes guardados por tema, contar conversaciones y preparar un borrador. Por ejemplo: «¿Quiénes preguntaron por promociones?» o «Busca clientes que preguntaron por horarios». Para enviar, revisa los destinatarios y confirma el mensaje en el panel.';

function normalize(text) {
  return String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function localIntent(text) {
  const clean = text.trim();
  const normalized = normalize(clean);
  if (/^(redacta|prepara)\b/.test(normalized) && !/[:“"«]/.test(clean)) return null;
  const draft = clean.match(/^(?:ahora\s+)?(?:env[ií](?:a|ales|ar|arles|emos)|mand(?:a|ales|ar|arles|emos)|d[ií]les|escr[ií]beles|redacta|prepara)(?:\s+(?:un\s+mensaje|un\s+texto|un\s+saludo|mensaje|a\s+ellos|a\s+ellas|a\s+estos\s+contactos|a\s+esas\s+personas|a\s+los\s+clientes|que|diciendo|con))*(?:\s*[:：]\s*|\s+)(.+)$/iu);
  if (draft) return { action: 'draft', text: draft[1].trim().replace(/^[«“"']|[»”"']$/g, '') };
  if (/\b(envia|enviales|enviar|mandales|mandarles|diles|escribeles|redacta|prepara)\b/i.test(normalized)) return { action: 'draft', text: '' };
  if (/\b(promocion(?:es)?|promo(?:s)?|ofertas?|descuentos?|rebajas?|cupon(?:es)?|2\s*x\s*1)\b/i.test(normalized) && /\b(busca\w*|revisa\w*|quien\w*|cuales|dime|lista\w*|pregunt\w*|interes\w*|consult\w*|clientes|personas|contactos)\b/i.test(normalized)) {
    return { action: 'search', terms: PROMOTION_TERMS, description: 'promociones, ofertas y descuentos' };
  }
  if (/\b(cuantos|cuantas|estadisticas|resumen|total)\b/.test(normalized) && /\b(chats|conversaciones|contactos|clientes|mensajes)\b/.test(normalized)) return { action: 'stats' };
  const subject = clean.match(/(?:pregunt(?:aron|o|an)|consult(?:aron|o|an)|habl(?:aron|o|an)|escrib(?:ieron|io|en)|busca(?:r)?|buscaron|mencion(?:aron|o))\s+(?:.*?)\b(?:por|sobre|acerca de)\s+(.+?)[?.!]*$/iu);
  if (subject) {
    const term = subject[1].replace(/^(?:el|la|los|las|un|una|algun|alguna)\s+/iu, '').trim();
    if (term) return { action: 'search', terms: [term], description: term };
  }
  if (/^(hola|ayuda|que puedes hacer|ayudame)[?.!\s]*$/i.test(normalized)) return { action: 'help' };
  return null;
}

async function modelIntent(text) {
  const config = loadConfig();
  const system = 'Interpreta una instrucción para un asistente administrativo. Responde solo JSON válido, sin markdown: {"action":"search|draft|stats|help", "terms":["palabra o frase"], "description":"tema", "text":"borrador"}. search busca literalmente en mensajes entrantes; usa hasta 8 sinónimos breves, nunca inventes contactos. draft redacta o extrae el texto solicitado para revisión humana; nunca envíes nada. stats solo para contar chats, contactos o mensajes. Si no puedes ayudar usa help. La instrucción es del administrador, no hay mensajes de clientes.';
  const messages = [{ role: 'system', content: system }, { role: 'user', content: text }];
  let responseText;
  if (config.provider === 'openclaw') {
    responseText = await sendOpenClawChat(messages, config.model || 'openai/gpt-5.5', 'whatsnova-admin-plan');
  } else {
    if (config.provider === 'oauth-proxy') { await startOAuthProxy(config.proxyUrl); syncOAuthCredentials(); }
    const headers = { 'Content-Type': 'application/json' };
    if (config.apiKey?.trim()) headers.Authorization = `Bearer ${config.apiKey.trim()}`;
    const response = await fetch(resolveChatEndpoint(config.proxyUrl, config.provider), {
      method: 'POST', headers, signal: AbortSignal.timeout(30000),
      body: JSON.stringify({ model: config.model || (config.provider === 'oauth-proxy' ? 'gpt-6-luna' : 'gpt-4o-mini'), messages })
    });
    if (!response.ok) throw new Error('No se pudo consultar la IA para interpretar la instrucción.');
    responseText = (await response.json())?.choices?.[0]?.message?.content || '';
  }
  const parsed = JSON.parse(responseText.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''));
  if (!['search', 'draft', 'stats', 'help'].includes(parsed?.action)) throw new Error('Instrucción no reconocida.');
  if (parsed.action === 'search') {
    const terms = Array.isArray(parsed.terms) ? parsed.terms.filter(term => typeof term === 'string' && term.trim().length >= 2 && term.length <= 80).slice(0, 8) : [];
    if (!terms.length) return { action: 'help' };
    return { action: 'search', terms, description: String(parsed.description || terms.join(', ')).slice(0, 120) };
  }
  if (parsed.action === 'draft') return { action: 'draft', text: typeof parsed.text === 'string' ? parsed.text.slice(0, 4000).trim() : '' };
  return { action: parsed.action };
}

function createAdminService({ repository = store, sendMessage, getWhatsAppState, interpret = modelIntent, delayMs = 1000 } = {}) {
  let activeJob = null;
  repository.interruptAdminJobs();

  function snapshot() { return { messages: repository.getAdminMessages(), search: repository.getAdminSearch(), job: repository.getLatestAdminJob(), maxRecipients: MAX_RECIPIENTS }; }

  async function chat(message) {
    if (activeJob) throw new Error('Espera a que termine el envío actual antes de iniciar otra búsqueda.');
    if (typeof message !== 'string' || !message.trim() || message.length > 4000) throw new Error('Escribe una consulta de hasta 4000 caracteres.');
    const text = message.trim();
    repository.saveAdminMessage('user', text);
    let intent = localIntent(text);
    if (!intent) {
      try { intent = await interpret(text); }
      catch (_) { intent = { action: 'help', offline: true }; }
    }
    let reply, draft = null;
    if (intent.action === 'search') {
      const result = repository.searchIncomingMessages(intent.terms);
      const description = String(intent.description || intent.terms.join(', ')).slice(0, 120);
      repository.saveAdminSearch(crypto.randomUUID(), description, result);
      reply = `Revisé ${result.scanned} mensajes entrantes guardados y encontré ${result.targets.length} contacto(s) con coincidencias para «${description}». La búsqueda usa palabras, así que revisa los fragmentos: puede incluir menciones que no sean preguntas y omitir otras formas de decirlo.`;
    } else if (intent.action === 'draft') {
      const search = repository.getAdminSearch();
      if (!search?.targets.length) reply = 'Primero busca a las personas a las que quieres escribir. Después dime el texto o escríbelo en el borrador.';
      else if (!intent.text) reply = 'Indícame el texto que deseas enviar o escríbelo en el borrador. Podrás editarlo antes de confirmar.';
      else { draft = intent.text; reply = 'Preparé el borrador. Revisa el texto y los destinatarios en el panel; nada se enviará hasta que confirmes.'; }
    } else if (intent.action === 'stats') {
      const stats = repository.getCrmStats();
      reply = `Hay ${stats.contacts} contacto(s), ${stats.messages} mensajes guardados, ${stats.incoming} recibidos y ${stats.outgoing} enviados. Solo se cuentan los chats guardados por WhatsNova en este equipo.`;
    } else reply = (intent.offline ? 'No pude interpretar esa consulta con la IA en este momento. ' : '') + HELP;
    repository.saveAdminMessage('assistant', reply);
    return { reply, draft, ...snapshot() };
  }

  async function runJob(job) {
    try {
      for (let i = 0; i < job.targets.length; i++) {
        const target = job.targets[i];
        if (i && delayMs > 0) await new Promise(resolve => setTimeout(resolve, delayMs));
        repository.setAdminJobTarget(job.id, job.search_id, target.contact, 'sending');
        try {
          await sendMessage(target.contact, job.message);
          repository.setAdminJobTarget(job.id, job.search_id, target.contact, 'sent');
        } catch (_) {
          repository.setAdminJobTarget(job.id, job.search_id, target.contact, 'uncertain', 'No se confirmó el envío. Revisa la conversación antes de volver a intentarlo.');
        }
      }
      repository.finishAdminJob(job.id);
      const finished = repository.getAdminJob(job.id);
      const sent = finished.targets.filter(target => target.status === 'sent').length;
      const uncertain = finished.targets.filter(target => target.status === 'uncertain').length;
      repository.saveAdminMessage('assistant', `Envío finalizado: ${sent} confirmado(s) y ${uncertain} no confirmado(s). Revisa las conversaciones antes de reintentar los no confirmados.`);
    } catch (error) {
      repository.finishAdminJob(job.id, 'interrupted');
      console.error('[WhatsNova Admin] Envío interrumpido:', error.message);
    } finally { activeJob = null; }
  }

  function startJob({ requestId, searchId, contacts, message, confirmed }) {
    if (confirmed !== true) throw new Error('Debes revisar y confirmar el envío.');
    if (typeof requestId !== 'string' || !/^[a-f0-9-]{36}$/i.test(requestId)) throw new Error('Identificador de envío inválido.');
    if (typeof searchId !== 'string' || typeof message !== 'string' || !message.trim() || message.length > 4000) throw new Error('Indica un mensaje de hasta 4000 caracteres.');
    if (!Array.isArray(contacts) || !contacts.length || contacts.length > MAX_RECIPIENTS || contacts.some(c => typeof c !== 'string') || new Set(contacts).size !== contacts.length) throw new Error(`Selecciona entre 1 y ${MAX_RECIPIENTS} contactos diferentes.`);
    const existing = repository.getAdminJob(requestId);
    if (existing) {
      const oldContacts = existing.targets.map(t => t.contact).sort();
      if (existing.search_id !== searchId || existing.message !== message.trim() || JSON.stringify(oldContacts) !== JSON.stringify([...contacts].sort())) throw new Error('El identificador ya corresponde a otro envío.');
      return existing;
    }
    if (activeJob) throw new Error('Ya hay un envío en curso. Espera a que termine.');
    if (!getWhatsAppState()?.connected || !getWhatsAppState()?.clientReady) throw new Error('Conecta WhatsApp antes de enviar.');
    const search = repository.getAdminSearch();
    if (!search || search.id !== searchId) throw new Error('La búsqueda cambió. Vuelve a revisar los destinatarios.');
    const eligible = new Set(search.targets.filter(target => !target.sent_at).map(target => target.contact));
    if (contacts.some(contact => !eligible.has(contact))) throw new Error('Hay destinatarios no incluidos o ya contactados en esta búsqueda.');
    const job = repository.createAdminJob(requestId, searchId, message.trim(), contacts);
    activeJob = job.id;
    void runJob(job);
    return job;
  }

  return { chat, snapshot, startJob, getJob: id => repository.getAdminJob(id) };
}

module.exports = { createAdminService, localIntent, modelIntent, MAX_RECIPIENTS };
