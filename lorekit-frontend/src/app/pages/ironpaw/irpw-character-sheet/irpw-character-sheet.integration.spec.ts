import { ATTRIBUTE_GROUP_SKILLS, SKILL } from '../../../models/irpw-attributes-skills.model';
import { IrpwCharacterSheetComponent } from './irpw-character-sheet.component';

describe('Ironpaw sheet dialog edits', () => {
  it('applies active mark floors without overwriting base values and removes dormant effects', () => {
    const sheet = Object.create(IrpwCharacterSheetComponent.prototype);
    sheet.currentSheet = {};
    sheet.scheduleAutoSave = () => {};
    sheet.entityHistory = { invalidate: () => {} };
    sheet.expandedMarkIndexes = new Set();
    const [group, [skill]] = Object.entries(ATTRIBUTE_GROUP_SKILLS)[0];
    sheet.vocationSkillMinimums = { [skill]: 1 };
    sheet.attributesData = { [group]: { value: 1, skills: { [skill]: 0 } } };
    sheet.parseMarks();
    sheet.addMark();
    const mark = sheet.marksData[0];
    mark.name = 'Lua';
    mark.attributes[group].value = 2;
    mark.attributes[group].skills[skill] = 3;
    mark.habilities = [{ id: 'a', type: 'passive', name: 'Visão' }, { id: 'b', type: 'technical', name: 'Salto' }];
    mark.weaknesses = [{ name: 'Prata' }];
    sheet.onMarksChange();
    sheet.parseMarks();
    sheet.refreshInheritedHabilities();
    expect(sheet.isSkillAtVocationMinimum(group, skill)).toBeTrue();
    expect(sheet.getSkillLevel(group, skill)).toBe(3);
    expect(sheet.effectiveAttribute(group)).toBe(2);
    expect(sheet.weaknesses[0].origin).toBe('Marco · Lua');
    expect(sheet.getInheritedHabilitiesByType('passive')[0].name).toBe('Visão');
    expect(sheet.getInheritedHabilitiesByType('technical')[0].name).toBe('Salto');
    sheet.marksData[0].active = false;
    sheet.onMarksChange();
    expect(sheet.effectiveAttribute(group)).toBe(1);
    expect(sheet.getSkillLevel(group, skill)).toBe(1);
    expect(sheet.weaknesses).toEqual([]);
    expect(sheet.inheritedHabilitiesData).toEqual([]);
  });

  it('keeps successive edits through serialization and reopening', () => {
    const sheet = Object.create(IrpwCharacterSheetComponent.prototype);
    sheet.currentSheet = {};
    sheet.scheduleAutoSave = () => {};
    sheet.entityHistory = { invalidate: () => {} };
    sheet.expandedMarkIndexes = new Set();
    sheet.attributeGroupEntries = Object.entries(ATTRIBUTE_GROUP_SKILLS);
    sheet.parseMarks();
    sheet.parseHabilities();
    sheet.addMark();
    const mark = sheet.marksData[0];
    sheet.addMarkHability(0);
    const nested = mark.habilities[0];
    sheet.addHability();
    const ability = sheet.habilitiesData[0];
    for (const text of ['L', 'Luz', 'Luz lunar']) {
      mark.name = text;
      sheet.onMarksChange();
      nested.description = text;
      sheet.onMarksChange();
      ability.name = text;
      sheet.onHabilitiesChange();
    }
    sheet.setHabilityType(0, 'magic');
    ability.description = 'Ilumina o caminho';
    sheet.onHabilitiesChange();
    sheet.parseMarks();
    sheet.parseHabilities();
    expect(sheet.marksData[0].name).toBe('Luz lunar');
    expect(sheet.marksData[0].habilities[0].description).toBe('Luz lunar');
    expect(sheet.habilitiesData[0].name).toBe('Luz lunar');
    expect(sheet.habilitiesData[0].type).toBe('magic');
    expect(sheet.habilitiesData[0].description).toBe('Ilumina o caminho');
  });
});

describe('Ironpaw character sheet assignment transitions', () => {
  function createCharacterAttributes() {
    const attributes: Record<string, { value: number | null; skills: Record<string, number> }> = {};
    for (const group of Object.keys(ATTRIBUTE_GROUP_SKILLS)) {
      attributes[group] = { value: null, skills: {} };
      for (const skill of ATTRIBUTE_GROUP_SKILLS[group as keyof typeof ATTRIBUTE_GROUP_SKILLS]) {
        attributes[group].skills[skill] = 0;
      }
    }
    return attributes;
  }

  function createSheet(): any {
    const sheet = Object.create(IrpwCharacterSheetComponent.prototype) as any;
    sheet.selectedCharacterId = 'character-1';
    sheet.selectedCharacter = {
      id: 'character-1',
      ParentSpecies: { id: 'species-old' },
      ParentIRPWVocation: { id: 'vocation-old', attributes: null },
    };
    sheet.selectedSpecieId = 'species-new';
    sheet.selectedVocationId = 'vocation-new';
    sheet.characters = [sheet.selectedCharacter];
    sheet.filteredCharacters = [sheet.selectedCharacter];
    sheet.availableSpecies = [{ id: 'species-new', name: 'Nova espécie' }];
    sheet.availableVocations = [{ id: 'vocation-new', name: 'Nova vocação', attributes: JSON.stringify({ BODY: { skills: { [SKILL.ATHLETICS]: 2 } } }) }];
    sheet.attributesData = createCharacterAttributes();
    sheet.attributesData.BODY.skills[SKILL.ATHLETICS] = 3;
    sheet.characterService = {
      saveCharacterSpecie: jasmine.createSpy('saveCharacterSpecie'),
      saveCharacterVocation: jasmine.createSpy('saveCharacterVocation'),
    };
    sheet.irpwSpecieService = { ensureConfig: jasmine.createSpy('ensureConfig').and.returnValue({ id: 'species-new' }) };
    sheet.applySpeciesPerceptionMinimums = jasmine.createSpy('applySpeciesPerceptionMinimums');
    sheet.recalculateLifeMinimum = jasmine.createSpy('recalculateLifeMinimum');
    sheet.onAttributesChange = jasmine.createSpy('onAttributesChange');
    sheet.refreshInheritedHabilities = jasmine.createSpy('refreshInheritedHabilities');
    return sheet;
  }

  it('resets skills and applies the new vocation minimums', () => {
    const sheet = createSheet();

    sheet.onVocationSelect();

    expect(sheet.characterService.saveCharacterVocation).toHaveBeenCalledWith('character-1', 'vocation-new');
    expect(sheet.attributesData.BODY.skills[SKILL.ATHLETICS]).toBe(2);
    expect(sheet.onAttributesChange).toHaveBeenCalled();
    expect(sheet.recalculateLifeMinimum).toHaveBeenCalled();
  });

  it('preserves skills and replaces only species-derived values on species change', () => {
    const sheet = createSheet();
    sheet.selectedCharacter.ParentIRPWVocation = { id: 'vocation-old' };
    sheet.attributesData.BODY.skills[SKILL.ATHLETICS] = 3;

    sheet.onSpecieSelect();

    expect(sheet.characterService.saveCharacterSpecie).toHaveBeenCalledWith('character-1', 'species-new');
    expect(sheet.attributesData.BODY.skills[SKILL.ATHLETICS]).toBe(3);
    expect(sheet.applySpeciesPerceptionMinimums).toHaveBeenCalledWith('species-new');
    expect(sheet.recalculateLifeMinimum).toHaveBeenCalled();
  });
});
