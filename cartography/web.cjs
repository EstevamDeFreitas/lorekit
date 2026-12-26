const fs = require('node:fs');
const path = require('node:path');
const asar = require('@electron/asar');
const frontend = path.resolve(__dirname, '../lorekit-frontend');
const serve = process.argv.includes('--serve');
const output = serve ? path.resolve(__dirname, '../dist_electron/maps-dev')
  : path.join(frontend, 'dist/lorekit-frontend/browser/cartography');

fs.mkdirSync(output, { recursive: true });
asar.extractAll(path.join(__dirname, 'azgaar.asar'), output);
for (const file of ['editor.css', 'LICENSE.txt', 'fontawesome.txt', 'dependencies.md']) {
  fs.copyFileSync(path.join(__dirname, file), path.join(output, file));
}
for (const [file, target] of [
  ['cartography-palette.css', 'cartography-palette.css'],
  ['fonts/Inter-VariableFont_opsz,wght.ttf', 'inter.ttf'],
  ['background-patterns/soft-noise.png', 'noise.png'],
]) {
  fs.copyFileSync(path.join(frontend, 'src/assets', file), path.join(output, target));
}

if (serve) {
  const files = new Set(fs.readdirSync(output, { recursive: true }).map(file => '/' + file.split(path.sep).join('/')));
  const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml',
    '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
  require('node:http').createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1:4402');
    const file = path.join(output, url.pathname);
    if (!files.has(url.pathname) || !fs.statSync(file).isFile()) return res.writeHead(404).end();
    res.writeHead(200, {
      'Content-Type': types[path.extname(file)] ?? 'application/octet-stream',
      'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' blob: data:; worker-src 'self' blob:; base-uri 'none'; form-action 'none'; frame-ancestors http://localhost:4401 http://127.0.0.1:4401",
    });
    fs.createReadStream(file).pipe(res);
  }).listen(4402, '127.0.0.1', () => console.log('Mapas em http://127.0.0.1:4402'));
}
