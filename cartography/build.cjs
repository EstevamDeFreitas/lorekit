const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const asar = require('@electron/asar');

const rev = '2d77578cf10b91b6abd47253885c4448afc5dca3';
const cwd = path.resolve(__dirname, '../.azgaar-source');
const output = path.join(cwd, 'dist-electron/renderer');
const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
if (git('rev-parse', 'HEAD') !== rev || git('status', '--porcelain')) {
  throw Error('Use a clean Azgaar checkout at ' + rev);
}

async function build() {
  const originals = new Map();
  function patch(file, pattern, replacement) {
    const target = path.join(cwd, file);
    const before = fs.readFileSync(target, 'utf8');
    const after = before.replace(pattern, replacement);
    if (after === before) throw Error('Patch failed: ' + file);
    if (!originals.has(target)) originals.set(target, before);
    fs.writeFileSync(target, after);
  }
  try {
    patch('src/ui/map/viewbox-events.ts', 'const target = getMapTarget(event);',
      'const target = getMapTarget(event); window.dispatchEvent(new CustomEvent("lorekit-target", {detail: target}));');
    // Lorekit owns close handling, including the desktop save barrier.
    patch('src/app/shell.ts', /if \(!isLocalhost\(\) && !isElectron\(\)\) window\.onbeforeunload = [^;]+;/, '');
    patch('src/model/story/lore.ts', 'options.map.lore.name = requireName(name);',
      'options.map.lore.name = requireName(name); window.dispatchEvent(new CustomEvent("lorekit-name", {detail: options.map.lore.name}));');
    patch('src/app/lifecycle.ts', 'initiateAutosave();', `
      const { Save } = await import("@/services/io/save");
      const { Load } = await import("@/services/io/load");
      window.dispatchEvent(new CustomEvent("lorekit-ready", {detail: {
        serialize: () => Save.prepareMapData(),
        load: async content => {
          document.getElementById("coas").innerHTML = "";
          await Load.loadLorekit(content);
        }
      }}));`);
    patch('src/app/lifecycle.ts', /if \(workingMinutes < 1\) \{\s*regenerateMap\(config\);\s*return;\s*\}/, '');
    patch('src/services/io/load.ts', 'function parseLoadedData(data: string[], mapVersion: string | null)',
      'function parseLoadedData(data: string[], mapVersion: string | null, strict = false)');
    patch('src/services/io/load.ts', 'Options.applyLoaded(settings);',
      'if (strict && settings.viewOnly) throw Error(); Options.applyLoaded(settings);');
    patch('src/services/io/load.ts', /log\.error\(error\);\s*StatusLine\.clear\(\);/,
      'if (strict) throw error; log.error(error); StatusLine.clear();');
    patch('src/services/io/load.ts', 'export const Load = {', `
      async function loadLorekit(content: string) {
        const records = splitRecords(content);
        const version = parseMapVersion(records[0].split("|")[0]);
        if (records.length < 10 || !isValidVersion(version) ||
            compareVersions(version, "0.70.0").isOlder || compareVersions(version, VERSION).isNewer) throw Error();
        await parseLoadedData(records, version, true);
      }
      export const Load = { loadLorekit,`);
    patch('src/model/graph/pack-generator.ts', 'this.revision++;',
      'this.revision++; window.dispatchEvent(new Event("lorekit-changed"));');
    patch('src/services/local-db.ts', /^[\s\S]+$/, `
      const records = new Map();
      export const LocalDB = {
        isSupported: () => true,
        get: async key => structuredClone(records.get(key) ?? null),
        set: async (key, value) => { records.set(key, structuredClone(value)); },
        remove: async key => { records.delete(key); },
      };`);
    patch('src/main.ts', 'resolveLanguage(app?.language)', 'resolveLanguage(app?.language ?? "pt-BR")');
    // Only ship the pinned built-in rules. Never evaluate expressions supplied by maps.
    const goods = fs.readFileSync(path.join(cwd, 'src/data/goods.ts'), 'utf8');
    const rules = new Set(Array.from(goods.matchAll(/distribution: (['"])(.*?)\1/g), match => match[2]));
    if (!rules.size) throw Error('Missing goods rules');
    const cases = Array.from(rules, rule => {
      const expression = rule.replace(/\b(\w+)\(/g, 'methods.$1(');
      return 'case ' + JSON.stringify(rule) + ': return ' + expression + ';';
    });
    patch('src/model/economy/goods-generator.ts', /const methods = .*\s+const spread = new Function.*;/,
      'const spread = methods => { switch (good.distribution) { ' + cases.join('\n') + ' default: return false; } };');
    patch('src/controllers/political/burgs/burg-editor.ts', 'const request = BurgPreview.get(pack.burgs[selectedId]);', 'const request = Promise.resolve(null);');
    patch('src/main.ts', 'void start();', `
      // Every temporary partition would otherwise be treated as a first visit.
      localStorage.setItem('version', '${require(path.join(cwd, 'package.json')).version}');
      localStorage.setItem('fmg-disable-click-arrow-tooltip', 'true');
      for (const type of ['dragover', 'drop']) {
        window.addEventListener(type, event => {
          event.preventDefault();
          event.stopImmediatePropagation();
        }, true);
      }
      window.addEventListener('click', event => {
        if (event.target instanceof HTMLInputElement && event.target.type === 'file') event.preventDefault();
      }, true);
      void start();
    `);
    patch('src/app/lifecycle.ts', 'registerServiceWorker();', '');
    patch('src/services/fonts.ts', /url\(https:\/\/fonts\.gstatic\.com\/[^)]+\)/g, 'local(Georgia)');
    patch('vite.config.ts', 'emptyOutDir: true', 'license: { fileName: "dependencies.md" }, emptyOutDir: true');
    execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--mode', 'electron'], { cwd, stdio: 'inherit' });
  } finally {
    for (const [target, source] of originals) fs.writeFileSync(target, source);
  }
  for (const file of ['sw.js', 'dropbox.html', 'manifest.webmanifest']) fs.unlinkSync(path.join(output, file));
  const index = path.join(output, 'index.html');
  fs.copyFileSync(path.join(__dirname, 'frame.js'), path.join(output, 'frame.js'));
  fs.writeFileSync(index, fs.readFileSync(index, 'utf8').replace('<head>', '<head><script src="./frame.js"></script>').replace('</head>',
    '<link rel="stylesheet" href="./cartography-palette.css"><link rel="stylesheet" href="./editor.css"></head>'));
  fs.copyFileSync(path.join(cwd, 'LICENSE'), path.join(__dirname, 'LICENSE.txt'));
  fs.renameSync(path.join(output, 'dependencies.md'), path.join(__dirname, 'dependencies.md'));
  fs.copyFileSync(path.resolve(__dirname, '../lorekit-frontend/node_modules/@fortawesome/fontawesome-free/LICENSE.txt'), path.join(__dirname, 'fontawesome.txt'));
  await asar.createPackage(output, path.join(__dirname, 'azgaar.asar'));
}
build().catch(error => { console.error(error); process.exitCode = 1; });
