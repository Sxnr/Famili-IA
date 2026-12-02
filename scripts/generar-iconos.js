// Genera icons/icono-192.png y icons/icono-512.png a partir de icons/icono.svg.
// Solo para desarrollo (usa el Chromium de Playwright). Uso: node scripts/generar-iconos.js
const { chromium } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

(async () => {
  const svg = fs.readFileSync(path.join(__dirname, '..', 'icons', 'icono.svg'), 'utf8');
  const navegador = await chromium.launch();
  for (const tamano of [192, 512]) {
    const pagina = await navegador.newPage({ viewport: { width: tamano, height: tamano } });
    await pagina.setContent(`<style>html,body{margin:0}svg{display:block;width:${tamano}px;height:${tamano}px}</style>${svg}`);
    await pagina.screenshot({ path: path.join(__dirname, '..', 'icons', `icono-${tamano}.png`) });
    await pagina.close();
  }
  await navegador.close();
  console.log('Íconos generados.');
})();
