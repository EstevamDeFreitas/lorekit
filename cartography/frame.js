// Loaded before the pinned renderer. Each document owns its temporary data.
(() => {
  for (const key of ['localStorage', 'sessionStorage']) {
    const values = new Map();
    Object.defineProperty(window, key, { value: {
      getItem: name => values.get(String(name)) ?? null,
      setItem: (name, value) => values.set(String(name), String(value)),
      removeItem: name => values.delete(String(name)),
      clear: () => values.clear(),
      key: index => Array.from(values.keys())[index] ?? null,
      get length() { return values.size; },
    } });
  }

  const origins = new Set(['lorekit://app', 'https://app.lorekit.online', 'http://localhost:4401', 'http://127.0.0.1:4401']);
  const panels = new Map([['layers', 'layersTab'], ['options', 'optionsTab'], ['tools', 'toolsTab']]);
  let port;
  const version = '1.163.2';
  let io;
  let session;
  let loading = false;
  let dirty = false;
  const announce = () => {
    if (io) port?.postMessage({ type: 'ready', version, protocol: 1 });
  };
  window.addEventListener('lorekit-ready', event => { io = event.detail; announce(); });
  function changed() {
    if (!session || loading || dirty) return;
    dirty = true;
    port.postMessage({ type: 'changed', session });
  }
  for (const event of ['change', 'input', 'map:generated', 'lorekit-name', 'lorekit-changed']) {
    window.addEventListener(event, changed, true);
  }
  window.addEventListener('click', event => {
    if (event.target instanceof Element && event.target.closest('#dialogs button, #mapLayers button, #styleContent button, #dialogs .pointer')) changed();
  }, true);
  window.addEventListener('pointermove', event => {
    if (event.buttons === 1 && event.target instanceof Element && event.target.closest('#map')) changed();
  });
  window.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (session) port.postMessage({ type: 'save', session });
    }
  }, true);
  async function command(data) {
    if (!io || !data || loading || typeof data.requestId !== 'string' || typeof data.session !== 'string') return;
    const respond = payload => port.postMessage({ ...payload, session: data.session, requestId: data.requestId });
    try {
      if (data.type === 'init' && !session) {
        loading = true;
        if (data.content !== undefined) {
          if (typeof data.content !== 'string' || data.content.length > 33554432) throw Error();
          const records = data.content.split('\r\n', 58);
          if (records.length !== 57 || !records[0].startsWith(version + '|')) throw Error();
          await io.load(records);
        }
        if (!window.FMG.pack?.cells?.i?.length || typeof data.name !== 'string' || !data.name.trim() || data.name.length > 100) throw Error();
        window.FMG.Lore.rename(data.name);
        session = data.session;
        respond({ type: 'initialized' });
      } else if (data.type === 'serialize' && session === data.session) {
        if (window.FMG.options.app.mode) return respond({ type: 'editing' });
        const content = io.serialize();
        dirty = false;
        respond({ type: 'serialized', content });
      }
    } catch {
      respond({ type: 'failed' });
    } finally {
      loading = false;
    }
  }
  window.addEventListener('message', event => {
    if (parent === window || event.source !== parent || !origins.has(event.origin) ||
        event.data !== 'lorekit-map:1' || event.ports.length !== 1 || port) return;
    port = event.ports[0];
    port.onmessage = ({ data }) => {
      if (typeof data !== 'string') return void command(data);
      if (/^(light|dark)( glass)?( noise)?$/.test(data)) {
        document.documentElement.dataset.lorekit = data;
      } else if (session && panels.has(data)) {
        document.getElementById('optionsTrigger').click();
        document.getElementById(panels.get(data)).click();
      }
    };
    announce();
  });
  window.addEventListener('pointerdown', () => port?.postMessage({ type: 'focus' }), true);
  window.addEventListener('click', event => {
    if (event.target instanceof Element && event.target.closest('a[href]')) event.preventDefault();
  }, true);
})();
