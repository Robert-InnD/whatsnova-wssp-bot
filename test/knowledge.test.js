const test = require('node:test');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
test('textos del negocio y análisis de archivos se guardan y llegan al contexto de la IA', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'whatsnova-knowledge-test-'));
  try { execFileSync(process.execPath, ['test/fixtures/knowledge-child.cjs'], { cwd: path.resolve(__dirname, '..'), env: { ...process.env, WSSP_DATA_DIR: dir }, stdio: 'pipe' }); }
  catch (error) { throw new Error(error.stderr?.toString() || error.message); }
  finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
