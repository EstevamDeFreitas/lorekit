const { app, BrowserWindow, protocol } = require('electron');
const assert = require('node:assert/strict');
const { setTimeout: sleep } = require('node:timers/promises');
const { attachCartography, scheme } = require('./host.cjs');

protocol.registerSchemesAsPrivileged([{ scheme, privileges: {
  standard: true, secure: true, supportFetchAPI: true, corsEnabled: true
} }]);
app.on('web-contents-created', (_, contents) => {
  contents.session.enableNetworkEmulation({ offline: true });
  contents.on('console-message', ({ level, message }) => {
    if (level === 'error') console.error(message.slice(0, 250));
  });
});

async function run() {
  const win = new BrowserWindow({ show: false, width: 1280, height: 900 });
  await win.loadURL('data:text/html,editor#/app/cartography');
  let visible;
  attachCartography(win, {
    handle: (_, handler) => { visible = handler; },
    removeHandler: () => {}
  }, () => true);
  const event = { sender: win.webContents, senderFrame: win.webContents.mainFrame };
  assert.equal(await visible({ ...event, senderFrame: null }, true), false);
  assert.equal(await visible(event, 'true'), false);
  for (let round = 1; round <= 2; round++) {
    assert.ok(await visible(event, true));
    const [view] = win.contentView.children;
    const wc = view.webContents;
    const evaluate = code => wc.executeJavaScript(code);
    await assert.rejects(wc.session.fetch('https://example.invalid/'), /ERR_BLOCKED_BY_CLIENT|ERR_INTERNET_DISCONNECTED/);
    assert.equal(await evaluate('localStorage.getItem("probe")'), null);
    await evaluate('localStorage.setItem("probe", "test")');
    assert.equal(await evaluate('Boolean(window.require || window.electronAPI || window.cartography || window.process)'), false);
    await require('./check-edit.cjs')(evaluate);
    assert.equal(win.contentView.children.length, 1);
    await visible(event, false);
    await sleep(300);
    assert.ok(wc.isDestroyed());
    assert.equal(win.contentView.children.length, 0);
    console.log('Offline generation, city edit and teardown passed, cycle', round);
  }
  win.destroy();
}
app.whenReady().then(run).then(() => app.exit(0), error => { console.error(error); app.exit(1); });
