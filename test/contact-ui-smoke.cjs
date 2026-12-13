const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
if (!process.env.WSSP_DATA_DIR || !path.resolve(process.env.WSSP_DATA_DIR).toLowerCase().startsWith(`${path.resolve(os.tmpdir()).toLowerCase()}${path.sep}`)) {
  throw new Error('La prueba de interfaz necesita WSSP_DATA_DIR en una carpeta temporal aislada.');
}
const puppeteer = require('puppeteer');
const store = require('../bot/chatHistory');
store.saveChatMessage('51900000001', 'user', 'Hola');
for (let i = 0; i < 60; i++) store.saveChatMessage('51900000001', 'user', `Mensaje de prueba ${i}`);
store.saveContactName('51900000001', 'Perfil de prueba', 'whatsapp');
const uploadDir = path.join(process.env.WSSP_DATA_DIR, 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });
fs.writeFileSync(path.join(uploadDir, 'demo.pdf'), 'archivo de prueba');
const testAsset = store.saveMediaAsset({ originalName: 'Carta de prueba.pdf', storedName: 'demo.pdf', mimeType: 'application/pdf', byteSize: 17 });
const { app } = require('../routes/server');
(async () => {
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const browser = await puppeteer.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true });
  try {
    const page = await browser.newPage();
    let sentMessage;
    await page.setViewport({ width: 1440, height: 900 });
    await page.setRequestInterception(true);
    page.on('request', request => {
      if (request.url().includes('/api/openclaw/models')) {
        request.respond({ status: 200, contentType: 'application/json', body: '{"models":[]}' });
      } else if (request.url().endsWith('/api/send') && request.method() === 'POST') {
        sentMessage = JSON.parse(request.postData());
        request.respond({ status: 200, contentType: 'application/json', body: '{"success":true,"recipient":"51900000001"}' });
      } else request.continue();
    });
    await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelector('#chatContactName')?.textContent === 'Perfil de prueba');
    await page.waitForFunction(() => document.querySelectorAll('#messageThread .message-row').length === 61);
    const initialLayout = await page.$eval('#messageThread', el => ({ height: el.clientHeight, content: el.scrollHeight }));
    assert.ok(initialLayout.content > initialLayout.height, 'El historial debe desplazarse dentro del panel');
    await page.$eval('#messageThread', el => { el.scrollTop = 0; });
    await new Promise(resolve => setTimeout(resolve, 4500));
    assert.equal(await page.$eval('#messageThread', el => el.scrollTop), 0, 'La actualización no debe saltar al final');
    store.saveChatMessage('51900000001', 'user', 'Mensaje nuevo');
    await page.waitForFunction(() => document.querySelectorAll('#messageThread .message-row').length === 62, { timeout: 8000 });
    assert.equal(await page.$eval('#messageThread', el => el.scrollTop), 0, 'Un mensaje nuevo respeta la lectura del historial');
    await page.click('#editContactNameButton');
    assert.equal(await page.$eval('#contactNameDialog', element => element.open), true);
    await page.$eval('#contactNameInput', element => { element.value = ''; });
    await page.type('#contactNameInput', 'Ana Prueba');
    await page.click('#contactNameForm button[type="submit"]');
    await page.waitForFunction(() => document.querySelector('#chatContactName')?.textContent === 'Ana Prueba');
    assert.equal(store.getContact('51900000001').name, 'Ana Prueba');
    assert.equal(store.getContact('51900000001').name_source, 'manual');
    await page.type('#conversationSearch', 'Ana Prueba');
    assert.match(await page.$eval('#conversationList', el => el.textContent), /Ana Prueba/);
    await page.click('#attachMediaButton');
    await page.waitForSelector('#pickerAssetList button');
    await page.click('#pickerAssetList button');
    assert.equal(await page.$eval('#attachmentPreview', el => el.hidden), false);
    assert.match(await page.$eval('#attachmentName', el => el.textContent), /Carta de prueba/);
    await page.type('#composerMessage', 'Aquí está la carta');
    await page.click('#sendButton');
    await page.waitForFunction(() => document.querySelector('#attachmentPreview').hidden);
    assert.equal(sentMessage.mediaId, testAsset.id);
    assert.equal(sentMessage.message, 'Aquí está la carta');
    assert.ok(!sentMessage.message.includes('127.0.0.1'));
    await page.setViewport({ width: 500, height: 900 });
    await page.click('#editContactNameButton');
    assert.equal(await page.$eval('#contactNameDialog', element => element.open), true);
    console.log('Panel: adjuntos, desplazamiento, edición, búsqueda y vista móvil correctos.');
  } finally { await browser.close(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
})().catch(error => { console.error(error); process.exitCode = 1; });
