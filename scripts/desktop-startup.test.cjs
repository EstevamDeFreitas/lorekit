const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

function startDesktop() {
  const handlers = new Map();
  const windows = [];
  const events = [];
  const dialog = {};

  class Window extends EventEmitter {
    constructor() {
      super();
      this.webContents = new EventEmitter();
      this.webContents.focus = () => events.push('focus renderer');
      windows.push(this);
    }
    loadURL() {}
    isDestroyed() { return false; }
    focus() { events.push('focus window'); }
    close() {
      assert.equal(windows.length, 2, 'the main window exists before the updater closes');
      events.push('close updater');
      this.emit('closed');
    }
  }

  const electron = {
    app: { isPackaged: true, whenReady: () => new Promise(() => {}), on() {} },
    BrowserWindow: Window,
    dialog,
    ipcMain: { handle: (name, callback) => handlers.set(name, callback), on() {} },
    protocol: { registerSchemesAsPrivileged() {} },
  };
  const root = path.resolve(__dirname, '..');
  const context = vm.createContext({
    __dirname: root,
    require: name => name === 'electron' ? electron : name === 'electron-updater' ? {} : require(name),
    console, process, URL,
  });
  vm.runInContext(readFileSync(path.join(root, 'main.js'), 'utf8'), context);
  vm.runInContext('registerIpc(); createUpdateWindow(); openMainOnce(); openMainOnce();', context);
  return { windows, events, dialog, confirmLink: handlers.get('sync:confirm-link') };
}

test('opening from the updater hands keyboard focus to the single main window', () => {
  const { windows, events } = startDesktop();
  assert.equal(windows.length, 2);
  assert.deepEqual(events, ['close updater', 'focus window', 'focus renderer']);
});

test('the cloud link uses an asynchronous dialog attached to the main window', async () => {
  const { windows, dialog, confirmLink } = startDesktop();
  const [updater, main] = windows;
  const event = { senderFrame: { url: 'lorekit://app/index.html' }, sender: main.webContents };
  let response = 1;
  dialog.showMessageBox = async (parent, options) => {
    assert.equal(parent, main);
    assert.equal(options.message, 'Vincular conta?');
    assert.equal(options.detail, 'Entidades: 1');
    assert.equal(options.buttons[options.cancelId], 'Cancelar');
    assert.equal(options.defaultId, options.cancelId);
    return { response };
  };

  assert.equal(await confirmLink(event, 'Vincular conta?', 'Entidades: 1'), false);
  response = 0;
  assert.equal(await confirmLink(event, 'Vincular conta?', 'Entidades: 1'), true);
  await assert.rejects(confirmLink({ ...event, sender: updater.webContents }, 'Vincular conta?', ''), /Untrusted renderer/);
});
