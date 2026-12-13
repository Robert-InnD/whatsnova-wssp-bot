// Procesa los mensajes de cada contacto en orden, sin bloquear otros contactos.
function historyContact(recipient) {
  return String(recipient || '').trim().replace(/@c\.us$/, '');
}

// Solo guarda presentaciones explícitas y breves; no intenta adivinar nombres.
function introducedName(body) {
  const match = body.match(/^(?:hola[,!¡]?\s+)?(?:me llamo|mi nombre es)\s+(.+?)[.!]?$/iu);
  const name = match?.[1] || '';
  return /^[\p{L}\p{M}'’-]+(?:\s+\p{Lu}[\p{L}\p{M}'’-]*){0,2}$/u.test(name) && name.length <= 120 ? name : '';
}

function splitReply(reply) {
  const paragraphs = String(reply || '').split(/\n\s*\n/).map(part => part.trim()).filter(Boolean);
  return paragraphs.length <= 3 ? paragraphs : [paragraphs[0], paragraphs[1], paragraphs.slice(2).join('\n\n')];
}

const NON_TEXT_LABELS = {
  ptt: '[Nota de voz recibida]',
  audio: '[Audio recibido]',
  image: '[Imagen recibida]',
  video: '[Video recibido]',
  document: '[Documento recibido]',
  sticker: '[Sticker recibido]'
};

function isRawBase64Image(body) {
  return typeof body === 'string' && /^(?:\/9j\/|iVBORw0KGgo|R0lGOD|UklGR)[A-Za-z0-9+/=\r\n]{80,}$/.test(body.trim());
}

function isNonTextMessage(message) {
  const type = String(message?.type || '').toLowerCase();
  if (NON_TEXT_LABELS[type]) return true;
  if (isRawBase64Image(message?.body)) return true;
  return false;
}

function describeNonTextMessage(message) {
  const type = String(message?.type || '').toLowerCase();
  if (NON_TEXT_LABELS[type]) return NON_TEXT_LABELS[type];
  if (isRawBase64Image(message?.body)) return NON_TEXT_LABELS.image;
  return '';
}

function mediaNoticeFor(type, name) {
  if (type === 'sticker') return '';
  if (type === 'ptt' || type === 'audio') {
    return 'Recibí tu nota de voz. Por ahora solo puedo responder mensajes de texto; un agente podrá escucharla desde la bandeja o si me escribes tu consulta te ayudo enseguida.';
  }
  if (type === 'image') {
    return 'Recibí tu imagen. Ya quedó guardada para revisión; si tienes una consulta sobre ella, escríbela aquí y te ayudo.';
  }
  if (type === 'video') {
    return 'Recibí tu video. Ya quedó guardado para revisión; si deseas, cuéntame por texto en qué te puedo ayudar.';
  }
  if (type === 'document') {
    const label = name ? ` (${name})` : '';
    return `Recibí tu documento${label}. Ya quedó guardado para revisión; un agente podrá abrirlo en la bandeja o si deseas me puedes indicar tu consulta por texto.`;
  }
  return 'Recibí tu archivo multimedia. Si me escribes tu consulta por texto, te ayudo enseguida.';
}

