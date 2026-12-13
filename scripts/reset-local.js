const fs = require('fs');
const path = require('path');
const readline = require('readline');

const ROOT = path.resolve(__dirname, '..');
const TARGETS = ['data', 'sessions', 'qr', 'config.json'];

function removeTargets() {
  for (const rel of TARGETS) {
    const full = path.join(ROOT, rel);
    if (fs.existsSync(full)) {
      fs.rmSync(full, { recursive: true, force: true });
      console.log(`Eliminado: ${rel}`);
    }
  }
  console.log('\nProyecto limpio. Al iniciar nuevamente arrancará desde cero.');
}

if (process.argv.includes('--yes')) {
  removeTargets();
} else {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  rl.question('Esto borrará historial, usuarios, sesiones de WhatsApp y config.json locales. ¿Continuar? (si/no): ', (answer) => {
    rl.close();
    if (/^(s|si|sí|y|yes)$/i.test(answer.trim())) {
      removeTargets();
    } else {
      console.log('Operación cancelada.');
    }
  });
}
