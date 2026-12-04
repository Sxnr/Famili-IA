// Genera docs/img/qr.svg con el link público de la demo (Vercel), sin servicios externos.
// Solo para desarrollo. Uso: node scripts/generar-qr.js [url]
const QRCode = require('qrcode');
const fs = require('fs');
const path = require('path');

const url = process.argv[2] || 'https://hackaton-three-psi.vercel.app/';
QRCode.toString(url, { type: 'svg', errorCorrectionLevel: 'M', margin: 2, color: { dark: '#1F1F1F', light: '#FFFFFF' } })
  .then((svg) => {
    fs.writeFileSync(path.join(__dirname, '..', 'docs', 'img', 'qr.svg'), svg);
    console.log(`QR generado para ${url}`);
  });
