// Caminho de arquivos que precisam ficar FORA do pacote do app (app.asar).
// Ex.: scripts .ps1 — o PowerShell não consegue ler dentro do pacote.
// No app instalado eles ficam em "app.asar.unpacked"; em desenvolvimento, no próprio projeto.
const path = require('path');

const unpacked = (...parts) => path.join(__dirname, ...parts).replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');

module.exports = { unpacked };
