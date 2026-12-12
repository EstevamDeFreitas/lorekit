import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { createNpcDefinition } from '@lorekit/ironpaw';
import { StorySharingService } from './story-sharing.service';
import { DbProvider } from '../database/db-provider.service';
import { WorkspaceRuntimeService } from './workspace-runtime.service';
import { StoryClientService } from './story-client.service';
import { IrpwNpcCatalogService } from './irpw-npc-catalog.service';
import { CharacterService } from './character.service';
import { IrpwCharacterSheetService } from './irpw-character-sheet.service';
import { ImageService } from './image.service';
import { IrpwConditionCatalogService } from './irpw-condition-catalog.service';
import { DynamicFieldService } from './dynamic-field.service';
import { UiFieldConfigService } from './ui-field-config.service';

describe('Explicit story projections', () => {
  it('prepares an explicitly selected field from a readable sheet without exposing its identifiers', async () => {
    const character = { id: 'private-character-id', name: 'Heroína', Images: [] };
    TestBed.configureTestingModule({ providers: [
      StorySharingService,
      { provide: DbProvider, useValue: { ready: signal(true), readOnly: signal(true) } },
      { provide: WorkspaceRuntimeService, useValue: {} },
      { provide: StoryClientService, useValue: {} },
      { provide: CharacterService, useValue: { getCharacters: () => [character], getCharacter: () => character } },
      { provide: IrpwCharacterSheetService, useValue: { getSheet: () => ({
        id: 'private-sheet-id', notes: 'Informação escolhida',
        lifepoints: '{"currentPoints":2,"maxPoints":5}',
        mana: '{"currentPoints":3,"maxPoints":6}',
        vigor: '{"currentPoints":0,"maxPoints":4}',
        habilities: '[{"name":"Esquiva","description":"Salte para o lado."}]',
      }) } },
      { provide: ImageService, useValue: {} },
      { provide: IrpwConditionCatalogService, useValue: { getDefinitions: () => [] } },
      { provide: DynamicFieldService, useValue: {
        getDynamicFields: () => [
          { id: 'private-extra', name: 'Reputação', fieldType: 'text' },
          { id: 'private-hidden', name: 'Campo oculto', fieldType: 'text' },
          { id: 'private-list', name: 'Contatos', fieldType: 'list', options: JSON.stringify({
            mode: 'table', columns: [{ id: 'private-column', label: 'Nome', type: 'text' }],
          }) },
        ],
        getEntityDynamicFieldsValues: () => [
          { ParentDynamicField: { id: 'private-extra' }, value: 'Aliada da guilda' },
          { ParentDynamicField: { id: 'private-hidden' }, value: 'Informação oculta' },
          { ParentDynamicField: { id: 'private-list' }, value: JSON.stringify({ items: [{ 'private-column': 'Mira' }] }) },
        ],
      } },
      { provide: UiFieldConfigService, useValue: { getResolvedConfig: () => ({
        tabs: [{ items: [{ kind: 'field', token: 'dynamic:private-extra' }, { kind: 'field', token: 'dynamic:private-list' }] }],
      }) } },
    ] });
    const sharing = TestBed.inject(StorySharingService);
    const [source] = await sharing.sheetSources();
    const fields = sharing.sheetFields(source!);
    expect(fields.find(field => field.label === 'Anotações gerais')?.value).toBe('Informação escolhida');
    expect(fields.find(field => field.label === 'Habilidade · Esquiva')?.value).toContain('Salte para o lado.');
    expect(fields.find(field => field.label === 'Vida')?.value).toContain('Atual: 2');
    expect(fields.find(field => field.label === 'Reputação')?.value).toBe('Aliada da guilda');
    expect(fields.find(field => field.label === 'Contatos')?.value).toBe('Nome: Mira');
    expect(fields.some(field => field.label === 'Campo oculto')).toBeFalse();
    expect(JSON.stringify(fields)).not.toContain('private-');
    spyOn(TestBed.inject(IrpwCharacterSheetService), 'getSheet').and.returnValue(null);
    expect(sharing.sheetFields(source!).map(field => field.label)).toEqual(['Reputação', 'Contatos']);
  });
  it('publishes the sheet vitals along with the selected actions', async () => {
    const api = { speaker: jasmine.createSpy().and.resolveTo({ id: 'speaker' }) };
    const client = { api, requireOnline: () => {}, current: () => ({ story: { id: 'story' } }), refreshCurrent: async () => {} };
    TestBed.configureTestingModule({ providers: [
      StorySharingService,
      { provide: DbProvider, useValue: { ready: signal(true), readOnly: signal(false) } },
      { provide: WorkspaceRuntimeService, useValue: {} },
      { provide: StoryClientService, useValue: client },
    ] });
    const vitals = { current: 3, maximum: 6, temporary: 1, conditions: ['Ferido · Leve'],
      mana: { current: 2, maximum: 5 }, vigor: { current: 0, maximum: 4 } };
    await TestBed.inject(StorySharingService).publish({
      source: { id: 'hero', kind: 'character', name: 'Herói' }, color: '#ffffff', portrait: null,
      mechanics: { kind: 'character', actions: [], vitals },
    }, 'Herói', '#ffffff', false, [], null);
    expect(api.speaker.calls.mostRecent().args[1].mechanics.vitals).toEqual(vitals);
    localStorage.removeItem('story-sheet:story:speaker');
  });
  it('omits private character fields and NPC notes without opening another workspace', () => {
    const definition = createNpcDefinition();
    definition.notes = 'PRIVATE NPC NOTES';
    const workspace = jasmine.createSpyObj('workspace', [
      'initializeAuthenticatedWeb',
    ]);
    const character = {
      id: 'character',
      name: 'Hero',
      biography: 'PRIVATE BIOGRAPHY',
      wallet: 'PRIVATE WALLET',
      Images: [],
      Personalizations: [],
    };
    TestBed.configureTestingModule({
      providers: [
        StorySharingService,
        {
          provide: DbProvider,
          useValue: { ready: signal(true), readOnly: signal(false) },
        },
        { provide: WorkspaceRuntimeService, useValue: workspace },
        { provide: StoryClientService, useValue: {} },
        {
          provide: IrpwNpcCatalogService,
          useValue: { get: () => ({ color: '#ffffff', definition }) },
        },
        {
          provide: CharacterService,
          useValue: { getCharacter: () => character },
        },
        {
          provide: IrpwCharacterSheetService,
          useValue: { getSheet: () => null },
        },
        { provide: ImageService, useValue: { getImage: () => null } },
      ],
    });
    const sharing = TestBed.inject(StorySharingService);
    const npc = sharing.preview({ id: 'npc', kind: 'npc', name: 'Guarda' });
    expect(JSON.stringify(npc)).not.toContain('PRIVATE');
    expect(definition.notes).toBe('PRIVATE NPC NOTES');
    const hero = sharing.preview({
      id: 'character',
      kind: 'character',
      name: 'Hero',
    });
    expect(JSON.stringify(hero)).not.toContain('PRIVATE');
    expect(hero.mechanics).toBeNull();
    expect(workspace.initializeAuthenticatedWeb).not.toHaveBeenCalled();
  });
});
