import { TestBed } from '@angular/core/testing';
import { DbProvider } from '../../../database/db-provider.service';
import { GlobalParameterService } from '../../../services/global-parameter.service';
import { IrpwRepertoireService, pack, unpack } from '../../../services/irpw-repertoire.service';
import { IrpwRepertoireCatalogComponent } from './irpw-repertoire-catalog.component';
import { IrpwRepertoirePickerComponent } from '../irpw-repertoire-picker/irpw-repertoire-picker.component';

describe('Ironpaw repertoire catalog', () => {
  const spell = { name: 'Luz', type: 'magic', description: 'Brilha', grade: 'medium', rollSkill: 'CONJURATION',
    variations: [{ grade: 'major', cost: 5, description: 'Sol' }] };
  const passive = { name: 'Faro', description: 'Rastrear' };
  let service: IrpwRepertoireService;
  let data: Record<string, any[]>;
  beforeEach(() => {
    let library = '';
    data = {
      Species: [{id:'s', name:'Felraye'}],
      IRPWSpecie: [{id:'s', passive: JSON.stringify(passive), weakness:'intact'}],
      IRPWVocation: [{id:'v', name:'Arqueiro', passive: JSON.stringify(passive), habilities: JSON.stringify([spell])}],
    };
    const db = {
      findAll: (table: string) => data[table],
      findById: (table: string) => data[table][0],
      update: (table: string, id: string, patch: object) => Object.assign(data[table][0], patch),
    };
    TestBed.configureTestingModule({providers: [
      { provide: DbProvider, useValue: {getCrudHelper: () => db} },
      { provide: GlobalParameterService, useValue: {
        getParameter: () => library, setParameter: (key:string, value:string) => library = value,
      }},
    ]});
    service = TestBed.inject(IrpwRepertoireService);
  });
  it('combines single legacy passives and vocation lists, adding only missing entries', () => {
    const {entries, destinations} = service.read();
    expect(entries.map(e => e.ability.type)).toEqual(['passive','passive','magic']);
    expect(service.append(destinations[0], entries)).toBe(1);
    expect(service.append(destinations[0], entries)).toBe(0);
    expect(service.append(destinations[1], entries)).toBe(0);
    expect(data['IRPWSpecie'][0].weakness).toBe('intact');
    expect(service.read().entries[1].ability.type).toBe('magic');
  });
  it('round trips individual and grouped exports with new identities and original mechanics', () => {
    const {entries} = service.read();
    for (const rows of [entries, entries.slice(-1)]) {
      const copies = unpack(pack('Magias', rows));
      expect(copies.length).toBe(rows.length);
      expect(copies[0].key).not.toBe(rows[0].ability.id!);
      expect(copies.at(-1)!.ability.variations).toEqual(spell.variations);
      expect(copies.at(-1)!.ability.rollSkill).toBe('CONJURATION');
    }
    expect(() => unpack('{}')).toThrow();
    expect(() => unpack(pack('x', entries).replace('"magic"', '"invalid"'))).toThrow();
  });
  it('edits a source as a library copy using the repertoire editor', async () => {
    const fixture = TestBed.createComponent(IrpwRepertoireCatalogComponent);
    fixture.detectChanges();
    const c = fixture.componentInstance;
    await c.open(c.entries()[2]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('irpw-ability-mechanics')).toBeTruthy();
    c.draft[0].name = 'Sol';
    c.save();
    expect(service.read().entries.map(e => e.ability.name)).toEqual(['Sol','Faro','Faro','Luz']);
  });
  it('keeps weaknesses separate when sharing a mixed package', () => {
    data['IRPWSpecie'][0].weakness = JSON.stringify([passive]);
    const {entries, destinations} = service.read();
    const rows = unpack(pack('Felraye', entries));
    expect(rows.filter(e => e.weakness).length).toBe(1);
    expect(() => service.append(destinations[1], rows)).toThrow();
    data['IRPWSpecie'][0].weakness = null;
    expect(service.append(destinations[0], rows)).toBe(2);
    expect(service.append(destinations[0], rows)).toBe(0);
    expect(JSON.parse(data['IRPWSpecie'][0].weakness)[0].name).toBe('Faro');
    expect(JSON.parse(data['IRPWSpecie'][0].passive).length).toBe(2);
  });

  it('opens a separate dialog restricted to weaknesses', () => {
    data['IRPWSpecie'][0].weakness = JSON.stringify([passive]);
    const fixture = TestBed.createComponent(IrpwRepertoirePickerComponent);
    fixture.componentRef.setInput('weaknesses', true);
    fixture.detectChanges();
    fixture.componentInstance.toggle();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('section')).toBeNull();
    expect(document.querySelector('.cdk-overlay-container section')).toBeTruthy();
    expect(fixture.componentInstance.rows.length).toBe(1);
    expect(fixture.componentInstance.rows[0].weakness).toBeTrue();
    fixture.componentInstance.close();
  });

  it('picks independent copies by origin', () => {
    const fixture = TestBed.createComponent(IrpwRepertoirePickerComponent);
    fixture.detectChanges();
    const picker = fixture.componentInstance;
    picker.toggle();
    picker.query = 'Felraye';
    expect(picker.rows.length).toBe(1);
    const original = picker.rows[0];
    picker.chosen.add(original);
    const listener = jasmine.createSpy();
    picker.picked.subscribe(listener);
    picker.apply();
    expect(listener.calls.first().args[0][0].id).not.toBe(original.ability.id);
  });
});
