const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const MAX_INBOUND_BYTES = 15 * 1024 * 1024; // 15 MB

const MIME_TO_EXT = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'audio/ogg': '.ogg',
  'audio/opus': '.opus',
  'audio/mpeg': '.mp3',
  'audio/mp4': '.m4a',
  'audio/wav': '.wav',
  'audio/aac': '.aac',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
  'application/pdf': '.pdf',
  'text/plain': '.txt',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.ms-excel': '.xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'application/vnd.ms-powerpoint': '.ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': '.pptx',
  'application/zip': '.zip'
};

const TYPE_DEFAULT_EXT = {
  sticker: '.webp',
  image: '.jpg',
  ptt: '.ogg',
  audio: '.ogg',
  video: '.mp4',
  document: '.bin'
};

function sanitizeFilename(name) {
  return String(name || '')
    .replace(/[\x00-\x1f\x7f\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
}

function normalizeMime(rawMime) {
  return String(rawMime || '').split(';')[0].trim().toLowerCase();
}

function pickExtension(mime, originalName, messageType) {
  if (MIME_TO_EXT[mime]) return MIME_TO_EXT[mime];
  const ext = path.extname(String(originalName || '')).toLowerCase();
  if (/^\.[a-z0-9]{1,6}$/.test(ext) && Object.values(MIME_TO_EXT).includes(ext)) return ext;
  return TYPE_DEFAULT_EXT[messageType] || '.bin';
}

function decodeBase64Payload(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const trimmed = raw.trim();
  const dataUriMatch = trimmed.match(/^data:([^;,]+);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (dataUriMatch) {
    return {
      mime: normalizeMime(dataUriMatch[1]),
      buffer: Buffer.from(dataUriMatch[2].replace(/\s+/g, ''), 'base64')
    };
  }
  if (/^(?:\/9j\/|iVBORw0KGgo|R0lGOD|UklGR)[A-Za-z0-9+/=\r\n]{80,}$/.test(trimmed)) {
    const mime = trimmed.startsWith('UklGR') ? 'image/webp'
      : trimmed.startsWith('iVBORw0KGgo') ? 'image/png'
        : trimmed.startsWith('R0lGOD') ? 'image/gif'
          : 'image/jpeg';
    return { mime, buffer: Buffer.from(trimmed.replace(/\s+/g, ''), 'base64') };
  }
  return null;
}

async function resolveMediaBuffer(client, message) {
  // 1) decryptFile (mejor opción para imágenes en alta resolución, audios y documentos)
  if (typeof client?.decryptFile === 'function') {
    try {
      const buf = await client.decryptFile(message);
      if (Buffer.isBuffer(buf) && buf.length > 0) return { buffer: buf, mime: '' };
    } catch (_) {
      // Continuar con fallbacks (p. ej. stickers en WPPConnect)
    }
  }
  // 2) downloadMedia (funciona muy bien para stickers y medios en caché de WhatsApp Web)
  if (typeof client?.downloadMedia === 'function') {
    try {
      const data = await client.downloadMedia(message);
      if (Buffer.isBuffer(data) && data.length > 0) return { buffer: data, mime: '' };
      const decoded = decodeBase64Payload(data);
      if (decoded && decoded.buffer.length > 0) return decoded;
    } catch (_) {
      // Continuar con último fallback
    }
  }
  // 3) Miniatura o payload base64 embebido en message.body
  const fallback = decodeBase64Payload(message?.body);
  if (fallback && fallback.buffer.length > 0) return fallback;
  return null;
}

async function saveInboundMedia(client, message, inboundDir) {
  const type = String(message?.type || '').toLowerCase();
  if (!['sticker', 'image', 'ptt', 'audio', 'video', 'document'].includes(type)) return null;
  if (!client) return null;

  const resolved = await resolveMediaBuffer(client, message);
  if (!resolved || !Buffer.isBuffer(resolved.buffer) || resolved.buffer.length === 0) {
    throw new Error(`No se pudo obtener el archivo multimedia (${type}).`);
  }
  const { buffer } = resolved;
  if (buffer.length > MAX_INBOUND_BYTES) {
    throw new Error('El archivo recibido supera el límite local de 15 MB.');
  }

  fs.mkdirSync(inboundDir, { recursive: true });
  const mime = resolved.mime || normalizeMime(message.mimetype) || (type === 'sticker' ? 'image/webp' : type === 'ptt' ? 'audio/ogg' : 'application/octet-stream');
  const rawName = sanitizeFilename(message.filename || message.mediaData?.filename || '');
  const ext = pickExtension(mime, rawName, type);
  const storedName = `${crypto.randomUUID()}${ext}`;
  const target = path.resolve(inboundDir, storedName);
  if (!target.startsWith(`${path.resolve(inboundDir)}${path.sep}`)) {
    throw new Error('Ruta de destino inválida.');
  }

  fs.writeFileSync(target, buffer);
  return {
    url: `/inbound/${encodeURIComponent(storedName)}`,
    type,
    name: rawName || `${type}${ext}`,
    mime
  };
}

module.exports = { saveInboundMedia, MAX_INBOUND_BYTES, sanitizeFilename, pickExtension };
