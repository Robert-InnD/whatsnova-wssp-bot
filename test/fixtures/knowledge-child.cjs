const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const store = require('../../bot/chatHistory');
const { extractAsset, createMediaAnalyzer } = require('../../bot/mediaAnalysis');

function makePdf(text) {
  const stream = `BT /F1 12 Tf 40 750 Td (${text}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`
  ];
  let output = '%PDF-1.4\n';
  const positions = [0];
  objects.forEach((obj, index) => { positions.push(Buffer.byteLength(output)); output += `${index + 1} 0 obj\n${obj}\nendobj\n`; });
  const xref = Buffer.byteLength(output);
  output += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of positions.slice(1)) output += `${String(offset).padStart(10, '0')} 00000 n \n`;
  output += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(output);
}

(async () => {
  const manual = store.saveBusinessKnowledge({ title: 'Clases de química', content: 'Asesoría personalizada. Precio S/ 75.', active: true });
  assert.match(store.getBusinessAIContext('química'), /Precio S\/ 75/);
  store.saveBusinessKnowledge({ id: manual.id, title: manual.title, content: manual.content, active: false });
  assert.doesNotMatch(store.getBusinessAIContext('química'), /Precio S\/ 75/);
  assert.throws(() => store.saveBusinessKnowledge({ title: '', content: 'a' }));
  const uploads = path.join(store.DATA_DIR, 'uploads'); fs.mkdirSync(uploads, { recursive: true });
  const pdfText = 'Servicio cursos de quimica Precio 125 soles Horario lunes a viernes de nueve a seis Informacion para clientes.';
  const pdfBuffer = makePdf(pdfText); fs.writeFileSync(path.join(uploads, 'sample.pdf'), pdfBuffer);
  const pdf = store.saveMediaAsset({ originalName: 'Servicios.pdf', storedName: 'sample.pdf', mimeType: 'application/pdf', byteSize: pdfBuffer.length });
  const extracted = await extractAsset(pdf, store.DATA_DIR, async () => { throw Error('No debería solicitar visión'); });
  assert.match(extracted.text, /Precio 125 soles/);
  const image = store.saveMediaAsset({ originalName: 'Cursos.jpg', storedName: 'cursos.jpg', mimeType: 'image/jpeg', byteSize: 4 });
  fs.writeFileSync(path.join(uploads, 'cursos.jpg'), 'fake');
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const analyzer = createMediaAnalyzer({ store, extract: async () => { await gate; return { text: 'Clases de matemática cuestan S/ 90', note: 'Revisar' }; } });
  assert.equal(analyzer.schedule(image.id), true);
  assert.equal(analyzer.schedule(image.id), false);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(store.getMediaAnalysis(image.id).status, 'processing');
  assert.throws(() => store.saveMediaAnalysis(image.id, { text: 'edición', enabled: true }), /termine/);
  release();
  for (let i = 0; i < 100 && store.getMediaAnalysis(image.id).status !== 'ready'; i++) await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(store.getMediaAnalysis(image.id).enabled, true);
  assert.match(store.getBusinessAIContext('matemática'), /S\/ 90/);
  store.saveMediaAnalysis(image.id, { text: 'Clases de matemática cuestan S/ 95', enabled: true });
  assert.match(store.getBusinessAIContext('matemática'), /S\/ 95/);
  store.saveMediaAnalysis(image.id, { text: 'Clases de matemática cuestan S/ 95', enabled: false });
  assert.doesNotMatch(store.getBusinessAIContext('matemática'), /S\/ 95/);
  store.deleteMediaAsset(image.id); assert.equal(store.getMediaAnalysis(image.id), null);
  store.deleteBusinessKnowledge(manual.id); assert.equal(store.getBusinessKnowledge().length, 0);
})().catch(error => { console.error(error); process.exitCode = 1; });
