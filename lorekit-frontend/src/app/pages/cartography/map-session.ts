import { ENGINE_VERSION, MAX_MAP_BYTES } from '../../services/cartography.service';

const kinds = ['burg', 'state', 'province', 'culture', 'religion', 'marker', 'region', 'route', 'river'] as const;
export type FeatureKind = typeof kinds[number];
export interface FeatureRef { kind: FeatureKind; engineId: string; stableId: string }
export interface MapFeature {
  ref: FeatureRef;
  name: string;
  position: { x: number; y: number };
  population?: number;
}
interface Layer { id: string; visible: boolean }
type Panel = 'layers' | 'tools' | 'options';
type Command =
  | { type: 'map.generate'; name: string }
  | { type: 'map.load'; name: string; content: string }
  | { type: 'map.serialize' | 'layer.list' }
  | { type: 'feature.list'; kind?: FeatureKind }
  | { type: 'feature.select'; ref: FeatureRef }
  | { type: 'layer.setVisibility'; layer: string; visible: boolean }
  | { type: 'theme.apply'; theme: string }
  | { type: 'panel.open'; panel: Panel };
type Notification = 'focus' | 'changed' | 'save' | 'map.regenerated' | 'feature.selected' | 'feature.updated' | 'feature.created' | 'feature.deleted';

const messages = {
  timeout: 'O editor demorou para responder. Tente novamente.',
  closed: 'Sessão encerrada.',
  invalid: 'Comando ou resposta do editor inválida.',
  version: 'O editor está desatualizado. Atualize o Lorekit.',
  busy: 'O editor ainda não está disponível.',
  missing: 'Elemento não encontrado no mapa.',
  editing: 'Conclua a ferramenta de edição ativa antes de continuar.',
  engine: 'O editor não conseguiu concluir a operação. Verifique o mapa.',
};
export class MapSessionError extends Error {
  constructor(readonly code: keyof typeof messages) { super(messages[code]); }
}
const isFeature = (item: MapFeature) => kinds.includes(item?.ref?.kind) &&
  typeof item.ref.stableId === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(item.ref.stableId) &&
  typeof item.ref.engineId === 'string' && /^\d{1,16}$/.test(item.ref.engineId) &&
  typeof item.name === 'string' && item.name.length <= 300 &&
  Number.isFinite(item.position?.x) && Number.isFinite(item.position?.y) &&
  (item.population === undefined || Number.isFinite(item.population));
const isLayers = (value: Layer[]) => Array.isArray(value) && value.length <= 256 &&
  value.every(layer => typeof layer?.id === 'string' && /^[\w-]{1,64}$/.test(layer.id) && typeof layer.visible === 'boolean');

export class MapSession {
  private readonly id = crypto.randomUUID();
  private port?: MessagePort;
  private state: 'new' | 'connecting' | 'ready' | 'loading' | 'active' | 'closed' = 'new';
  private pending = new Map<string, {
    type: Command['type'] | 'ready';
    resolve: (value: unknown) => void;
    reject: (error: MapSessionError) => void;
    timer: number;
  }>();
  capabilities?: { version: string; kinds: FeatureKind[]; layers: Layer[] };

  constructor(private readonly notify: (event: Notification, feature?: MapFeature) => void) {}

