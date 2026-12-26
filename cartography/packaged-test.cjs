const { _electron } = require('../.azgaar-source/node_modules/playwright');
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { setTimeout: sleep } = require('node:timers/promises');
const dev = process.argv.includes('--dev');

async function run() {
  const dir = path.resolve(__dirname, '../dist_electron/cartography-check');
  fs.mkdirSync(dir, { recursive: true });
  const profile = fs.mkdtempSync(path.join(dir, 'profile-'));
  const app = await _electron.launch({
    executablePath: dev ? require('electron') : path.join(dir, 'win-unpacked/Lorekit.exe'),
    args: ['--user-data-dir=' + profile, '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost',
      '--proxy-server=http://127.0.0.1:1', ...(dev ? ['.'] : [])]
  });
  try {
    let page;
    for (let i = 0; i < 40; i++) {
      page = app.windows().find(p => p.url().startsWith(dev ? 'http://localhost:4401/' : 'lorekit://app/'));
      if (page) break;
      await sleep(300);
    }
    if (!page) throw Error(JSON.stringify(app.windows().map(p => p.url().slice(0, 80))));
    page.on('pageerror', error => console.error(error.message));
    await page.getByLabel('Cartografia', { exact: true }).click({ timeout: 12000 });
    await require('./check-edit.cjs')(code =>
      app.evaluate(({ webContents }, script) => {
        const map = webContents.getAllWebContents().find(c => c.getURL().startsWith('lorekit-map:'));
        return map?.executeJavaScript(script);
      }, code)
    );
    await page.getByText('Fechar editor', { exact: true }).click({ timeout: 5000 });
    await page.getByLabel('Cartografia', { exact: true }).waitFor();
    assert.equal(await app.evaluate(({ webContents }) => webContents.getAllWebContents()
      .filter(c => c.getURL().startsWith('lorekit-map:')).length), 0);
    console.log(dev ? 'Dev' : 'Packaged', 'offline navigation, generation and close passed');
  } finally {
    await app.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
