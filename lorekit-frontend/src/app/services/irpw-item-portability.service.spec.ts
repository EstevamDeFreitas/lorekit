import { createEmptyItemDefinition } from '../models/irpw-item.model';
import { IrpwItemPortabilityService } from './irpw-item-portability.service';

describe('IrpwItemPortabilityService', () => {
  function packageWithAssets(assets: unknown[]) {
    return {
      format: 'lorekit-ironpaw-items', version: 1, system: 'ironpaw',
      package: { id: 'package-1', name: 'Teste' },
      items: [{ portableId: 'portable-1', revision: 1, name: 'Poção', description: '', definition: createEmptyItemDefinition('common') }],
      assets,
    };
  }

  it('round trips protection coverage and general effects and detects changed effects', async () => {
    const definition = createEmptyItemDefinition('protection');
    definition.protection = { tier: 'medium', damage: 'piercing', coverage: ['head'], effects: 'Malha' };
    const item = { id: 'one', portableId: 'original', name: 'Elmo', description: '', effects: 'Protege', definition };
    const catalog = { getItems: () => [item] };
    const service = new IrpwItemPortabilityService({} as never, catalog as never);
    const exported = await service.exportItems([item]);
    const imported = service.prepareImport(JSON.stringify(exported));
    expect(imported.equivalent[0].effects).toBe('Protege');
    expect(imported.equivalent[0].definition.protection?.coverage).toEqual(['head']);
    exported.items[0].effects = 'Outro efeito';
    expect(service.prepareImport(JSON.stringify(exported)).conflicts.length).toBe(1);
  });

  it('validates raster assets by hash, encoding and dimensions', () => {
    const catalog = { getItems: () => [] };
    const db = { runInTransaction: async (operation: () => Promise<void>) => operation() };
    const service = new IrpwItemPortabilityService(db as never, catalog as never);
    const plan = service.prepareImport(JSON.stringify(packageWithAssets([{
      sha256: 'a'.repeat(64), mimeType: 'image/png', base64: 'iVBORw==', width: 32, height: 32,
    }])));
    expect(plan.document.assets[0].sha256).toBe('a'.repeat(64));
  });

  it('rejects paths and remote URLs in image resources', () => {
    const service = new IrpwItemPortabilityService({} as never, { getItems: () => [] } as never);
    expect(() => service.prepareImport(JSON.stringify(packageWithAssets([{
      sha256: 'b'.repeat(64), mimeType: 'image/png', base64: 'file:///tmp/image.png',
    }])))).toThrowError(/base64/);
  });

  it('requires a fresh conflict plan before writing', async () => {
    const local = {
      id: 'local-1', portableId: 'portable-1', revision: 1, name: 'Local', description: '',
      definition: createEmptyItemDefinition('common'), archived: 0,
    };
    const catalog = { getItems: jasmine.createSpy().and.returnValues([], [local]), saveItem: jasmine.createSpy() };
    const db = { runInTransaction: jasmine.createSpy().and.callFake(async (operation: () => Promise<void>) => operation()) };
    const service = new IrpwItemPortabilityService(db as never, catalog as never);
    const plan = service.prepareImport(JSON.stringify(packageWithAssets([])));
    await expectAsync(service.applyImport(plan)).toBeRejectedWithError(/mudou desde a prévia/);
    expect(db.runInTransaction).not.toHaveBeenCalled();
  });
});