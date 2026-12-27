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
  const version = '1.164.0';
  let io;
  let session;
  let loading = false;
  let dirty = false;
  const collections = {
    burg: 'burgs', state: 'states', province: 'provinces', culture: 'cultures',
    religion: 'religions', marker: 'markers', region: 'zones', route: 'routes', river: 'rivers',
  };
  const kinds = Object.keys(collections);
  const send = payload => port?.postMessage({ protocol: 2, session, ...payload });
  const layers = () => FMG.Layers.all.filter(layer => !layer.params.permanent)
    .map(({ id }) => ({ id, visible: FMG.Layers.isOn(id) }));
  let active = false;
  let previous = new Map();
  let timer;
  const announce = () => {
    if (io && port) send({ type: 'ready', version, kinds, layers: layers() });
  };
  window.addEventListener('lorekit-ready', event => { io = event.detail; announce(); });

  // Only trust persisted IDs on the initial load. Clones and replacements
  // created by the editor must never inherit an existing object's identity.
  let identities = new WeakMap();
  const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
  function list(kind) {
    const pack = FMG.pack;
    const result = [];
    const items = pack[collections[kind]] ?? [];
    const counts = new Map();
    if (!active) for (const item of items) {
      const id = item?.lorekitId;
      if (typeof id === 'string' && uuid.test(id)) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    for (const item of items) {
      if (!item || item.removed || !Number.isSafeInteger(item.i) || item.i < 0 ||
          (!item.i && ['burg','state','province','culture','religion'].includes(kind))) continue;
      const points = item.points;
      const cell = item.center ?? item.cells?.[0] ?? item.source;
      const point = Number.isFinite(item.x) ? [item.x, item.y] :
        points?.[Math.floor(points.length / 2)] ?? pack.cells.p[cell];
      if (!point || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) continue;
      const name = item.name || item.type || item.group || kind + ' ' + item.i;
      const stableId = identities.get(item) ??
        (counts.get(item.lorekitId) === 1 ? item.lorekitId : crypto.randomUUID());
      identities.set(item, stableId);
      item.lorekitId = stableId;
      result.push({ ref: { kind, engineId: String(item.i), stableId }, name: String(name).slice(0, 300),
        position: { x: point[0], y: point[1] }, population: Number.isFinite(item.population) ? item.population : undefined });
    }
    return result;
  }
  const key = feature => feature.ref.kind + ':' + feature.ref.stableId;
  function scan(notify) {
    const next = new Map();
    for (const kind of kinds) for (const feature of list(kind)) {
      const id = key(feature);
      next.set(id, feature);
      const old = previous.get(id);
      if (notify && (!old || old.ref.engineId !== feature.ref.engineId || old.name !== feature.name || old.population !== feature.population ||
          old.position.x !== feature.position.x || old.position.y !== feature.position.y)) {
        send({ type: old ? 'feature.updated' : 'feature.created', feature });
      }
    }
    if (notify) for (const [id, feature] of previous) {
      if (!next.has(id)) send({ type: 'feature.deleted', feature });
    }
    previous = next;
  }
  function select(feature) {
    send({ type: 'feature.selected', feature: feature ?? null });
  }
  window.addEventListener('lorekit-target', ({ detail: target }) => {
    if (!active || !(target instanceof Element)) return;
    const label = target.closest('[data-label-type][data-id]');
    const shape = target.closest('[id]');
    const match = /^(burg|state|province|culture|religion|marker|zone|route|river)(\d+)$/.exec(shape?.id);
    const kind = label?.dataset.labelType ?? (match?.[1] === 'zone' ? 'region' : match?.[1]);
    const id = label?.dataset.id ?? match?.[2];
    select(kinds.includes(kind) ? list(kind).find(f => f.ref.engineId === id) : null);
  });
  function changed() {
    if (!active || loading) return;
    clearTimeout(timer);
    timer = setTimeout(() => scan(true), 250);
    if (dirty) return;
    dirty = true;
    send({ type: 'changed' });
  }

  window.addEventListener('map:generated', () => {
    if (!active || loading) return;
    identities = new WeakMap();
    select(null);
    scan(false);
    send({ type: 'map.regenerated' });
    changed();
  });
  for (const event of ['change', 'input', 'lorekit-name', 'lorekit-changed']) {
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
      if (active) send({ type: 'save' });
    }
  }, true);
  async function command(data) {
    if (!io || data?.protocol !== 2 || data.session !== session || typeof data.requestId !== 'string' ||
        !data.requestId || data.requestId.length > 80) return;
    const reply = payload => send({ ...payload, requestId: data.requestId });
    const fail = code => reply({ type: 'error', code });
    if (loading) return fail('busy');
    try {
      if (data.type === 'theme.apply' && typeof data.theme === 'string' && /^(light|dark)( glass)?( noise)?$/.test(data.theme)) {
        document.documentElement.dataset.lorekit = data.theme;
        return reply({ type: 'ok' });
      }
      if (!active) {
        if (!['map.generate', 'map.load'].includes(data.type) || typeof data.name !== 'string' ||
            !data.name.trim() || data.name.length > 100) return fail('invalid');
        loading = true;
        if (data.type === 'map.load') {
          if (typeof data.content !== 'string' || !data.content || data.content.length > 33554432) return fail('invalid');
          await io.load(data.content);
        }
        // The native lifecycle generates one map before announcing readiness.
        if (!FMG.pack?.cells?.i?.length) throw Error();
        FMG.Lore.rename(data.name);
        scan(false);
        FMG.Layers.subscribe(changed);
        active = true;
        return reply({ type: 'map.loaded', layers: layers() });
      }
      switch (data.type) {
        case 'map.serialize': {
          if (FMG.options.app.mode) return fail('editing');
          scan(true);
          const content = io.serialize();
          dirty = false;
          return reply({ type: 'serialized', content });
        }
        case 'feature.list':
          if (data.kind !== undefined && !kinds.includes(data.kind)) return fail('invalid');
          return reply({ type: 'features', features: data.kind ? list(data.kind) : kinds.flatMap(list) });
        case 'feature.select': {
          if (!kinds.includes(data.ref?.kind) || typeof data.ref.engineId !== 'string') return fail('invalid');
          const feature = list(data.ref.kind).find(item => item.ref.engineId === data.ref.engineId &&
            item.ref.stableId === data.ref.stableId);
          if (!feature) return fail('missing');
          FMG.zoomTo(feature.position.x, feature.position.y, 5, 350);
          select(feature);
          return reply({ type: 'ok' });
        }
        case 'layer.list':
          return reply({ type: 'layers', layers: layers() });
        case 'layer.setVisibility':
          if (typeof data.visible !== 'boolean' || !layers().some(layer => layer.id === data.layer)) return fail('invalid');
          if (FMG.options.app.mode) return fail('editing');
          if (data.visible) FMG.Layers.show(data.layer);
          else FMG.Layers.hide(data.layer);
          return reply({ type: 'layers', layers: layers() });
        case 'panel.open':
          if (!panels.has(data.panel)) return fail('invalid');
          document.getElementById('optionsTrigger').click();
          document.getElementById(panels.get(data.panel)).click();
          return reply({ type: 'ok' });
        default: return fail('invalid');
      }
    } catch {
      fail('engine');
    } finally {
      loading = false;
    }
  }
  window.addEventListener('message', event => {
    if (parent === window || event.source !== parent || !origins.has(event.origin) ||
        event.data?.type !== 'lorekit-map' || event.data.protocol !== 2 ||
        typeof event.data.session !== 'string' || !event.data.session || event.data.session.length > 80 ||
        event.ports.length !== 1 || port) return;
    session = event.data.session;
    port = event.ports[0];
    port.onmessage = ({ data }) => void command(data);
    announce();
  });
  window.addEventListener('pagehide', () => { clearTimeout(timer); port?.close(); });
  window.addEventListener('pointerdown', () => { if (active) send({ type: 'focus' }); }, true);
  window.addEventListener('click', event => {
    if (event.target instanceof Element && event.target.closest('a[href]')) event.preventDefault();
  }, true);
})();
