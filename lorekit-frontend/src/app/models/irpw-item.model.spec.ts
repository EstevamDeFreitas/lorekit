import {
  calculateDefensePointsMax,
  createEmptyItemDefinition,
  parseIrpwDefensePoints,
  parseIrpwInventory,
  protectionContribution,
  protectionSummary,
  validateIrpwItemDefinition,
  normalizeIrpwItemDefinition,
  IRPW_EQUIPMENT_SLOTS,
  IRPW_EQUIPMENT_SLOT_LABEL,
} from './irpw-item.model';

describe('Ironpaw item and inventory models', () => {
  it('upgrades legacy heavy armor and treats additional physical types as unique', () => {
    const draft = createEmptyItemDefinition('protection');
    const armor = normalizeIrpwItemDefinition({
      ...draft, protection: { tier: 'heavy', coverage: ['torso'], effects: '', damage: 'cutting', resistance: 'weak' },
    });
    expect(armor.unique).toBeFalse();
    expect(protectionSummary(armor.protection)).toContain('Média · Cortante');
    const enhanced = normalizeIrpwItemDefinition({
      ...armor, protection: { ...armor.protection!, damageTypes: ['cutting', 'blunt', 'blunt'] },
    });
    expect(enhanced.unique).toBeTrue();
    expect(enhanced.protection?.damageTypes).toEqual(['cutting', 'blunt']);
    expect(protectionSummary(enhanced.protection)).toContain('Média · Cortante, Concussivo');
  });

  it('keeps protection coverage, distinguishes CR and flags superior protection as unique', () => {
    const draft = createEmptyItemDefinition('protection');
    expect(validateIrpwItemDefinition(draft).length).toBe(1);
    const definition = normalizeIrpwItemDefinition({
      ...draft, protection: { tier: 'heavy', damage: 'cutting', coverage: ['torso', 'arms', 'arms'],
        resistance: 'medium', extraCR: 1, effects: 'Forro térmico' },
    });
    expect(definition.protection?.coverage).toEqual(['torso', 'arms']);
    expect(definition.unique).toBeTrue();
    expect(validateIrpwItemDefinition(definition)).toEqual([]);
    expect(protectionContribution({
      version: 1, equipment: { armor: 'one' }, backpackOrder: [],
      entries: [{ instanceId: 'one', location: 'equipment', slot: 'armor', quantity: 1, notes: '',
        snapshot: { name: 'Placas', description: '', definition } }],
    })).toBe(4);
    expect(validateIrpwItemDefinition({ ...draft, protection: { tier: 'medium', effects: '', coverage: ['legs'] } }).length).toBe(1);
    expect(validateIrpwItemDefinition({ ...draft, protection: { tier: 'medium', effects: 'Legado' } })).toEqual([]);
  });

  it('validates item unique benefit limits and protection tiers', () => {
    const definition = createEmptyItemDefinition('protection');
    definition.protection = { tier: 'heavy', effects: 'Redução descritiva' };
    definition.unique = true;
    definition.uniqueBenefits = ['um', 'dois', 'três'];
    expect(validateIrpwItemDefinition(definition).length).toBe(1);
    expect(definition.protection.tier).toBe('heavy');
  });

  it('normalizes system and custom colors while rejecting malformed values', () => {
    expect(normalizeIrpwItemDefinition({ color: '#ABCDEF', backgroundColor: '#123456' }).color).toBe('#abcdef');
    expect(normalizeIrpwItemDefinition({ backgroundColor: '#123456' }).backgroundColor).toBe('#123456');
    expect(normalizeIrpwItemDefinition({ color: 'red' }).color).toBeNull();
  });

  it('keeps the three accessory slots and lower underwear slot addressable', () => {
    expect(IRPW_EQUIPMENT_SLOTS).toContain('accessory1');
    expect(IRPW_EQUIPMENT_SLOTS).toContain('accessory2');
    expect(IRPW_EQUIPMENT_SLOTS).toContain('accessory3');
    expect(IRPW_EQUIPMENT_SLOT_LABEL.underwear).toContain('inferior');
    expect(normalizeIrpwItemDefinition({
      equipmentSlots: ['accessory1', 'accessory2', 'accessory3', 'underwear'],
    }).equipmentSlots).toEqual(['accessory1', 'accessory2', 'accessory3', 'underwear']);
  });
  it('keeps current defense points while deriving the maximum', () => {
    const defense = parseIrpwDefensePoints(
      JSON.stringify({ currentPoints: 1 }),
      2,
      3,
    );
    expect(defense.currentPoints).toBe(1);
    expect(calculateDefensePointsMax(defense)).toBe(5);
  });

  it('keeps temporary resistance separate when equipment contributions change', () => {
    const defense = parseIrpwDefensePoints(JSON.stringify({ version: 2, currentPoints: 1.5, manualAdjustment: 1, vocationContribution: 2, protectionContribution: 3, temporaryPoints: 3, temporaryCurrentPoints: 2.5 }));
    defense.protectionContribution = 0;
    expect(calculateDefensePointsMax(defense)).toBe(3);
    const restored = parseIrpwDefensePoints(JSON.stringify(defense));
    expect(restored.temporaryPoints).toBe(3);
    expect(restored.currentPoints).toBe(2);
    expect(restored.temporaryCurrentPoints).toBe(3);
  });

  it('clamps temporary resistance to its capacity and whole-box states', () => {
    const defense = parseIrpwDefensePoints(JSON.stringify({ version: 2, temporaryPoints: 2, temporaryCurrentPoints: 4.25 }));
    expect(defense.temporaryCurrentPoints).toBe(2);
  });

  it('rejects unknown inventory versions without mutating the input', () => {
    const raw = JSON.stringify({ version: 99, entries: [], backpackOrder: [] });
    expect(parseIrpwInventory(raw)).toBeNull();
    expect(
      protectionContribution({
        version: 1,
        entries: [],
        backpackOrder: [],
        equipment: {},
      }),
    ).toBe(0);
  });
});
