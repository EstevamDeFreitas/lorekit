import { ENGINE_VERSION } from '../../services/cartography.service';

type Call = { type: 'init'; name: string; content?: string } | { type: 'serialize' };

export class MapSession {
  private readonly id = crypto.randomUUID();
  private port?: MessagePort;
  private reject?: (error: Error) => void;
  private timer?: number;
  private pending?: { id: string; type: Call['type']; resolve: (value: string) => void };

  constructor(private readonly notify: (event: 'focus' | 'changed' | 'save') => void) {}

  connect(frame: HTMLIFrameElement, origin: string, theme: string): Promise<void> {
    const channel = new MessageChannel();
    this.port = channel.port1;
    const ready = new Promise<void>((resolve, reject) => {
      this.watch(reject);
      channel.port1.onmessage = ({ data }) => {
        if (this.port !== channel.port1 || !data || typeof data !== 'object') return;
        if (data.type === 'ready' && !this.pending) {
          if (data.version !== ENGINE_VERSION || data.protocol !== 1) {
            this.fail('O editor está desatualizado. Atualize o Lorekit.');
            return;
          }
          this.clear();
          resolve();
          return;
        }
        if (data.type === 'focus') return this.notify('focus');
        if (data.session !== this.id) return;
        if (data.type === 'changed' || data.type === 'save') return this.notify(data.type);
        const call = this.pending;
        if (!call || call.id !== data.requestId) return;
        if (data.type === 'editing') return this.fail('Conclua a ferramenta de edição ativa antes de salvar.');
        if (call.type === 'init' && data.type === 'initialized') call.resolve('');
        else if (call.type === 'serialize' && data.type === 'serialized' && typeof data.content === 'string') call.resolve(data.content);
        else return this.fail(call.type === 'init' ? 'Não foi possível abrir o mapa. Verifique o arquivo.' : 'Não foi possível gerar o arquivo editável.');
        this.clear();
      };
    });
    frame.contentWindow?.postMessage('lorekit-map:1', origin, [channel.port2]);
    this.control(theme);
    return ready;
  }

  control(action: string): void {
    this.port?.postMessage(action);
  }

  request(command: Call): Promise<string> {
    return new Promise((resolve, reject) => {
      if (!this.port || this.pending) return reject(Error('O editor não está disponível.'));
      this.watch(reject);
      this.pending = { id: crypto.randomUUID(), type: command.type, resolve };
      this.port.postMessage({ ...command, requestId: this.pending.id, session: this.id });
    });
  }

  private watch(reject: (error: Error) => void) {
    this.reject = reject;
    this.timer = window.setTimeout(() => this.fail('O editor demorou para responder. Tente novamente.'), 60000);
  }

  private clear() {
    clearTimeout(this.timer);
    this.pending = undefined;
    this.reject = undefined;
  }

  private fail(message: string) {
    this.reject?.(Error(message));
    this.clear();
  }

  close() {
    this.fail('Sessão encerrada.');
    this.port?.close();
    this.port = undefined;
  }
}
