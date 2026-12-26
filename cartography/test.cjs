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
          if (data.type === 'ready') window.version = data.version;
          if (data.requestId) window.reply = data;
          if (data.type === 'changed') window.dirty = true;
        };
        document.querySelector('iframe').contentWindow.postMessage('lorekit-map:1', origin, [channel.port2]);
      }, maps);
      await page.waitForFunction(() => window.version === '1.164.0');
      const request = async payload => {
        await page.evaluate(message => {
          window.reply = null;
          mapPort.postMessage({ ...message, requestId: crypto.randomUUID(), session: 'test' });
        }, payload);
        await page.waitForFunction(() => !!window.reply);
        return page.evaluate(() => window.reply);
      };
      assert.equal((await request({ type: 'init', content: snapshot, name: 'Ilhas' })).type, 'initialized');
      assert.equal(await evaluate('localStorage.getItem("probe")'), null);
      await evaluate('localStorage.setItem("probe", "test")');
      if (!cycle) {
        if (snapshot) {
          const original = JSON.parse(snapshot.split('\r\n')[15]);
          assert.deepEqual(await evaluate('FMG.pack.burgs.map(city => city.population ?? null)'), original.map(city => city.population ?? null));
        }
        await checkEdit(evaluate);
        assert.ok(await page.evaluate(() => window.dirty));
        const result = await request({ type: 'serialize' });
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
      }
      const palette = () => evaluate(`Array.from(document.querySelectorAll('#map [data-layer]')).map(layer => {
        const style = getComputedStyle(layer);
        return [style.fill, style.stroke, style.fontFamily, style.opacity];
      })`);
      const before = await palette();
      assert.ok(before.length);
      for (const panel of ['layers', 'tools', 'options']) {
        await page.evaluate(value => mapPort.postMessage(value), panel);
        await frame.waitForFunction(id => document.querySelector('#options .tab .active').id === id, panel + 'Tab');
      }
      for (const theme of ['light', 'dark glass noise']) {
        await page.evaluate(value => mapPort.postMessage(value), theme);
        await frame.waitForFunction(value => document.documentElement.dataset.lorekit === value, theme);
        assert.deepEqual(await palette(), before);
      }
      await page.evaluate(() => mapPort.postMessage('light; invalid'));
      assert.equal(await evaluate('document.documentElement.dataset.lorekit'), 'dark glass noise');
      console.log('Chrome isolated map, city edit, theme and controls passed', cycle + 1);
    }
    assert.deepEqual(unexpected, []);
  } finally {
    await browser.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
