const { _electron } = require('../.azgaar-source/node_modules/playwright');
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { setTimeout: sleep } = require('node:timers/promises');
const dev = process.argv.includes('--dev');
const devUrl = process.env.ELECTRON_RENDERER_URL || 'http://localhost:4401';

async function run() {
  const dir = path.resolve(__dirname, '../dist_electron/cartography-check');
  fs.mkdirSync(dir, { recursive: true });
  const profile = fs.mkdtempSync(path.join(dir, 'profile-'));
  const app = await _electron.launch({
    executablePath: dev ? require('electron') : path.join(dir, 'win-unpacked/Lorekit.exe'),
    args: ['--user-data-dir=' + profile, '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1',
      '--proxy-server=http://127.0.0.1:1', ...(dev ? ['.'] : [])]
  });
  try {
    let page;
    for (let i = 0; i < 40; i++) {
      page = app.windows().find(p => p.url().startsWith(dev ? devUrl : 'lorekit://app/'));
      if (page) break;
      await sleep(300);
    }
    if (!page) throw Error(JSON.stringify(app.windows().map(p => p.url().slice(0, 80))));
    page.on('pageerror', error => console.error(error.message));
    page.on('console', msg => { if (msg.type() === 'error') console.error(msg.text().slice(0, 260)); });
    page.setDefaultTimeout(10000);
    const open = page.getByLabel('Cartografia', { exact: true });
    await open.waitFor({ timeout: 12000 });
    if (dev) await page.waitForLoadState('networkidle');
    await open.click();
    const iframe = page.locator('iframe[title="Editor de mapas"]');
    await iframe.waitFor({ timeout: 20000 }).catch(async error => {
      console.error(page.url(), await page.locator('app-workspace').evaluate(el => ({
        text: el.innerText.slice(0, 220),
        slot: el.querySelector('[data-map-slot]')?.getBoundingClientRect(),
        editor: el.querySelector('[data-map-tab]')?.outerHTML.slice(0, 380),
      })));
      throw error;
    });
    const frame = await (await iframe.elementHandle()).contentFrame();
    await frame.waitForURL('lorekit-map://editor/index.html');
    const evaluate = code => frame.evaluate(code);
    assert.equal(await evaluate('Boolean(window.require || window.electronAPI || window.process)'), false);
    await require('./check-edit.cjs')(evaluate);
    await page.waitForSelector('.cartography button[title="Camadas"]:enabled');
    assert.equal(await page.locator('.cartography h1').textContent(), await evaluate('FMG.options.map.lore.name'));
    await page.getByRole('button', { name: 'Camadas', exact: true }).click();
    await page.getByRole('button', { name: 'Usar tema claro' }).click();
    await sleep(500);
    assert.equal(await evaluate('getComputedStyle(document.querySelector("#options")).colorScheme'), 'light');
    assert.equal(await evaluate('document.querySelector("#options .tab .active").id'), 'layersTab');
    assert.equal(await evaluate('document.fonts.check("14px Inter")'), true);
    await page.getByRole('button', { name: 'Usar tema escuro' }).click();
    const token = await evaluate('window.testToken = crypto.randomUUID()');
    await page.getByLabel('Gerenciador de Conteúdo', { exact: true }).click();
    await iframe.waitFor({ state: 'hidden' });
    const tab = page.locator('.workspace-tab[title="Cartografia"]');
    await tab.click();
    await iframe.waitFor();
    assert.equal(await evaluate('window.testToken'), token);
    await tab.click({ button: 'right' });
    await page.getByText('Mover para novo painel', { exact: true }).click();
    await page.waitForSelector('app-workspace-pane:nth-of-type(2)');
    assert.equal(await evaluate('window.testToken'), token);
    const bounds = await iframe.boundingBox();
    assert.ok(bounds.width < (await page.evaluate(() => innerWidth)) * .65 && bounds.height > 150);
    await page.getByLabel('Fechar aba Cartografia', { exact: true }).click();
    await iframe.waitFor({ state: 'detached' });
    assert.ok(frame.isDetached());
    console.log(dev ? 'Dev' : 'Packaged', 'offline edit, theme, tab switch, move and close passed');
  } finally {
    await app.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
