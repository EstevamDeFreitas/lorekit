import { By } from '@angular/platform-browser';
import { ComboBoxComponent } from '../../../components/combo-box/combo-box.component';
import { ConfirmService } from '../../../components/confirm-dialog/confirm-dialog.component';
import { IrpwConditionCatalogService } from '../../../services/irpw-condition-catalog.service';
import { CONDITIONS } from '../../../models/irpw-conditions.model';
import { fakeAsync, TestBed, ComponentFixture, tick } from '@angular/core/testing';
import { IrpwContentManagerComponent } from './irpw-content-manager.component';
import {
  IrpwItemCatalogService,
  IrpwCatalogItem,
} from '../../../services/irpw-item-catalog.service';
import { IrpwItemPortabilityService } from '../../../services/irpw-item-portability.service';
import { createEmptyItemDefinition } from '../../../models/irpw-item.model';

describe('Ironpaw content manager UI', () => {
  let fixture: ComponentFixture<IrpwContentManagerComponent>;
  let source: IrpwCatalogItem;
  let catalog: jasmine.SpyObj<IrpwItemCatalogService>;
  beforeEach(async () => {
    source = {
      id: 'sword',
      name: 'Espada',
      description: 'Uma espada de ferro.',
      definition: createEmptyItemDefinition('weapon'),
    };
    catalog = jasmine.createSpyObj('catalog', ['getItems', 'createDraft', 'saveItem', 'deleteItem']);
    catalog.getItems.and.returnValue([source]);
    catalog.saveItem.and.returnValue(source);
    catalog.createDraft.and.callFake(() => ({
      id: '',
      name: '',
      description: '',
      definition: createEmptyItemDefinition(),
    }));
    await TestBed.configureTestingModule({
      imports: [IrpwContentManagerComponent],
      providers: [
        { provide: IrpwConditionCatalogService, useValue: {
          getDefinitions: () => Object.values(CONDITIONS),
          saveDefinitions: jasmine.createSpy('saveDefinitions'),
        } },
        { provide: IrpwItemCatalogService, useValue: catalog },
        { provide: IrpwItemPortabilityService, useValue: {} },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(IrpwContentManagerComponent);
    fixture.detectChanges();
  });
  it('respects cancellation and clears pending item saves after deletion', fakeAsync(() => {
    const manager = fixture.componentInstance;
    manager.selectItem(source);
    const ask = spyOn(TestBed.inject(ConfirmService), 'ask').and.resolveTo(false);
    void manager.deleteItem();
    tick();
    expect(catalog.deleteItem).not.toHaveBeenCalled();
    manager.setItemColor('#ffaa00');
    ask.and.resolveTo(true);
    void manager.deleteItem();
    tick(500);
    expect(catalog.deleteItem).toHaveBeenCalledWith(source.id);
    expect(catalog.saveItem).not.toHaveBeenCalled();
    expect(manager.selectedItem).toBeNull();
  }));
  it('only offers deletion for custom conditions and respects cancellation', async () => {
    const catalog = TestBed.inject(IrpwConditionCatalogService);
    const base = CONDITIONS['UNCONSCIOUS'];
    const custom = { ...base, code: 'CUSTOM', label: 'Ofuscado' };
    spyOn(catalog, 'getDefinitions').and.returnValue([base, custom]);
    const root: HTMLElement = fixture.nativeElement;
    root.querySelector<HTMLButtonElement>('.content-tabs [aria-label="Condições"]')!.click();
    fixture.detectChanges();
    expect(root.textContent).toContain('Inconsciente');
    expect(root.querySelector('.catalog-delete')).toBeNull();
    root.querySelectorAll<HTMLButtonElement>('.manager-grid .catalog-row')[1].click();
    fixture.detectChanges();
    const remove = root.querySelector<HTMLButtonElement>('.catalog-delete button')!;
    const confirm = spyOn(TestBed.inject(ConfirmService), 'ask').and.resolveTo(false);
    remove.click();
    await fixture.whenStable();
    expect(catalog.saveDefinitions).not.toHaveBeenCalled();
    confirm.and.resolveTo(true);
    remove.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(catalog.saveDefinitions).toHaveBeenCalledWith([base]);
    expect(root.querySelector('.catalog-delete')).toBeNull();
  });

  it('edits conditions in the manager and keeps the draft when switching tabs', () => {
    const root: HTMLElement = fixture.nativeElement;
    const click = (selector: string) => {
      root.querySelector<HTMLButtonElement>(selector)!.click();
      fixture.detectChanges();
    };
    const tab = '.content-tabs [aria-label="Condições"]';
    click(tab);
    click('.manager-grid .toolbar app-button button');
    const name = root.querySelector<HTMLInputElement>('irpw-conditions .condition-catalog__identity input')!;
    name.value = 'Ofuscado';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    click('.content-tabs [aria-label="Itens"]');
    click(tab);
    click('.manager-grid .editor-header app-button:last-child button');
    expect(TestBed.inject(IrpwConditionCatalogService).saveDefinitions)
      .toHaveBeenCalledWith(jasmine.arrayContaining([jasmine.objectContaining({ label: 'Ofuscado' })]));
    expect(root.querySelector('irpw-conditions .condition-catalog__header')).toBeNull();
  });

  it('edits body coverage and the physical resistance for heavy protection', fakeAsync(() => {
    const manager = fixture.componentInstance;
    manager.selectItem(source);
    manager.changeCategory('protection');
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    root.querySelectorAll<HTMLButtonElement>('.editor-tabs button')[1].click();
    fixture.detectChanges();
    tick();
    fixture.detectChanges();
    const fields = root.querySelector('irpw-protection-fields')!;
    const combos = () => fixture.debugElement.query(By.css('irpw-protection-fields')).queryAll(By.directive(ComboBoxComponent)).map(node => node.componentInstance as ComboBoxComponent);
    combos()[0].selectItem({value: 'heavy'});
    fixture.detectChanges();
    fields.querySelectorAll<HTMLInputElement>('input[type=checkbox]')[1].click();
    fixture.detectChanges();
    combos()[1].selectItem({value: 'cutting'});
    fixture.detectChanges();
    combos()[2].selectItem({value: 'blunt'});
    fixture.detectChanges();
    expect(fields.textContent).toContain('Desequilibrado Leve');
    expect(fields.textContent).toContain('+3 CR');
    const definition = manager.selectedItem!.definition;
    expect(definition.equipmentSlots).toEqual(['armor']);
    expect(definition.protection).toEqual(jasmine.objectContaining({ tier: 'heavy', coverage: ['torso'], damageTypes: ['cutting', 'blunt'], resistance: 'medium' }));
    tick(350);
    expect(catalog.saveItem).toHaveBeenCalled();
  }));
  it('opens an item with shared fields and a live preview', () => {
    fixture.nativeElement.querySelector('.catalog-row').click();
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('app-input[label="Nome"]'),
    ).toBeTruthy();
    expect(
      fixture.nativeElement.querySelector('app-icon-selector'),
    ).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.preview-panel')).toBeNull();
    fixture.nativeElement.querySelector('.preview-toggle button').click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.preview-panel').textContent).toContain('Espada');
    expect(
      fixture.nativeElement
        .querySelector('.manager-grid')
        .classList.contains('show-editor'),
    ).toBeTrue();
  });
  it('keeps the rules section separate and editable without losing the draft', () => {
    fixture.nativeElement.querySelector('.catalog-row').click();
    fixture.detectChanges();
    const tabs = fixture.nativeElement.querySelectorAll('.editor-tabs button');
    tabs[1].click();
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('.rules-fields').hidden,
    ).toBeFalse();
    expect(fixture.componentInstance.selectedItem?.name).toBe('Espada');
  });
  it('does not mutate the catalog definition while editing the selected copy', () => {
    fixture.componentInstance.selectItem(source);
    fixture.componentInstance.toggleWeaponProperty('heavy', true);
    expect(source.definition.weapon?.properties).toEqual([]);
  });
  it('reloads the catalog when archived items are requested', () => {
    const checkbox: HTMLInputElement = fixture.nativeElement.querySelector(
      '.archived-toggle input',
    );
    checkbox.click();
    fixture.detectChanges();
    expect(catalog.getItems).toHaveBeenCalledWith(true);
  });
  it('saves item color changes automatically', fakeAsync(() => {
    fixture.componentInstance.selectItem(source);
    fixture.componentInstance.setItemColor('#ef4444');
    fixture.componentInstance.setBackgroundColor('#1e1b4b');
    tick(350);
    expect(catalog.saveItem).toHaveBeenCalled();
  }));
  it('initializes category-specific fields when choosing consumables and protection', () => {
    fixture.componentInstance.newItem();
    fixture.componentInstance.changeCategory('consumable');
    expect(
      fixture.componentInstance.selectedItem?.definition.consumable?.subtype,
    ).toBe('utility');
    fixture.componentInstance.changeCategory('protection');
    expect(
      fixture.componentInstance.selectedItem?.definition.protection?.tier,
    ).toBe('light');
  });
});
