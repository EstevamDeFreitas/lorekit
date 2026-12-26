const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const asar = require('@electron/asar');

const rev = 'df91d58a39a87a8d4d45b5a7d4f93b2483b61f4d';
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
    originals.set(target, before);
    fs.writeFileSync(target, after);
  }
  try {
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
    patch('src/controllers/political/burgs/burg-editor.ts', 'const preview = Burgs.getPreview(burg).preview;', 'const preview = null;');
    patch('src/main.ts', 'void start();', `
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
    patch('src/app/lifecycle.ts', /  (registerServiceWorker|initiateAutosave)\(\);/g, '');
    patch('src/services/fonts.ts', /url\(https:\/\/fonts\.gstatic\.com\/[^)]+\)/g, 'local(Georgia)');
    patch('vite.config.ts', 'emptyOutDir: true', 'license: { fileName: "dependencies.md" }, emptyOutDir: true');
    execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--mode', 'electron'], { cwd, stdio: 'inherit' });
  } finally {
    for (const [target, source] of originals) fs.writeFileSync(target, source);
  }
  for (const file of ['sw.js', 'dropbox.html', 'manifest.webmanifest']) fs.unlinkSync(path.join(output, file));
  fs.copyFileSync(path.join(cwd, 'LICENSE'), path.join(__dirname, 'LICENSE.txt'));
  fs.renameSync(path.join(output, 'dependencies.md'), path.join(__dirname, 'dependencies.md'));
  fs.copyFileSync(path.resolve(__dirname, '../lorekit-frontend/node_modules/@fortawesome/fontawesome-free/LICENSE.txt'), path.join(__dirname, 'fontawesome.txt'));
  await asar.createPackage(output, path.join(__dirname, 'azgaar.asar'));
}
build().catch(error => { console.error(error); process.exitCode = 1; });
