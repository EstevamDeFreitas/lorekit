import { ATTRIBUTE_GROUP, ATTRIBUTE_GROUP_SKILLS, SKILL } from '../../../models/irpw-attributes-skills.model';
import { CONDITION, CONDITIONS, CONDITION_SEVERITY } from '../../../models/irpw-conditions.model';
import { IrpwCharacterSheet } from '../../../models/irpw-character-sheet.model';
import { IrpwCharacterSheetComponent } from './irpw-character-sheet.component';

describe('Ironpaw resource and conjuration persistence', () => {
  function createSheet(): IrpwCharacterSheetComponent {
    const sheet = Object.create(IrpwCharacterSheetComponent.prototype) as IrpwCharacterSheetComponent;
    Object.assign(sheet, {
      selectedCharacterId: 'character-1', selectedCharacter: null, currentSheet: new IrpwCharacterSheet('character-1'),
      irpwSpecieService: { getConfig: () => null }, vocationSkillMinimums: {}, activeConditionsData: [], marksData: [],
      scheduleAutoSave: jasmine.createSpy('scheduleAutoSave'), updateRollFormulaIfAuto: jasmine.createSpy('updateRollFormulaIfAuto'),
    });
    return sheet;
  }
  it('persists condition selection, severity and removal without a save button', () => {
    const sheet = createSheet();
    sheet.conditionDefinitions = Object.values(CONDITIONS);
    sheet.pendingConditionsData = [];
    sheet.seriousWoundCount = 0;
    sheet.lifepointsData = { maxPoints: 4, currentPoints: 4, temporaryPoints: 0, temporaryCurrentPoints: 0 };
    sheet.onPendingConditionToggle(CONDITION.CLUMSY, true);
    expect(JSON.parse(sheet.currentSheet!.conditions!)).toEqual([{ code: CONDITION.CLUMSY, severity: CONDITION_SEVERITY.LIGHT }]);
    sheet.onPendingConditionSeverityChange(CONDITION.CLUMSY, CONDITION_SEVERITY.MODERATE);
    expect(JSON.parse(sheet.currentSheet!.conditions!)[0].severity).toBe(CONDITION_SEVERITY.MODERATE);
    sheet.onPendingConditionToggle(CONDITION.CLUMSY, false);
    expect(sheet.currentSheet!.conditions).toBeNull();
    expect(sheet.scheduleAutoSave).toHaveBeenCalledTimes(3);
  });
  it('applies Morrendo only at zero with an untreated wound, including legacy wounds', () => {
    const sheet = createSheet();
    sheet.conditionDefinitions = Object.values(CONDITIONS);
    sheet.currentSheet!.lifepoints = JSON.stringify({ maxPoints: 6, currentPoints: 4 });
    sheet.currentSheet!.seriousWoundCount = 2;
    sheet.parseLifepoints();
    sheet.addSeriousWound();
    sheet.addSeriousWound();
    expect(sheet.currentSheet!.seriousWoundCount).toBe(3);
    expect(sheet.activeConditionsData).toEqual([]);
    sheet.openLifeSettingsOverlay();
    sheet.setLifePointsToZero();
    expect(sheet.isLifeSettingsOpen).toBeFalse();
    expect(sheet.activeConditionsData.map(c => c.code)).toEqual([CONDITION.DYING]);
    sheet.setWoundStabilized(0, true);
    sheet.setWoundStabilized(2, true);
    sheet.parseLifepoints();
    expect(sheet.lifepointsData.stabilizedWounds).toEqual([true, false, true]);
    expect(sheet.hasUntreatedWound).toBeTrue();
    sheet.removeSeriousWound(1);
    expect(sheet.activeConditionsData.map(c => c.code)).toEqual([CONDITION.FAINTING]);
    expect(sheet.currentSheet!.seriousWoundCount).toBe(2);
    sheet.setWoundStabilized(1, false);
    expect(sheet.activeConditionsData.map(c => c.code)).toEqual([CONDITION.DYING]);
    sheet.setLifePoints(1, 2);
    expect(sheet.activeConditionsData).toEqual([]);
    expect(sheet.currentSheet!.conditions).toBeNull();
  });

  it('keeps zero CV without open wounds in Desmaiando and saves stabilization', () => {
    const sheet = createSheet();
    sheet.conditionDefinitions = Object.values(CONDITIONS);
    sheet.currentSheet!.lifepoints = JSON.stringify({ maxPoints: 6, currentPoints: 0 });
    sheet.parseLifepoints();
    sheet.parseConditions();
    expect(sheet.activeConditionsData.map(c => c.code)).toEqual([CONDITION.FAINTING]);
    sheet.addSeriousWound();
    expect(sheet.activeConditionsData.map(c => c.code)).toEqual([CONDITION.DYING]);
    sheet.setWoundStabilized(0, true);
    sheet.parseLifepoints();
    sheet.parseConditions();
    expect(sheet.activeConditionsData.map(c => c.code)).toEqual([CONDITION.FAINTING]);
    expect(sheet.hasUntreatedWound).toBeFalse();
  });

  it('loads legacy quarter values into half-box life states', () => {
    const sheet = createSheet();
    sheet.currentSheet!.lifepoints = JSON.stringify({ maxPoints: 4, currentPoints: 2.25 });
    sheet.parseLifepoints();
    expect(sheet.lifepointsData.currentPoints).toBe(2.5);
    expect(sheet.getLifeFillHalves(3)).toBe(1);
  });
  it('adds full temporary life boxes while keeping permanent life independent', () => {
    const sheet = createSheet();
    sheet.lifepointsData = { maxPoints: 4, currentPoints: 1.5, temporaryPoints: 2, temporaryCurrentPoints: 1 };
    sheet.pendingLifeMaxPoints = 4;
    sheet.pendingLifeTemporaryPoints = 3;
    spyOn(sheet, 'onLifepointsChange');
    sheet.saveLifeMaxPoints();
    expect(sheet.lifepointsData.temporaryCurrentPoints).toBe(2);
    sheet.toggleTemporaryLife(2);
    expect(sheet.lifepointsData.temporaryCurrentPoints).toBe(1);
    expect(sheet.lifepointsData.currentPoints).toBe(1.5);
  });
  it('does not restore spent temporary boxes when saving the same capacity', () => {
    const sheet = createSheet();
    sheet.lifepointsData = { maxPoints: 4, currentPoints: 2, temporaryPoints: 3, temporaryCurrentPoints: 0 };
    sheet.pendingLifeMaxPoints = 4;
    sheet.pendingLifeTemporaryPoints = 3;
    spyOn(sheet, 'onLifepointsChange');
    sheet.saveLifeMaxPoints();
    expect(sheet.lifepointsData.temporaryCurrentPoints).toBe(0);
  });
  it('toggles permanent and temporary resistance by whole boxes', () => {
    const sheet = createSheet();
    sheet.defensepointsData = { version: 2, currentPoints: 0, vocationContribution: 3, protectionContribution: 0, manualAdjustment: 0, temporaryPoints: 2, temporaryCurrentPoints: 0 };
    spyOn(sheet, 'onDefensepointsChange');
    sheet.setDefensePoints(2);
    expect(sheet.defensepointsData.currentPoints).toBe(2);
    sheet.setDefensePoints(2);
    expect(sheet.defensepointsData.currentPoints).toBe(1);
    expect(sheet.getResistanceFillState(2)).toBe(0);
    sheet.setTemporaryResistance(2);
    expect(sheet.defensepointsData.temporaryCurrentPoints).toBe(2);
    sheet.setTemporaryResistance(2);
    expect(sheet.defensepointsData.temporaryCurrentPoints).toBe(1);
    expect(sheet.defensepointsData.currentPoints).toBe(1);
  });
  it('retains Conjuração training when its parent attribute changes and after reload', () => {
    const sheet = createSheet();
    sheet.parseAttributes();
    sheet.conjurationAttribute = ATTRIBUTE_GROUP.MIND;
    sheet.conjurationLevel = 2;
    sheet.attributesData['BODY'].value = 3;
    sheet.onConjurationAttributeChange(ATTRIBUTE_GROUP.BODY);
    expect(sheet.getAttributeSkills(ATTRIBUTE_GROUP.BODY)).toContain(SKILL.CONJURATION);
    expect(sheet.getAttributeSkills(ATTRIBUTE_GROUP.MIND)).not.toContain(SKILL.CONJURATION);
    expect(sheet.getSkillRollSummary(ATTRIBUTE_GROUP.BODY, SKILL.CONJURATION)).toBe('2d10 + 1 + 3');
    sheet.parseAttributes();
    expect(sheet.conjurationAttribute).toBe(ATTRIBUTE_GROUP.BODY);
    expect(sheet.conjurationLevel).toBe(2);
    expect(ATTRIBUTE_GROUP_SKILLS.BODY).not.toContain(SKILL.CONJURATION);
  });
});
