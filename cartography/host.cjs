const { app, session, WebContentsView, net } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const scheme = 'lorekit-map';
const entry = scheme + '://editor/index.html';
const header = 104;
const policy = [
  "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:", "font-src 'self' data:", "connect-src 'self' blob: data:",
  "worker-src 'self' blob:", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'"
].join('; ');

function mapSession() {
  const isolated = session.fromPartition('cartography', { cache: false });
  const root = path.join(app.isPackaged ? process.resourcesPath : path.dirname(__dirname), 'cartography', 'azgaar.asar');
  isolated.setPermissionRequestHandler((_contents, _permission, respond) => respond(false));
  isolated.setPermissionCheckHandler(() => false);
  isolated.on('will-download', event => event.preventDefault());
  isolated.webRequest.onBeforeRequest(({ url }, respond) => {
    respond({ cancel: !url.startsWith(scheme + '://editor/') && !/^(blob|data):/.test(url) });
  });
  isolated.protocol.handle(scheme, async request => {
    const url = new URL(request.url);
    if (url.host !== 'editor' || !/^\/[a-zA-Z0-9_./%-]+$/.test(url.pathname)) {
      return new Response(null, { status: 403 });
    }
    const file = path.resolve(root, '.' + url.pathname);
    if (!file.startsWith(root + path.sep)) return new Response(null, { status: 403 });
    const result = await net.fetch(pathToFileURL(file).href);
    const headers = new Headers(result.headers);
    headers.set('Content-Security-Policy', policy);
    return new Response(result.body, { status: result.status, headers });
  });
  return isolated;
}

function createEditor(isolated) {
  const view = new WebContentsView({ webPreferences: {
    session: isolated, sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true
  } });
  const contents = view.webContents;
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', event => event.preventDefault());
  contents.on('will-attach-webview', event => event.preventDefault());
  return view;
}

function attachCartography(win, ipcMain, trusted) {
  let view;
  let pending = Promise.resolve();
  const resize = () => {
    const [width, height] = win.getContentSize();
    const y = Math.ceil(header * win.webContents.getZoomFactor());
    view?.setBounds({ x: 0, y, width, height: Math.max(0, height - y) });
  };
  function close() {
    if (!view) return;
    const contents = view.webContents;
    if (!win.isDestroyed()) win.contentView.removeChildView(view);
    view = undefined;
    const isolated = contents.session;
    contents.close({ waitForBeforeUnload: false });
    pending = isolated.clearStorageData();
  }
  const isolated = mapSession();
  win.on('resize', resize);
  win.webContents.on('zoom-changed', () => setImmediate(() => { if (!win.isDestroyed()) resize(); }));
  win.webContents.on('did-start-navigation', (_event, _url, sameDocument, main) => {
    if (main && !sameDocument) close();
  });
  win.webContents.on('render-process-gone', close);
  win.once('closed', () => {
    close();
    ipcMain.removeHandler('cartography:visible');
    isolated.protocol.unhandle(scheme);
    isolated.removeAllListeners('will-download');
  });
  let revision = 0;
  ipcMain.handle('cartography:visible', async (event, visible) => {
    if (event.sender !== win.webContents || event.senderFrame !== event.sender.mainFrame ||
        !trusted(event) || typeof visible !== 'boolean') return false;
    const current = ++revision;
    if (!visible) {
      close();
      return true;
    }
    await pending;
    if (current !== revision || win.isDestroyed() || !win.webContents.getURL().endsWith('#/app/cartography')) return false;
    if (view) return true;
    view = createEditor(isolated);
    const editor = view;
    win.contentView.addChildView(editor);
    resize();
    try {
      await editor.webContents.loadURL(entry);
      return editor === view;
    } catch {
      if (editor === view) close();
      return false;
    }
  });
}

module.exports = { attachCartography, scheme };
