// Genera las capturas de prueba (placeholders grises) de capturas-reales/ a partir de guion.json.
// Cada imagen muestra el nombre del paso y una zona más oscura donde habría que tocar.
// Reemplázalas por capturas reales con el MISMO nombre de archivo. Uso: node scripts/generar-placeholders.js
const { chromium } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const CARPETA = path.join(__dirname, '..', 'capturas-reales');
const { capturas } = JSON.parse(fs.readFileSync(path.join(CARPETA, 'guion.json'), 'utf8'));

(async () => {
  const navegador = await chromium.launch();
  const pagina = await navegador.newPage();
  for (const c of capturas) {
    const base64 = await pagina.evaluate(({ c }) => {
      const lienzo = document.createElement('canvas');
      lienzo.width = 720; lienzo.height = 1480;
      const ctx = lienzo.getContext('2d');
      ctx.fillStyle = '#D1D5DB'; ctx.fillRect(0, 0, 720, 1480);
      ctx.fillStyle = '#4B5563'; ctx.font = 'bold 44px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('Captura de prueba', 360, 640);
      ctx.font = '36px sans-serif'; ctx.fillText(c.archivo.replace('.jpg', ''), 360, 700);
      ctx.font = '28px sans-serif'; ctx.fillText('(reemplázala por una captura real)', 360, 750);
      if (c.caja) {
        ctx.fillStyle = '#6B7280';
        ctx.fillRect(c.caja.x * 720, c.caja.y * 1480, c.caja.ancho * 720, c.caja.alto * 1480);
        ctx.fillStyle = '#FFFFFF'; ctx.font = 'bold 30px sans-serif';
        ctx.fillText(c.paso, (c.caja.x + c.caja.ancho / 2) * 720, (c.caja.y + c.caja.alto / 2) * 1480 + 10);
      }
      return lienzo.toDataURL('image/jpeg', 0.8).split(',')[1];
    }, { c });
    fs.writeFileSync(path.join(CARPETA, c.archivo), Buffer.from(base64, 'base64'));
  }
  await navegador.close();
  console.log(`Generadas ${capturas.length} capturas de prueba.`);
})();
