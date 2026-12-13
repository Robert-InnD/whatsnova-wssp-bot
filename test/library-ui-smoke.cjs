const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
if (!process.env.WSSP_DATA_DIR || !path.resolve(process.env.WSSP_DATA_DIR).toLowerCase().startsWith(`${path.resolve(os.tmpdir()).toLowerCase()}${path.sep}`)) throw Error('Usa una carpeta temporal aislada.');
const config = require('../bot/config'); config.loadConfig = () => ({ ...config.defaultConfig, aiEnabled: false });
const auth = require('../bot/codexAuth'); auth.getCodexAuthStatus = async () => ({ profiles: [], gateway: { isRunning: false } });
const store = require('../bot/chatHistory');
const sharp = require('sharp');
const puppeteer = require('puppeteer');
const longText = Array.from({ length: 50 }, (_, index) => `Apartado ${index + 1}: el negocio ofrece información importante para sus clientes.`).join('\n').slice(0, 2900);
store.saveBusinessKnowledge({ title: 'Descripción extensa', content: longText, active: true });
store.saveBusinessKnowledge({ title: 'Información breve', content: 'Atención de lunes a viernes.', active: true });
const uploads = path.join(process.env.WSSP_DATA_DIR, 'uploads'); fs.mkdirSync(uploads, { recursive: true });
(async () => {
  const wide = path.join(uploads, 'panorama.png');
  const tall = path.join(uploads, 'vertical.png');
  await sharp({ create: { width: 1600, height: 600, channels: 3, background: '#bdcaff' } }).composite([{ input: Buffer.from('<svg width="1600" height="600"><rect x="0" y="0" width="300" height="600" fill="#5540dd"/><rect x="1300" y="0" width="300" height="600" fill="#e6a2c4"/></svg>') }]).png().toFile(wide);
  await sharp({ create: { width: 600, height: 1600, channels: 3, background: '#e4d8ff' } }).png().toFile(tall);
  store.saveMediaAsset({ originalName: 'Panorámica.png', storedName: 'panorama.png', mimeType: 'image/png', byteSize: fs.statSync(wide).size });
  store.saveMediaAsset({ originalName: 'Vertical.png', storedName: 'vertical.png', mimeType: 'image/png', byteSize: fs.statSync(tall).size });
  const { app } = require('../routes/server'); const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  const browser = await puppeteer.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true });
  try {
    const page = await browser.newPage(); await page.setViewport({ width: 1440, height: 900 });
    await page.setRequestInterception(true);
    page.on('request', request => request.url().includes('/api/openclaw/models') ? request.respond({ status: 200, contentType: 'application/json', body: '{"models":[]}' }) : request.continue());
    await page.goto(`http://127.0.0.1:${server.address().port}`, { waitUntil: 'domcontentloaded' });
    await page.click('[data-view-target="media"]');
    await page.waitForFunction(() => [...document.querySelectorAll('.knowledge-card')].some(card => card.querySelector('h4')?.textContent === 'Descripción extensa'));
    const card = (await page.$$('.knowledge-card'))[1];
    const title = await card.$eval('h4', el => el.textContent);
    assert.equal(title, 'Descripción extensa');
    await page.waitForFunction(() => [...document.querySelectorAll('.knowledge-card')].find(card => card.querySelector('h4')?.textContent === 'Descripción extensa')?.querySelector('.knowledge-expand:not([hidden])'));
    const folded = await card.$eval('.knowledge-content', el => ({ height: el.clientHeight, full: el.scrollHeight }));
    assert.ok(folded.full > folded.height && folded.height < 100);
    await card.$eval('.knowledge-expand', el => el.click());
    assert.equal(await card.$eval('.knowledge-expand', el => el.getAttribute('aria-expanded')), 'true');
    const open = await card.$eval('.knowledge-content', el => ({ height: el.clientHeight, full: el.scrollHeight, overflow: getComputedStyle(el).overflowY }));
    assert.ok(open.height <= 220 && open.full > open.height && open.overflow === 'auto');
    await card.$eval('.knowledge-expand', el => el.click());
    assert.equal(await card.$eval('.knowledge-expand', el => el.getAttribute('aria-expanded')), 'false');
    const images = await page.$$('.asset-thumb img'); assert.equal(images.length, 2);
    for (const image of images) {
      await image.evaluate(el => el.decode());
      const visual = await image.evaluate(el => ({ fit: getComputedStyle(el).objectFit, width: el.clientWidth, height: el.clientHeight, naturalWidth: el.naturalWidth, naturalHeight: el.naturalHeight }));
      assert.equal(visual.fit, 'contain'); assert.ok(visual.width > 0 && visual.height > 0 && visual.naturalWidth > 0);
    }
    await page.screenshot({ path: path.join(os.tmpdir(), 'whatsnova-biblioteca-ajustada.png'), fullPage: true });
    await page.setViewport({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), true);
    const collapsedMobile = await card.$eval('.knowledge-content', el => el.clientHeight);
    assert.ok(collapsedMobile < 100);
    assert.equal(store.getBusinessKnowledge().find(entry => entry.title === 'Descripción extensa').content, longText);
    console.log('Biblioteca: contenido largo acotado y vistas previas horizontal y vertical verificadas.');
  } finally { await browser.close(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
})().catch(error => { console.error(error); process.exitCode = 1; });
