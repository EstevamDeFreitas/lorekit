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
    const button = name => page.getByRole('button', { name, exact: true });
    await page.addInitScript(() => {
      window.addEventListener('lorekit-ready', event => { window.testSerialize = event.detail.serialize; });
    });
    await button('Mundos').click();
    await button('Criar Mundo').click();
    await page.locator('app-form-overlay input').fill('Arquipélago');
    await page.locator('app-form-overlay app-icon-button button').click();
    await button('Abrir mundo Arquipélago').click();
    await page.locator('app-workspace-pane').getByText('Localidades', { exact: true }).first().click();
    await page.locator('app-location-list .entity-list-create-button button').click();
    await page.locator('app-form-overlay input').first().fill('Porto Azul');
    await page.locator('app-form-overlay app-icon-button button').click();
    await page.locator('app-form-overlay').waitFor({ state: 'detached' });
    await open.click();
    const saved = () => page.locator('.cartography').getByText('Salvo', { exact: true }).waitFor({ timeout: 30000 });
    const create = async name => {
      await button('Novo mapa').click();
      await page.locator('.library form input').fill(name);
      await button('Criar mapa').click();
      await saved();
    };
    await create('Costa');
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
    const locate = page.locator('.cartography button[title^="Localizar "]');
    await locate.waitFor();
    await locate.click();
    assert.ok((await locate.getAttribute('title')).length > 'Localizar '.length);
    const populations = await evaluate('FMG.pack.burgs.map(city => city.population ?? null)');
    const nativeFile = await evaluate('window.testSerialize()');
    await page.getByText('Não salvo', { exact: true }).waitFor();
    await page.locator('.cartography').getByRole('button', { name: 'Salvar', exact: true }).click();
    await saved();
    await page.waitForSelector('.cartography button[title="Camadas"]:enabled');
    const mapBounds = await iframe.boundingBox();
    const dialog = page.locator('.links');
    const initial = await dialog.boundingBox();
    const handle = await dialog.locator('.link-title strong').boundingBox();
    await page.mouse.move(handle.x + 15, handle.y + 8);
    await page.mouse.down();
    await page.mouse.move(handle.x - 65, handle.y + 32, {steps: 10});
    await page.mouse.up();
    assert.ok((await dialog.boundingBox()).x < initial.x);
    await button('Nova entidade').click();
    const nameField = dialog.locator('form app-input input');
    assert.equal(await nameField.inputValue(), (await locate.getAttribute('title')).slice('Localizar '.length));
    await nameField.fill('Vila das Flores');
    await button('Criar e vincular').click();
    await dialog.getByText('Localidade · Vila das Flores').waitFor();
    assert.deepEqual(await iframe.boundingBox(), mapBounds);
    await button('Desvincular').click();
    await button('Confirmar').click();
    await button('Desvincular').waitFor({state: 'detached'});
    await dialog.locator('input').fill('Vila das Flores');
    await button('Vincular').waitFor();
    await dialog.locator('input').fill('Porto Azul');
    await dialog.getByText('Localidade · Porto Azul').waitFor();
    assert.deepEqual(await iframe.boundingBox(), mapBounds);
    await button('Vincular').click();
    await button('Abrir ficha').click();
    const backlink = page.locator('nav[aria-label="Vínculos cartográficos"] button').first();
    await backlink.click();
    await button('Abrir ficha').waitFor();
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
    await open.click();
    await create('Montanhas');
    await button('Voltar aos mapas').click();
    const row = name => page.locator('.cartography article').filter({ hasText: name });
    assert.equal(await page.locator('.cartography article').count(), 2);
    await row('Costa').getByText('Abrir').click();
    await saved();
    const reopened = await (await iframe.elementHandle()).contentFrame();
    assert.deepEqual(await reopened.evaluate('FMG.pack.burgs.map(city => city.population ?? null)'), populations);
    await reopened.evaluate(`document.querySelector('text[data-label-type=burg][data-id]').dispatchEvent(new MouseEvent('click', {bubbles:true}))`);
    await button('Abrir ficha').waitFor();
    await reopened.evaluate("window.dispatchEvent(new Event('map:generated'))");
    await page.getByText('Vínculos pendentes', { exact: true }).waitFor();
    assert.equal(await button('Abrir ficha').count(), 0);
    await button('Desvincular').click();
    await button('Confirmar').click();
    await page.getByText('Vínculos pendentes', { exact: true }).waitFor({state: 'detached'});
    await button('Voltar aos mapas').click();
    await button('Renomear Costa').click();
    await page.locator('.library form input').fill('Ilhas');
    await button('Renomear').click();
    await button('Excluir Ilhas').click();
    await button('Confirmar').click();
    await row('Ilhas').waitFor({ state: 'detached' });
    await row('Montanhas').getByText('Abrir').click();
    await saved();
    await button('Voltar aos mapas').click();
    await page.locator('.library input[type=file]').setInputFiles({ name: 'bad.map', mimeType: 'text/plain', buffer: Buffer.from('bad') });
    await page.locator('.library [role=alert]').waitFor();
    assert.equal(await page.locator('.cartography article').count(), 1);
    for (const file of process.argv.slice(2).filter(arg => arg.endsWith('.map'))) {
      const source = fs.readFileSync(file);
      const seed = source.toString().split('|', 4)[3];
      await page.locator('.library input[type=file]').setInputFiles(path.resolve(file));
      await saved().catch(async error => {
        console.error(file, await page.locator('.cartography').innerText());
        throw error;
      });
      const migrated = await (await iframe.elementHandle()).contentFrame();
      const header = await migrated.evaluate('window.testSerialize().split("|", 4)');
      assert.equal(header[0], '1.164.0');
      assert.equal(header[3], seed);
      assert.ok(fs.readFileSync(file).equals(source));
      await button('Voltar aos mapas').click();
      console.log('Migrated', file);
    }
    await page.locator('.library input[type=file]').setInputFiles({ name: 'Porto.map', mimeType: 'application/octet-stream', buffer: Buffer.from(nativeFile) });
    await saved();
    const imported = await (await iframe.elementHandle()).contentFrame();
    assert.deepEqual(await imported.evaluate('FMG.pack.burgs.map(city => city.population ?? null)'), populations);
    await imported.evaluate('FMG.pack.burgs[1].population = 1234; FMG.Pack.markChanged()');
    await page.getByText('Não salvo', { exact: true }).waitFor();
    await button('Fechar aba Cartografia').click();
    await iframe.waitFor({ state: 'detached' });
    await open.click();
    await row('Porto').getByText('Abrir').click();
    await saved();
    const final = await (await iframe.elementHandle()).contentFrame();
    assert.equal(await final.evaluate('FMG.pack.burgs[1].population'), 1234);
    console.log(dev ? 'Dev' : 'Packaged', 'offline multi-map round trip, editing, theme, move, rename, delete, import and pending save passed');
    const closed = page.waitForEvent('close', { timeout: 10000 });
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
    await closed;
    console.log('Window closed');
  } catch (error) {
    const page = app.windows()[0];
    if (page) {
      console.error((await page.locator('body').innerText({ timeout: 2000 }).catch(() => ''))?.slice(-500));
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach(win => win.destroy())).catch(() => {});
    }
    throw error;
  } finally {
    if (app.windows().length) await app.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
