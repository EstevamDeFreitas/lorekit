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
  let ready = false;
  let name = '';
  const announce = () => {
    if (ready) port?.postMessage({ type: 'ready', name });
  };
  window.addEventListener('lorekit-ready', () => { ready = true; announce(); });
  window.addEventListener('lorekit-name', event => {
    if (typeof event.detail === 'string') name = event.detail.slice(0, 100);
    announce();
  });
  window.addEventListener('message', event => {
    if (parent === window || event.source !== parent || !origins.has(event.origin) ||
        event.data !== 'lorekit-map:1' || event.ports.length !== 1 || port) return;
    port = event.ports[0];
    port.onmessage = ({ data }) => {
      if (typeof data !== 'string') return;
      if (/^(light|dark)( glass)?( noise)?$/.test(data)) {
        document.documentElement.dataset.lorekit = data;
      } else if (ready && panels.has(data)) {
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
