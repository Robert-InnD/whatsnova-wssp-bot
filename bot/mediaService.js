const fs = require('fs');
const path = require('path');

function normalize(text) {
  return String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}
const ignored = new Set(('el la los las un una unos unas de del por para con me nos tu mi sus su al y o en que cual cuales ' +
  'podrias puedes puede podria porfavor favor quiero quisiera necesito dame envia enviame enviar enviaria enviarias enviaremos ' +
  'manda mandame mandar pasame pasa pasas pasar comparte comparteme compartir muestra muestrame ver mostrar tienes tiene hay ' +
  'foto fotos imagen imagenes fotografia fotografias archivo archivos documento documentos pdf pdfs imagenes imagenes ' +
  'elaborar puedes por favor de lo mi la las los una un algun alguna me tu su').split(' '));
const nouns = /\b(foto|fotos|imagen|imagenes|fotografia|fotografias|archivo|archivos|documento|documentos|pdf|pdfs|carta|cartas|menu|catalogo|catalogos|folleto|folletos|brochure|portafolio)\b/;
const action = /\b(envi\w*|mand\w*|pas\w*|compart\w*|muestr\w*|mostr\w*|quiero|quisiera|necesito|dame|ver|tienes|tiene|podrias|puedes)\b/;
// Una solicitud breve puede omitir el verbo: «¿y la carta?», «¿un PDF?».
const shortRequest = /^(?:y )?(?:(?:el|la|los|las|un|una) )?(?:foto|fotos|imagen|imagenes|fotografia|fotografias|archivo|archivos|documento|documentos|pdf|pdfs|carta|cartas|menu|catalogo|catalogos|folleto|folletos|brochure|portafolio)(?: (?:de|del|en)(?: la| las| los| el)? [a-z0-9]+(?: [a-z0-9]+){0,3})?$/;
const catalogWords = new Set(['carta', 'cartas', 'menu', 'catalogo', 'catalogos', 'folleto', 'folletos', 'brochure', 'portafolio']);

function chooseMedia(message, assets, followUp = false) {
  const text = normalize(message);
  const words = text.split(' ').filter(Boolean);
  const keywords = words.filter(word => word.length > 2 && !ignored.has(word) && !/^envi|^mand|^compart|^muestr|^mostr/.test(word));
  const filenameContains = (asset, word) => {
    const parts = normalize(asset.original_name).split(' ');
    if (catalogWords.has(word)) return parts.some(part => catalogWords.has(part));
    return parts.includes(word);
  };
  const namesMentioned = assets.some(asset => keywords.some(word => filenameContains(asset, word)));
  if (!followUp && (!(action.test(text) || shortRequest.test(text)) || (!nouns.test(text) && !namesMentioned))) return null;
  // Si la persona anuncia que enviará un archivo, no enviar uno de vuelta.
  if (!followUp && /\bte (envio|enviare|mando|mandare|paso|pasare)\b/.test(text)) return null;
  const imageRequested = /\b(foto|fotos|imagen|imagenes|fotografia|fotografias)\b/.test(text);
  const documentRequested = /\b(documento|documentos|pdf|pdfs)\b/.test(text);
  const pdfRequested = /\b(pdf|pdfs)\b/.test(text);
  const candidates = assets.filter(asset => {
    if (pdfRequested) return asset.mime_type === 'application/pdf';
    if (imageRequested && !documentRequested) return asset.mime_type.startsWith('image/');
    if (documentRequested && !imageRequested) return !asset.mime_type.startsWith('image/');
    return true;
  });
  if (!candidates.length) return { kind: 'not_found' };
  const ranked = candidates.map(asset => ({ asset, score: keywords.filter(word => filenameContains(asset, word)).length }));
  const best = Math.max(...ranked.map(item => item.score));
  let matching = best ? ranked.filter(item => item.score === best).map(item => item.asset) : [];
  if (!best && keywords.length) return followUp ? null : { kind: 'not_found' };
  if (!best) matching = candidates;
  if (matching.length === 1) return { kind: 'send', asset: matching[0] };
  return { kind: 'clarify', assets: matching.slice(0, 8) };
}

function assetPath(asset, uploadDir) {
  if (!asset || !asset.stored_name || path.basename(asset.stored_name) !== asset.stored_name) throw new Error('Archivo de biblioteca inválido.');
  const root = fs.realpathSync(uploadDir);
  const target = path.join(root, asset.stored_name);
  const info = fs.lstatSync(target);
  if (!info.isFile() || info.isSymbolicLink() || path.dirname(fs.realpathSync(target)) !== root) throw new Error('No se encontró el archivo de biblioteca.');
  return target;
}

async function sendLibraryAsset(client, to, asset, uploadDir, caption = '') {
  const filename = path.basename(asset.original_name || 'archivo');
  await client.sendFile(to, assetPath(asset, uploadDir), { type: 'auto-detect', filename, mimetype: asset.mime_type, caption });
  return filename;
}

module.exports = { chooseMedia, sendLibraryAsset };
