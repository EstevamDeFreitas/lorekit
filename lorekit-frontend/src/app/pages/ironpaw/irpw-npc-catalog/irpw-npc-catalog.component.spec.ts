import { ConfirmService } from '../../../components/confirm-dialog/confirm-dialog.component';
import { provideRouter } from '@angular/router';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { Dialog } from '@angular/cdk/dialog';
import { By } from '@angular/platform-browser';
import { InputComponent } from '../../../components/input/input.component';
import { ComboBoxComponent } from '../../../components/combo-box/combo-box.component';
import { createNpcDefinition } from '@lorekit/ironpaw';
import { IrpwNpcCatalogComponent } from './irpw-npc-catalog.component';
import {
  IrpwNpcCatalogService,
  IrpwCatalogNpc,
} from '../../../services/irpw-npc-catalog.service';
import { ImageService } from '../../../services/image.service';

describe('NPC constructor', () => {
  let fixture: ComponentFixture<IrpwNpcCatalogComponent>;
  let catalog: jasmine.SpyObj<IrpwNpcCatalogService>;
  beforeEach(async () => {
    catalog = jasmine.createSpyObj('NpcCatalog', [
      'list',
      'createDraft',
      'save',
      'get',
      'deleteNpc',
    ]);
    catalog.list.and.returnValue([]);
    catalog.createDraft.and.callFake(() => ({
      id: '',
      name: '',
      color: '#a1a1aa',
      portraitImageId: null,
      definition: createNpcDefinition(),
      revision: 0,
      archived: false,
    }));
    catalog.save.and.callFake((npc: IrpwCatalogNpc) => ({
      ...npc,
      id: 'saved',
      revision: 1,
    }));
    await TestBed.configureTestingModule({
      imports: [IrpwNpcCatalogComponent],
      providers: [
        provideRouter([]),
        { provide: IrpwNpcCatalogService, useValue: catalog },
        { provide: ImageService, useValue: { getImage: () => null } },
        { provide: Dialog, useValue: {} },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(IrpwNpcCatalogComponent);
    fixture.detectChanges();
  });
  it('requires confirmation before deleting a saved NPC', async () => {
    const editor = fixture.componentInstance;
    editor.create();
    editor.form.controls.name.setValue('Guarda');
    editor.save();
    const ask = spyOn(TestBed.inject(ConfirmService), 'ask').and.resolveTo(false);
    await editor.deleteNpc();
    expect(catalog.deleteNpc).not.toHaveBeenCalled();
    ask.and.resolveTo(true);
    await editor.deleteNpc();
    expect(catalog.deleteNpc).toHaveBeenCalledWith('saved');
    expect(editor.selected()).toBeNull();
  });
  it('creates an incidental narrative NPC and shows rules only when NA is set', () => {
    const component = fixture.componentInstance;
    component.create();
    component.form.controls.name.setValue('Guarda');
    component.save();
    fixture.detectChanges();
    expect(catalog.save).toHaveBeenCalled();
    expect(component.selected()?.definition.threatLevel).toBeNull();
    component.form.controls.threatLevel.setValue(3);
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('.rule-summary').textContent,
    ).toContain('1d10+3');
    expect(component.preview()?.resistance).toBe(0);
    component.form.controls.protection.setValue('Carapaça');
    component.form.controls.resistanceAdjustment.setValue(2);
    expect(component.preview()?.resistance).toBe(5);
  });
  it('previews individual competencies, limits and contexts without stacking them', () => {
    const editor = fixture.componentInstance;
    editor.create();
    editor.updateThreatLevel(3);
    for (const tag of [
      { name: 'Força', attribute: 'BODY', diceModifier: 5, context: 'Ao empurrar' },
      { name: 'Distraído', attribute: 'MIND', diceModifier: -1 },
      { name: 'Alerta', attribute: null, modifier: 2 },
      { name: 'Veloz', attribute: 'TECHNIQUE', modifier: -5 },
    ] as const) {
      editor.addTag();
      editor.form.controls.tags.controls.at(-1)!.patchValue(tag);
    }
    editor.editorSection.set('base');
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const rows = root.querySelectorAll<HTMLElement>('.roll-row');
    expect(rows.length).toBe(5);
    expect(root.textContent).not.toContain('Observações');
    expect(rows[0].textContent).toContain('Ao empurrar');
    expect(rows[0].textContent).toContain('4d10+3');
    expect(rows[1].textContent).toContain('1d10+0');
    expect(rows[1].textContent).not.toContain('Força');
    expect(rows[3].textContent).toContain('1d10-2');
    for (const row of Array.from(rows)) expect(row.textContent).toContain('1d10+5');
    rows[0].querySelector('button')!.click();
    expect(editor.selectedTag()).toBe(0);
    expect(editor.editorSection()).toBe('tags');
  });

  it('shows the relevant resources and keeps the roll visible across sections', () => {
    const component = fixture.componentInstance;
    component.create();
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('.rule-summary')).toBeNull();
    component.form.controls.threatLevel.setValue(3);
    fixture.detectChanges();
    expect(root.querySelectorAll('.life-square').length).toBe(6);
    expect(root.querySelectorAll('.resistance-square').length).toBe(0);
    component.form.controls.protection.setValue('Carapaça');
    fixture.detectChanges();
    expect(root.querySelectorAll('.resistance-square').length).toBe(3);
    root.querySelector('details')!.open = true;
    for (const width of [420, 760, 1100]) {
      root.style.width = width + 'px';
      const editor = root.querySelector('.npc-editor')!;
      expect(editor.scrollWidth).withContext(String(width)).toBeLessThanOrEqual(editor.clientWidth + 1);
    }
    component.editorSection.set('actions');
    fixture.detectChanges();
    expect(root.querySelector('.editor-heading')!.textContent).toContain('1d10+3');
    component.form.controls.threatLevel.setValue(null);
    fixture.detectChanges();
    expect(root.querySelector('.rule-summary')).toBeNull();
  });

  for (const field of ['lifeAdjustment', 'resistanceAdjustment'] as const) {
    it('saves after correcting an invalid ' + field + ' in the input', () => {
      const component = fixture.componentInstance;
      component.create();
      component.form.patchValue({ name: 'Guarda', threatLevel: 3, protection: 'Armadura' });
      fixture.detectChanges();
      const inputs = fixture.nativeElement.querySelectorAll('.rule-summary input[type="range"]');
      const input: HTMLInputElement = inputs[field === 'lifeAdjustment' ? 0 : 1];
      const enter = (value: string) => {
        input.value = value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        fixture.detectChanges();
      };
      component.form.controls[field].setValue(6);
      component.save();
      expect(catalog.save).not.toHaveBeenCalled();
      expect(component.ruleErrors().length).toBeGreaterThan(0);
      enter('2');
      expect(component.ruleErrors()).toEqual([]);
      component.save();
      expect(catalog.save.calls.mostRecent().args[0].definition[field]).toBe(2);
      expect(component.error()).toBe('');
    });
  }

  it('keeps both adjustments within the new threat level when lowering it', () => {
    const component = fixture.componentInstance;
    component.create();
    component.form.patchValue({ threatLevel: 6, protection: 'Armadura', lifeAdjustment: -5, resistanceAdjustment: -5 });
    component.updateThreatLevel(1);
    fixture.detectChanges();
    const sliders = fixture.nativeElement.querySelectorAll('.rule-summary input[type="range"]');
    expect(sliders[0].min).toBe('-2');
    expect(sliders[1].min).toBe('-1');
    expect(component.preview()?.life).toBe(0);
    expect(component.preview()?.resistance).toBe(0);
  });

  it('limits basic actions and refuses rule errors without saving', () => {
    const component = fixture.componentInstance;
    component.create();
    component.form.controls.name.setValue('Guarda');
    for (let index = 0; index < 5; index++) component.addAction();
    expect(component.form.controls.actions.length).toBe(4);
    component.form.controls.threatLevel.setValue(9);
    fixture.detectChanges();
    expect(component.ruleErrors().length).toBeGreaterThan(0);
  });
  it('clears numeric effects when a competence becomes a narrative property', () => {
    const component = fixture.componentInstance;
    component.create();
    component.addTag();
    const tag = component.form.controls.tags.at(0);
    tag.patchValue({ modifier: 2, diceModifier: 1, type: 'property' });
    component.tagTypeChanged(0);
    expect(tag.getRawValue()).toEqual(
      jasmine.objectContaining({ modifier: 0, diceModifier: 0 }),
    );
  });
  it('keeps tag and action edits when switching sections and selections', () => {
    const component = fixture.componentInstance;
    component.create();
    component.addTag();
    component.form.controls.tags.at(0).controls.name.setValue('Astuto');
    component.addTag();
    component.form.controls.tags.at(1).controls.name.setValue('Ágil');
    component.editorSection.set('actions');
    component.addAction();
    component.form.controls.actions.at(0).controls.name.setValue('Ataque');
    component.addAction(true);
    expect(component.selectedAction()).toEqual({ list: 'signatures', index: 0 });
    component.editorSection.set('tags');
    component.selectedTag.set(0);
    fixture.detectChanges();
    expect(component.form.controls.tags.at(0).controls.name.value).toBe('Astuto');
    expect(component.form.controls.actions.at(0).controls.name.value).toBe('Ataque');
    expect(fixture.nativeElement.querySelectorAll('.entry-list')[0].textContent).toContain('Ágil');
    component.editorSection.set('base');
    fixture.detectChanges();
    const summary = fixture.nativeElement.querySelector('.npc-summary');
    for (const label of ['Ágil', 'Competência', 'Ataque', 'Básica', 'Assinatura']) expect(summary.textContent).toContain(label);
    summary.querySelectorAll('button')[1].click();
    expect(component.editorSection()).toBe('tags');
    expect(component.selectedTag()).toBe(1);
    component.remove('tags', 0);
    expect(component.selectedTag()).toBe(0);
    expect(component.form.controls.tags.at(0).controls.name.value).toBe('Ágil');
  });

  it('updates reactive values and marks edits when shared controls change', () => {
    const component = fixture.componentInstance;
    component.create();
    fixture.detectChanges();
    const name = fixture.debugElement.queryAll(By.directive(InputComponent))
      .map(element => element.componentInstance as InputComponent)
      .find(input => input.label() === 'Nome')!;
    name.value.set('Guarda');
    const threat = fixture.debugElement.queryAll(By.directive(ComboBoxComponent))
      .map(element => element.componentInstance as ComboBoxComponent)
      .find(combo => combo.label() === 'Nível de Ameaça')!;
    threat.selectItem({ value: 3, label: 'NA 3' });
    fixture.detectChanges();
    expect(component.form.dirty).toBeTrue();
    expect(component.form.controls.name.value).toBe('Guarda');
    expect(component.preview()?.life).toBe(6);
    component.save();
    expect(catalog.save.calls.mostRecent().args[0].definition.threatLevel).toBe(3);
  });

});
