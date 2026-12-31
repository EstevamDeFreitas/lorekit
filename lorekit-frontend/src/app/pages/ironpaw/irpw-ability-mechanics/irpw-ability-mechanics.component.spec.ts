import { TestBed } from '@angular/core/testing';
import { normalizeAbilityMechanics } from '../../../models/irpw-ability.model';
import { IrpwAbilityMechanicsComponent } from './irpw-ability-mechanics.component';
import { IrpwVocationHability } from '../../../models/irpw-vocation.model';

describe('Ironpaw ability editor', () => {
  it('keeps multiline notes separate from the basic effect after editing and loading', async () => {
    const fixture = TestBed.createComponent(IrpwAbilityMechanicsComponent);
    const ability: IrpwVocationHability = { type: 'technical', description: 'Salto' };
    fixture.componentRef.setInput('ability', ability);
    fixture.detectChanges();
    await fixture.whenStable();
    const view = fixture.nativeElement as HTMLElement;
    const field = view.querySelector('label textarea') as HTMLTextAreaElement;
    field.value = 'Uma vez por turno.\n\nExige espaço.';
    field.dispatchEvent(new Event('input'));
    expect(ability.description).toBe('Salto');
    const saved = normalizeAbilityMechanics(ability);
    expect(saved.notes).toBe(field.value);
    fixture.componentRef.setInput('ability', { type: 'technical', description: ability.description, ...saved });
    fixture.componentRef.setInput('readonly', true);
    fixture.detectChanges();
    expect(view.innerText).toContain(field.value);
  });

  it('shows only populated details in read-only mode', () => {
    const fixture = TestBed.createComponent(IrpwAbilityMechanicsComponent);
    fixture.componentRef.setInput('readonly', true);
    fixture.componentRef.setInput('ability', { type: 'magic', description: '', core: 'Defesa', tags: 'gelo, proteção' });
    fixture.detectChanges();
    const view = fixture.nativeElement as HTMLElement;
    expect(view.textContent).toContain('Núcleo Defesa');
    expect(view.textContent).toContain('Tags gelo, proteção');
    fixture.componentRef.setInput('ability', { type: 'magic', spellKind: 'trick', description: '', core: ' ', tags: 'luz' });
    fixture.detectChanges();
    expect(view.textContent).not.toContain('Núcleo');
    expect(view.textContent).not.toContain('Observações');
    expect(view.textContent).toContain('Tags luz');
  });

  it('combines the selected grade cost with the remodeling surcharge', () => {
    const fixture = TestBed.createComponent(IrpwAbilityMechanicsComponent);
    const ability: IrpwVocationHability = { type: 'magic', description: '', grade: 'minor', cost: 2, variations: [{ grade: 'medium', cost: 6, description: '' }] };
    fixture.componentRef.setInput('ability', ability);
    fixture.detectChanges();
    fixture.componentInstance.addRemodeling();
    const remodeling = ability.remodelings![0];
    expect(fixture.componentInstance.remodelingCost(remodeling)).toBe(3);
    remodeling.kind = 'potential';
    fixture.componentInstance.changeRemodeling(remodeling);
    expect(remodeling.grade).toBe('medium');
    expect(fixture.componentInstance.remodelingCost(remodeling)).toBe(8);
    fixture.componentInstance.removeRemodeling(0);
    expect(ability.remodelings).toEqual([]);
  });
  it('emits changes when creating a variation and resets mechanics for a trick', () => {
    const fixture = TestBed.createComponent(IrpwAbilityMechanicsComponent);
    const ability: IrpwVocationHability = { type: 'magic', description: '', grade: 'minor' };
    fixture.componentRef.setInput('ability', ability);
    const changed = jasmine.createSpy('changed');
    fixture.componentInstance.changed.subscribe(changed);
    fixture.componentInstance.addVariation();
    fixture.componentInstance.setVariationGrade(0, 'major');
    expect(ability.variations?.[0].cost).toBe(5);
    expect(changed).toHaveBeenCalled();
    fixture.componentInstance.setSpellKind('trick');
    fixture.detectChanges();
    expect(ability.cost).toBe(0);
    expect(ability.variations).toEqual([]);
    expect(fixture.nativeElement.textContent).toContain('não podem ser remodelados');
    expect(fixture.nativeElement.querySelector('label textarea')).not.toBeNull();
    expect(fixture.nativeElement.querySelectorAll('.mechanics textarea').length).toBe(0);
  });
});
