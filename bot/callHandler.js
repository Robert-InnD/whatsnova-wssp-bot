const { historyContact } = require('./messageHandler');

function createCallHandler({ getClient, loadConfig, saveChatMessage, addLog = () => {} }) {
  return async function onIncomingCall(call) {
    if (!call || call.isGroup) return;
    const peerJid = String(call.peerJid || call.from || '').trim();
    if (!peerJid) return;
    const contact = historyContact(peerJid);
    const isVideo = Boolean(call.isVideo);
    const mediaType = isVideo ? 'videocall' : 'call';
    const label = isVideo ? '[Videollamada entrante]' : '[Llamada entrante]';
    const config = loadConfig();
    const client = getClient();

    let rejected = false;
    if (config.autoRejectCalls && client && typeof client.rejectCall === 'function' && call.id) {
      try {
        await client.rejectCall(call.id);
        rejected = true;
      } catch (error) {
        addLog('error', `No se pudo rechazar la llamada de ${contact}: ${error.message}`);
      }
    }

    const content = rejected ? `${label} (rechazada automáticamente)` : label;
    saveChatMessage(contact, 'user', content, 'call', {
      type: mediaType,
      name: isVideo ? 'Videollamada' : 'Llamada'
    });
    addLog('msg_in', `De ${contact}: ${content}`);

    const replyText = typeof config.callReplyMessage === 'string' ? config.callReplyMessage.trim() : '';
    if (config.autoReplyOnCall && replyText && client && typeof client.sendText === 'function') {
      try {
        await client.sendText(peerJid, replyText);
        saveChatMessage(contact, 'assistant', replyText, 'call_reply');
        addLog('msg_out', `Respuesta automática por llamada a ${contact}`);
      } catch (error) {
        addLog('error', `No se pudo enviar respuesta por llamada a ${contact}: ${error.message}`);
      }
    }
  };
}

module.exports = { createCallHandler };
