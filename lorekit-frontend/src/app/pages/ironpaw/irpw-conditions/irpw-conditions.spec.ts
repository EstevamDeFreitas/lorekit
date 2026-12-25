import { CONDITIONS } from '../../../models/irpw-conditions.model';
import { GlobalParameterService } from '../../../services/global-parameter.service';
import { IrpwConditionCatalogService } from '../../../services/irpw-condition-catalog.service';

describe('Ironpaw condition appearance', () => {
  it('fills legacy entries from defaults and keeps customized colors and icons', () => {
    const parameters = jasmine.createSpyObj<GlobalParameterService>('parameters', ['getParameter', 'setParameter']);
    const catalog = new IrpwConditionCatalogService(parameters);
    const original = Object.values(CONDITIONS)[0];
    parameters.getParameter.and.returnValue(JSON.stringify([{ ...original, icon: undefined, color: undefined }]));
    const definitions = catalog.getDefinitions();
    for (const definition of definitions) {
      expect(definition.icon).toMatch(/^fa-[a-z0-9-]+$/);
      expect(definition.color).toMatch(/^#[0-9a-f]{6}$/i);
    }
    const entry = definitions.find(item => item.code === original.code)!;
    expect(entry.icon).toBe(original.icon);
    expect(entry.color).toBe(original.color);
    catalog.saveDefinitions([{ ...entry, icon: 'fa-star', color: '#123456' }]);
    parameters.getParameter.and.returnValue(parameters.setParameter.calls.mostRecent().args[1]);
    expect(catalog.getDefinitions().find(item => item.code === original.code))
      .toEqual(jasmine.objectContaining({ icon: 'fa-star', color: '#123456' }));
  });
});