function createMessageHandler({ getClient, loadConfig, getAIReply, saveChatMessage, saveContactName = () => {},
  getContact = () => null, downloadMedia = null, getMediaAssets = () => [], chooseMedia = () => null, sendMedia = async () => {}, addLog,
  batchDelayMs = 4000, maxBatchWaitMs = 12000 }) {
  const pending = new Map();
  const batches = new Map();
  const pendingMedia = new Map();

  async function processBatch(messages) {
    const from = messages[0].from;
    const contact = historyContact(from);
    const parts = messages.map(message => message.body.trim());
    const body = parts.join('\n');
    const client = getClient();
    const sendText = async (text, source) => {
      await client.sendText(from, text);
      saveChatMessage(contact, 'assistant', text, source);
    };
    try {
      for (let i = 0; i < messages.length; i++) {
        const message = messages[i];
        addLog('msg_in', `De ${contact}: ${parts[i]}`);
        saveChatMessage(contact, 'user', parts[i], 'whatsapp');
        const profileName = message.sender?.name || message.sender?.pushname;
        if (typeof profileName === 'string' && profileName.trim() && profileName.length <= 120 && /\p{L}/u.test(profileName)) {
          saveContactName(contact, profileName, 'whatsapp');
        }
        const name = introducedName(parts[i]);
        if (name) saveContactName(contact, name, 'customer');
      }
      if (!client) {
        addLog('error', `No se pudo responder a ${contact}: WhatsApp está desconectado.`);
        return;
      }
      if (!loadConfig().aiEnabled) return;
      if (getContact(contact)?.ai_paused) {
        addLog('info', `IA en pausa para ${contact}: mensaje guardado para atención manual.`);
        return;
      }
      if (body.length > 4000) {
        await sendText('⚠️ Tu mensaje es demasiado largo. Envía una consulta de hasta 4000 caracteres.', 'error');
        return;
      }
      const assets = getMediaAssets();
      const choices = pendingMedia.get(from);
      const chosenAssets = choices ? assets.filter(asset => choices.includes(asset.id)) : null;
      let media = chosenAssets ? chooseMedia(body, chosenAssets, true) : null;
      const individual = parts.map(part => chooseMedia(part, assets)).filter(Boolean);
      const distinctFiles = [...new Map(individual.filter(item => item.kind === 'send').map(item => [item.asset.id, item.asset])).values()];
      if (!media && distinctFiles.length > 1) media = { kind: 'send_many', assets: distinctFiles };
      if (!media) media = chooseMedia(body, assets) || individual.find(item => item.kind === 'send') || individual[0];
      pendingMedia.delete(from);
      if (media?.kind === 'send' || media?.kind === 'send_many') {
        const files = media.kind === 'send' ? [media.asset] : media.assets;
        for (const asset of files) {
          await sendText(`Claro, aquí te envío ${asset.original_name}.`, 'media');
          const filename = await sendMedia(client, from, asset);
          saveChatMessage(contact, 'assistant', `📎 ${filename}`, 'media');
          addLog('msg_out', `Archivo enviado a ${contact}: ${filename}`);
        }
        let followUp = '';
        try {
          followUp = await getAIReply(body, contact, { currentMessages: parts, afterMedia: true });
        } catch (error) {
          addLog('error', `No se pudo generar el mensaje complementario: ${error.message}`);
        }
        for (const text of splitReply(followUp || '¿Necesitas ayuda con algo más?')) await sendText(text, 'ai');
        return;
      }
      if (media?.kind === 'clarify' || media?.kind === 'not_found') {
        if (media.kind === 'clarify') pendingMedia.set(from, media.assets.map(asset => asset.id));
        const reply = media.kind === 'clarify'
          ? `¿Cuál de estos archivos deseas? ${media.assets.map(asset => asset.original_name).join('; ')}.`
          : 'No encontré ese archivo en nuestra biblioteca. ¿Puedes indicarme cuál necesitas?';
        await sendText(reply, 'media');
        return;
      }
      addLog('info', `Consultando IA para ${contact}...`);
      let typing = false;
      if (typeof client.startTyping === 'function') {
        try { await client.startTyping(from); typing = true; } catch (_) {}
      }
      let reply;
      try {
        reply = await getAIReply(body, contact, { currentMessages: parts });
      } finally {
        if (typing && typeof client.stopTyping === 'function') {
          try { await client.stopTyping(from); } catch (_) {}
        }
      }
      for (const text of splitReply(reply)) {
        await sendText(text, 'ai');
        addLog('ai', `Respuesta IA a ${contact}: ${text}`);
      }
    } catch (error) {
      addLog('error', `Fallo al procesar mensaje: ${error.message}`);
      try {
        await sendText('⚠️ No puedo responder en este momento. Inténtalo nuevamente en unos minutos.', 'error');
      } catch (sendError) {
        addLog('error', `No se pudo enviar el aviso de error: ${sendError.message}`);
      }
    }
  }

  function queueBatch(messages) {
    const from = messages[0].from;
    const previous = pending.get(from) || Promise.resolve();
    const next = previous.catch(() => {}).then(() => processBatch(messages));
    pending.set(from, next);
    return next.finally(() => { if (pending.get(from) === next) pending.delete(from); });
  }

  function flushBatch(from) {
    const batch = batches.get(from);
    if (!batch) return Promise.resolve();
    clearTimeout(batch.timer);
    batches.delete(from);
    const task = queueBatch(batch.messages);
    task.then(batch.resolve, batch.reject);
    return task;
  }

  async function handleNonTextMessage(message) {
    const label = describeNonTextMessage(message);
    if (!label) return;
    const contact = historyContact(message.from);
    const rawType = String(message.type || '').toLowerCase();
    const type = NON_TEXT_LABELS[rawType] ? rawType : (isRawBase64Image(message.body) ? 'image' : rawType);
    const caption = typeof message.caption === 'string' ? message.caption.trim() : '';
    const client = getClient();
    let mediaMeta = null;
    if (client && typeof downloadMedia === 'function') {
      try {
        mediaMeta = await downloadMedia(client, message);
      } catch (error) {
        addLog('error', `No se pudo descargar archivo entrante (${type}) de ${contact}: ${error.message}`);
      }
    }
    const saved = caption
      ? `${label} ${caption}`
      : (type === 'document' && mediaMeta?.name ? `${label} ${mediaMeta.name}` : label);
    addLog('msg_in', `De ${contact}: ${saved}`);
    saveChatMessage(contact, 'user', saved, 'whatsapp', mediaMeta);
    const profileName = message.sender?.name || message.sender?.pushname;
    if (typeof profileName === 'string' && profileName.trim() && profileName.length <= 120 && /\p{L}/u.test(profileName)) {
      saveContactName(contact, profileName, 'whatsapp');
    }
    if (!client || !loadConfig().aiEnabled || getContact(contact)?.ai_paused) return;
    const notice = mediaNoticeFor(type, mediaMeta?.name || message.filename || '');
    if (!notice) return;
    try {
      await client.sendText(message.from, notice);
      saveChatMessage(contact, 'assistant', notice, 'media_notice');
    } catch (error) {
      addLog('error', `No se pudo responder al archivo multimedia: ${error.message}`);
    }
  }

  function onMessage(message) {
    if (message.fromMe || message.isGroupMsg || typeof message.from !== 'string') return Promise.resolve();
    if (isNonTextMessage(message)) return handleNonTextMessage(message);
    const hasText = typeof message.body === 'string' && message.body.trim().length > 0;
    if (!hasText) return Promise.resolve();
    if (batchDelayMs <= 0) return queueBatch([message]);
    let batch = batches.get(message.from);
    if (batch && (batch.messages.length >= 20 || batch.length + message.body.trim().length + 1 > 4000)) {
      void flushBatch(message.from);
      batch = null;
    }
    if (!batch) {
      batch = { messages: [], length: 0, deadline: Date.now() + maxBatchWaitMs };
      batch.promise = new Promise((resolve, reject) => { batch.resolve = resolve; batch.reject = reject; });
      batches.set(message.from, batch);
    }
    batch.messages.push(message);
    batch.length += message.body.trim().length + (batch.messages.length > 1 ? 1 : 0);
    clearTimeout(batch.timer);
    batch.timer = setTimeout(() => { void flushBatch(message.from); }, Math.max(0, Math.min(batchDelayMs, batch.deadline - Date.now())));
    return batch.promise;
  }

  onMessage.flush = async () => {
    await Promise.all([...batches.keys()].map(flushBatch));
    await Promise.all([...pending.values()]);
  };
  return onMessage;
}

module.exports = { createMessageHandler, historyContact, introducedName, splitReply };
