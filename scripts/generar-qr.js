// Genera qr-pages.svg con el link público de GitHub Pages, sin servicios externos.
// Solo para desarrollo. Uso: node scripts/generar-qr.js [url]
const QRCode = require('qrcode');
const fs = require('fs');
const path = require('path');

const url = process.argv[2] || 'https://sxnr.github.io/Famili-IA/';
QRCode.toString(url, { type: 'svg', errorCorrectionLevel: 'M', margin: 2, color: { dark: '#1F1F1F', light: '#FFFFFF' } })
  .then((svg) => {
    fs.writeFileSync(path.join(__dirname, '..', 'qr-pages.svg'), svg);
    console.log(`QR generado para ${url}`);
  });
