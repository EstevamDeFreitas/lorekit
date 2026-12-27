const { chromium } = require('../.azgaar-source/node_modules/playwright');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const checkEdit = require('./check-edit.cjs');
const root = path.resolve(__dirname, '../lorekit-frontend/dist/lorekit-frontend/browser/cartography');
const app = 'https://app.lorekit.online';
const maps = 'https://mapas.lorekit.online';
const caddy = fs.readFileSync(path.resolve(__dirname, '../lorekit-server/deploy/Caddyfile.production'), 'utf8');
const [shell, editor] = [...caddy.matchAll(/Content-Security-Policy "([^"]+)"/g)].map(match => match[1]);

async function run() {
  assert.ok(fs.existsSync(path.join(root, 'frame.js')), 'Run build:web first');
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 850 } });
    page.on('pageerror', error => console.error(error.message));
    const unexpected = [];
    // Intercept all requests. Use the deployed URLs and policies without contacting production.
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin === app && url.pathname === '/') {
        return route.fulfill({ contentType: 'text/html', headers: { 'Content-Security-Policy': shell },
          body: '<iframe width="1200" height="760" sandbox="allow-scripts allow-same-origin" src="' + maps + '/index.html"></iframe>' });
      }
      const file = path.resolve(root, '.' + url.pathname);
      if (url.origin === maps && file.startsWith(root + path.sep) && fs.existsSync(file)) {
        return route.fulfill({ path: file, headers: { 'Content-Security-Policy': editor } });
      }
      unexpected.push(url.href);
      return route.abort();
    });
    let snapshot = process.argv[2] ? fs.readFileSync(process.argv[2], "utf8") : undefined;
    let cities;
    let linked;
    for (let cycle = 0; cycle < 2; cycle++) {
      await page.goto(app);
      const frame = page.frames().find(item => item.url().startsWith(maps));
      assert.ok(frame);
      const evaluate = code => frame.evaluate(code);
      assert.equal(await page.evaluate(() => document.querySelector('iframe').contentDocument), null);
      await page.evaluate(origin => {
        const channel = new MessageChannel();
        window.mapPort = channel.port1;
        mapPort.onmessage = ({ data }) => {
          if (data.protocol !== 2 || data.session !== 'test') return;
          if (data.type === 'ready') {
            window.version = data.version;
            window.kinds = data.kinds;
          }
          if (data.type === 'feature.selected') window.selected = data.feature;
          if (data.type === 'feature.updated') window.updated = data.feature;
          if (data.type === 'feature.created') window.created = data.feature;
          if (data.type === 'feature.deleted') window.deleted = data.feature;
          if (data.requestId) window.reply = data;
          if (data.type === 'changed') window.dirty = true;
        };
        document.querySelector('iframe').contentWindow.postMessage({ type: 'lorekit-map', session: 'test', protocol: 2 }, origin, [channel.port2]);
      }, maps);
      await page.waitForFunction(() => window.version === '1.164.0');
      const request = async payload => {
        await page.evaluate(message => {
          window.reply = null;
          mapPort.postMessage({ ...message, protocol: 2, requestId: crypto.randomUUID(), session: 'test' });
        }, payload);
        await page.waitForFunction(() => !!window.reply);
        return page.evaluate(() => window.reply);
      };
      const loaded = await request({ type: snapshot ? 'map.load' : 'map.generate', content: snapshot, name: 'Ilhas' });
      assert.equal(loaded.type, 'map.loaded');
      const layer = loaded.layers.find(item => item.id === 'rivers');
      assert.ok(layer);
      assert.equal((await request({ type: 'feature.list', kind: '__proto__' })).code, 'invalid');
      assert.equal((await request({ type: 'feature.select', ref: {kind:'burg', engineId:'99999999'} })).code, 'missing');
      const { features } = await request({ type: 'feature.list', kind: 'burg' });
      if (cycle) {
        const reopened = features.find(feature => feature.ref.stableId === linked.stableId);
        assert.equal(reopened?.name, 'Porto de teste');
        assert.equal((await request({ type: 'feature.select', ref: linked })).type, 'ok');
      }
      assert.ok(features.length && features.every(item => item.ref.kind === 'burg'));
      const kinds = await page.evaluate(() => window.kinds);
      const all = await request({ type: 'feature.list' });
      assert.ok(all.features.length >= features.length && all.features.every(item =>
        kinds.includes(item.ref.kind) && Number.isFinite(item.position.x) && Number.isFinite(item.position.y)));
      await page.evaluate(() => {
        for (const [session, protocol] of [['expired', 2], ['test', 1]]) {
          mapPort.postMessage({ session, protocol, requestId: 'stale', type: 'theme.apply', theme: 'light' });
        }
      });
      await request({ type: 'layer.list' });
      assert.notEqual(await evaluate('document.documentElement.dataset.lorekit'), 'light');
      assert.equal((await request({ type: 'feature.select', ref: features[0].ref })).type, 'ok');
      assert.deepEqual(await page.evaluate(() => window.selected.ref), features[0].ref);
      await page.evaluate(() => window.selected = null);
      assert.equal(await evaluate('localStorage.getItem("probe")'), null);
      await evaluate('localStorage.setItem("probe", "test")');
      if (!cycle) {
        if (snapshot) {
          const original = JSON.parse(snapshot.split('\r\n')[15]);
          assert.deepEqual(await evaluate('FMG.pack.burgs.map(city => city.population ?? null)'), original.map(city => city.population ?? null));
        }
        await checkEdit(evaluate);
        await page.waitForFunction(() => window.selected?.ref.kind === 'burg' && window.updated?.ref.engineId === window.selected.ref.engineId);
        linked = await page.evaluate(() => window.selected.ref);
        await evaluate('FMG.pack.burgs[' + linked.engineId + '].name = "Porto de teste"; FMG.Pack.markChanged()');
        assert.ok(await page.evaluate(() => window.dirty));
        const result = await request({ type: 'map.serialize' });
        assert.equal(result.type, 'serialized');
        snapshot = result.content;
        const records = snapshot.split('\r\n');
        console.log('Native records', records.length, 'bytes', Buffer.byteLength(snapshot));
        assert.equal(records.length, 57);
        assert.ok(records[0].startsWith('1.164.0|'));
        assert.ok(!JSON.parse(records[50]).order.includes('debug'));
        cities = JSON.parse(records[15]).map(city => city.population);
      } else {
        assert.deepEqual(await evaluate('FMG.pack.burgs.map(city => city.population ?? null)'), cities.map(p => p ?? null));
        // Exercise the adapter's diff without persisting the synthetic test marker.
        await evaluate('FMG.pack.markers.push({i: 99999999, type: "Probe", x: 1, y: 2}); FMG.Pack.markChanged()');
        await page.waitForFunction(() => window.created?.ref.engineId === '99999999');
        await evaluate('FMG.pack.markers.pop(); FMG.Pack.markChanged()');
        await page.waitForFunction(() => window.deleted?.ref.engineId === '99999999');
        await evaluate('FMG.pack.burgs[' + linked.engineId + '] = {...FMG.pack.burgs[' + linked.engineId + ']}; FMG.Pack.markChanged()');
        assert.equal((await request({ type: 'feature.select', ref: linked })).code, 'missing');
        const beforeReset = (await request({ type: 'feature.list', kind: 'burg' })).features[0].ref;
        await evaluate("new Promise(resolve => { window.addEventListener('map:generated', () => resolve(true), {once:true}); FMG.regenerateMap(); })");
        assert.equal((await request({ type: 'feature.select', ref: beforeReset })).code, 'missing');
      }
      for (const visible of [!layer.visible, layer.visible]) {
        assert.equal((await request({ type: 'layer.setVisibility', layer: layer.id, visible })).type, 'layers');
        assert.equal((await request({ type: 'layer.list' })).layers.find(item => item.id === layer.id).visible, visible);
      }
      const palette = () => evaluate(`Array.from(document.querySelectorAll('#map [data-layer]')).map(layer => {
        const style = getComputedStyle(layer);
        return [style.fill, style.stroke, style.fontFamily, style.opacity];
      })`);
      const before = await palette();
      assert.ok(before.length);
      for (const panel of ['layers', 'tools', 'options']) {
        await request({ type: 'panel.open', panel });
        await frame.waitForFunction(id => document.querySelector('#options .tab .active').id === id, panel + 'Tab');
      }
      for (const theme of ['light', 'dark glass noise']) {
        await request({ type: 'theme.apply', theme });
        await frame.waitForFunction(value => document.documentElement.dataset.lorekit === value, theme);
        assert.deepEqual(await palette(), before);
      }
      assert.equal((await request({ type: 'theme.apply', theme: 'light; invalid' })).code, 'invalid');
      assert.equal(await evaluate('document.documentElement.dataset.lorekit'), 'dark glass noise');
      console.log('Chrome isolated map, city edit, theme and controls passed', cycle + 1);
    }
    assert.deepEqual(unexpected, []);
  } finally {
    await browser.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