  async connect(frame: HTMLIFrameElement, origin: string, theme: string) {
    if (this.state !== 'new' || !frame.contentWindow) throw new MapSessionError('busy');
    this.state = 'connecting';
    const channel = new MessageChannel();
    this.port = channel.port1;
    this.port.onmessage = ({ data }) => {
      if (this.port !== channel.port1 || data?.session !== this.id || data.protocol !== 2) return;
      if (data.requestId === undefined && data.type !== 'ready') {
        if (this.state !== 'active') return;
        switch (data.type) {
          case 'focus': case 'changed': case 'save': case 'map.regenerated': this.notify(data.type); break;
          case 'feature.selected':
            if (data.feature === null) return this.notify(data.type);
            if (isFeature(data.feature)) this.notify(data.type, data.feature);
            break;
          case 'feature.created': case 'feature.updated': case 'feature.deleted':
            if (isFeature(data.feature)) this.notify(data.type, data.feature);
        }
        return;
      }
      const id = data.requestId ?? '';
      const call = this.pending.get(id);
      if (!call) return;
      this.pending.delete(id);
      clearTimeout(call.timer);
      if (data.type === 'error' && typeof data.code === 'string' && Object.hasOwn(messages, data.code)) {
        return call.reject(new MapSessionError(data.code));
      }
      switch (call.type) {
        case 'ready':
          if (data.version !== ENGINE_VERSION) return call.reject(new MapSessionError('version'));
          if (data.type === 'ready' && Array.isArray(data.kinds) && data.kinds.every((k: FeatureKind) => kinds.includes(k)) && isLayers(data.layers)) {
            this.capabilities = { version: data.version, kinds: data.kinds, layers: data.layers };
            this.state = 'ready';
            return call.resolve(undefined);
          }
          break;
        case 'map.load': case 'map.generate':
          if (data.type === 'map.loaded' && isLayers(data.layers)) {
            this.capabilities!.layers = data.layers;
            this.state = 'active';
            return call.resolve(undefined);
          }
          break;
        case 'map.serialize':
          if (data.type === 'serialized' && typeof data.content === 'string' && data.content.length <= MAX_MAP_BYTES) return call.resolve(data.content);
          break;
        case 'feature.list':
          if (data.type === 'features' && Array.isArray(data.features) && data.features.every(isFeature)) return call.resolve(data.features);
          break;
        case 'layer.list': case 'layer.setVisibility':
          if (data.type === 'layers' && isLayers(data.layers)) {
            this.capabilities!.layers = data.layers;
            return call.resolve(data.layers);
          }
          break;
        default:
          if (data.type === 'ok') return call.resolve(undefined);
      }
      call.reject(new MapSessionError('invalid'));
    };
    const ready = this.wait<void>('', 'ready');
    frame.contentWindow.postMessage({ type: 'lorekit-map', protocol: 2, session: this.id }, origin, [channel.port2]);
    await ready;
    await this.applyTheme(theme);
  }

  private wait<T>(id: string, type: Command['type'] | 'ready') {
    return new Promise<T>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.pending.delete(id);
        reject(new MapSessionError('timeout'));
      }, 60000);
      this.pending.set(id, { type, resolve: value => resolve(value as T), reject, timer });
    });
  }

  private async send<T>(command: Command): Promise<T> {
    if (!this.port || this.state === 'closed') throw new MapSessionError('closed');
    if (command.type === 'map.load' || command.type === 'map.generate') {
      if (this.state !== 'ready') throw new MapSessionError('busy');
      this.state = 'loading';
    } else if (this.state !== 'active' && !(this.state === 'ready' && command.type === 'theme.apply')) {
      throw new MapSessionError('busy');
    }
    const requestId = crypto.randomUUID();
    const result = this.wait<T>(requestId, command.type);
    this.port.postMessage({ ...command, protocol: 2, requestId, session: this.id });
    return result;
  }

  initialize(name: string, content?: string) {
    return this.send<void>(content === undefined ? { type: 'map.generate', name } : { type: 'map.load', name, content });
  }
  serialize() { return this.send<string>({ type: 'map.serialize' }); }
  getFeatures(kind?: FeatureKind) { return this.send<MapFeature[]>({ type: 'feature.list', kind }); }
  selectFeature(ref: FeatureRef) { return this.send<void>({ type: 'feature.select', ref }); }
  getLayers() { return this.send<Layer[]>({ type: 'layer.list' }); }
  setLayerVisibility(layer: string, visible: boolean) { return this.send<Layer[]>({ type: 'layer.setVisibility', layer, visible }); }
  applyTheme(theme: string) { return this.send<void>({ type: 'theme.apply', theme }); }
  openPanel(panel: Panel) { return this.send<void>({ type: 'panel.open', panel }); }

  close() {
    this.state = 'closed';
    this.port?.close();
    this.port = undefined;
    for (const call of this.pending.values()) {
      clearTimeout(call.timer);
      call.reject(new MapSessionError('closed'));
    }
    this.pending.clear();
  }
}
