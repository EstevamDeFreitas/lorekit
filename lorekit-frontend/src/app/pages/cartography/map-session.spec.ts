import { ENGINE_VERSION } from '../../services/cartography.service';
import { MapSession } from './map-session';

describe('MapSession', () => {
  let session: MapSession;
  let remote: MessagePort;
  let id: string;
  let frame: HTMLIFrameElement;
  let events: jasmine.Spy;

  beforeEach(() => {
    events = jasmine.createSpy();
    session = new MapSession(events);
    frame = { contentWindow: { postMessage: (data: { session: string }, origin: string, ports: MessagePort[]) => {
      expect(origin).toBe('https://maps.test');
      id = data.session;
      remote = ports[0];
      remote.onmessage = ({ data }) => {
        const type = data.type === 'map.generate' ? 'map.loaded' : 'ok';
        remote.postMessage({ protocol: 2, session: id, requestId: data.requestId, type, layers: [] });
      };
      remote.postMessage({ protocol: 2, session: id, type: 'ready', version: ENGINE_VERSION, kinds: ['burg'], layers: [] });
    } } } as unknown as HTMLIFrameElement;
  });
  afterEach(() => { session.close(); remote?.close(); });

  async function start() {
    await session.connect(frame, 'https://maps.test', 'dark');
    await session.initialize('Test');
  }

  it('filters old sessions, invalid features and unknown requests', async () => {
    await start();
    expect(session.capabilities?.kinds).toEqual(['burg']);
    remote.postMessage({ protocol: 1, session: id, type: 'changed' });
    remote.postMessage({ protocol: 2, session: 'old', type: 'changed' });
    remote.postMessage({ protocol: 2, session: id, type: 'feature.selected', feature: {} });
    remote.postMessage({ protocol: 2, session: id, type: 'save', requestId: 'expired' });
    remote.postMessage({ protocol: 2, session: id, type: 'focus' });
    await session.openPanel('tools');
    expect(events.calls.allArgs()).toEqual([['focus']]);
    await expectAsync(session.getFeatures()).toBeRejectedWith(jasmine.objectContaining({code: 'invalid'}));
  });

  it('correlates concurrent calls and cancels pending requests on close', async () => {
    await start();
    let first: string;
    remote.onmessage = ({ data }) => {
      if (data.type === 'feature.list') { first = data.requestId; return; }
      remote.postMessage({ ...data, type: 'layers', layers: [] });
      remote.postMessage({ ...data, requestId: first, type: 'features', features: [] });
    };
    expect(await Promise.all([session.getFeatures(), session.getLayers()])).toEqual([[], []]);
    const pending = session.serialize();
    session.close();
    await expectAsync(pending).toBeRejectedWith(jasmine.objectContaining({code: 'closed'}));
  });

  it('expires unacknowledged requests', async () => {
    await start();
    jasmine.clock().install();
    try {
      const pending = session.serialize();
      jasmine.clock().tick(60001);
      await expectAsync(pending).toBeRejectedWith(jasmine.objectContaining({code: 'timeout'}));
    } finally { jasmine.clock().uninstall(); }
  });
});
