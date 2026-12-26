const { app, protocol, net } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

function registerCartography() {
  const root = path.join(app.isPackaged ? process.resourcesPath : path.dirname(__dirname), 'cartography', 'azgaar.asar');
  const assets = path.resolve(__dirname, '../lorekit-frontend',
    app.isPackaged ? 'dist/lorekit-frontend/browser/assets' : 'src/assets');
  const resources = new Map([
    ['/editor.css', path.join(__dirname, 'editor.css')],
    ['/cartography-palette.css', path.join(assets, 'cartography-palette.css')],
    ['/inter.ttf', path.join(assets, 'fonts/Inter-VariableFont_opsz,wght.ttf')],
    ['/noise.png', path.join(assets, 'background-patterns/soft-noise.png')],
  ]);
  const parents = app.isPackaged ? 'lorekit://app' : 'http://localhost:4401 http://127.0.0.1:4401';
  const policy = [
    "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:", "font-src 'self' data:", "connect-src 'self' blob: data:",
    "worker-src 'self' blob:", "base-uri 'none'", "form-action 'none'", 'frame-ancestors ' + parents,
  ].join('; ');
  protocol.handle('lorekit-map', async request => {
    const url = new URL(request.url);
    if (url.host !== 'editor' || !/^\/[a-zA-Z0-9_./%-]+$/.test(url.pathname)) {
      return new Response(null, { status: 403 });
    }
    const file = path.resolve(root, '.' + url.pathname);
    if (!file.startsWith(root + path.sep)) return new Response(null, { status: 403 });
    const result = await net.fetch(pathToFileURL(resources.get(url.pathname) ?? file).href);
    const headers = new Headers(result.headers);
    headers.set('Content-Security-Policy', policy);
    return new Response(result.body, { status: result.status, headers });
  });
}

module.exports = { registerCartography };
