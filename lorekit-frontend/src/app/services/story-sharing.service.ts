import { Injectable, Injector, inject } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import {
  parseConditionImpact,
  parseStoryMechanics,
  type StoryCharacterAction,
  type StoryMechanics,
  type StorySheetField,
  type StorySpeakerInput,
} from '@lorekit/ironpaw';
import { DbProvider } from '../database/db-provider.service';
import { WorkspaceRuntimeService } from './workspace-runtime.service';
import { CharacterService } from './character.service';
import { IrpwNpcCatalogService } from './irpw-npc-catalog.service';
import { IrpwCharacterSheetService } from './irpw-character-sheet.service';
import { IrpwConditionCatalogService } from './irpw-condition-catalog.service';
import { IrpwCurrencyService } from './irpw-currency.service';
import { ImageService } from './image.service';
import { getImageByUsageKey, type Image } from '../models/image.model';
import { getPersonalizationValue } from '../models/personalization.model';
import {
  ATTRIBUTE_GROUP_LABEL,
  ATTRIBUTE_GROUP_SKILLS,
  SKILL_LABEL,
  type AttributeGroupCode,
  type SkillCode,
} from '../models/irpw-attributes-skills.model';
import {
  getVocationSkillMinimums,
  normalizeIrpwSkillLevel,
  parseIrpwPerceptions,
} from '../models/irpw-rules.model';
import { calculateDefensePointsMax, parseIrpwDefensePoints, parseIrpwInventory } from '../models/irpw-item.model';
import {
  CONDITION_SEVERITY_LABEL,
  type ActiveConditionState,
} from '../models/irpw-conditions.model';
import { StoryClientService } from './story-client.service';
import { LorekitDocumentCodec } from '../components/editor/lorekit-document.codec';
import type { IrpwVocationHability } from '../models/irpw-vocation.model';
import { parseWallet } from '../models/irpw-currency.model';
import { DynamicFieldService } from './dynamic-field.service';
import { UiFieldConfigService } from './ui-field-config.service';
import { CalendarService } from './calendar.service';
import { parseCalendarDate } from '../utils/calendar-engine';
import { decodeDynamicImageValue } from '../components/dynamic-image-field/dynamic-image-field.utils';
import { parseChartValue, parseDynamicFieldOptions, parseListValue, parseSliderValue, reconcileRadarValue, type DynamicField } from '../models/dynamicfields.model';

export interface StorySharingSource {
  id: string;
  kind: 'character' | 'npc';
  name: string;
}
export interface StorySharingPreview {
  source: StorySharingSource;
  color: string;
  portrait: Image | null;
  mechanics: StoryMechanics | null;
}
export interface StorySheetFieldSelection extends StorySheetField {
  images?: string[];
}

const sheetFieldLabels = {
  lifepoints: 'Vida', defensepoints: 'Resistência', seriousWoundCount: 'Ferimentos graves',
  stress: 'Estresse', mana: 'Mana', vigor: 'Vigor',
  subspecialization: 'Subespecializações', marks: 'Marcos',
  favoriteActions: 'Ações favoritas',
} as const;

const sheetValueLabels: Record<string, string> = {
  currentPoints: 'Atual', maxPoints: 'Máximo', temporaryCurrentPoints: 'Temporário atual',
  temporaryPoints: 'Temporário máximo', name: 'Nome', description: 'Descrição', severity: 'Gravidade',
  value: 'Valor', count: 'Quantidade', grade: 'Grau', cost: 'Custo',
  habilities: 'Habilidades', weaknesses: 'Fraquezas', type: 'Tipo', code: 'Condição',
  effects: 'Efeitos', notes: 'Anotações', tags: 'Tags', core: 'Núcleo', spellKind: 'Tipo de magia',
  variations: 'Variações', remodelings: 'Remodelações', kind: 'Tipo',
  stressThresholds: 'Limiares', anxious: 'Ansioso', troubled: 'Conturbado',
  disturbed: 'Perturbado', lost: 'Perdido',
};

function visibleSheetValue(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean')
    return String(value);
  if (Array.isArray(value)) return value.map(visibleSheetValue).filter(Boolean).join('\n\n');
  if (!value || typeof value !== 'object') return '';
  return Object.entries(value).flatMap(([key, entry]) => {
    const label = sheetValueLabels[key];
    const content = label ? visibleSheetValue(entry) : '';
    return content ? [`${label}: ${content}`] : [];
  }).join('\n');
}

function rawSheetValue(raw: unknown): unknown {
  if (typeof raw !== 'string') return raw;
  try { return JSON.parse(raw) as unknown; } catch { return raw; }
}
function object(raw: string | null | undefined): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(raw || '{}');
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}
function array(raw: string | null | undefined): unknown[] {
  try {
    const value: unknown = JSON.parse(raw || '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

@Injectable({ providedIn: 'root' })
export class StorySharingService {
  private readonly injector = inject(Injector);
  private readonly provider = inject(DbProvider);
  private readonly workspace = inject(WorkspaceRuntimeService);
  private readonly client = inject(StoryClientService);

  async sources(): Promise<StorySharingSource[]> {
    if (!this.provider.ready())
      await this.workspace.initializeAuthenticatedWeb();
    this.assertWritable();
    const characters = this.characterSources();
    const npcs = this.injector
      .get(IrpwNpcCatalogService)
      .list()
      .map((npc) => ({ id: npc.id, kind: 'npc' as const, name: npc.name }));
    return [...characters, ...npcs].sort((a, b) =>
      a.name.localeCompare(b.name, 'pt-BR'),
    );
  }

  async sheetSources(): Promise<StorySharingSource[]> {
    if (!this.provider.ready()) await this.workspace.initializeAuthenticatedWeb();
    if (!this.provider.ready()) throw new Error('Abra uma biblioteca para escolher a ficha.');
    return this.characterSources().sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }

  private characterSources(): StorySharingSource[] {
    return this.injector.get(CharacterService).getCharacters(null)
      .map(character => ({ id: character.id, kind: 'character', name: character.name }));
  }

  sheetFields(source: StorySharingSource): StorySheetFieldSelection[] {
    if (!this.provider.ready() || source.kind !== 'character') return [];
    const character = this.injector.get(CharacterService).getCharacter(source.id);
    const sheet = this.injector.get(IrpwCharacterSheetService).getSheet(source.id);
    if (!character) return [];
    const extraFields = this.characterExtraFields(character.id, character.name);
    if (!sheet) return extraFields;
    const fields: StorySheetFieldSelection[] = [];
    const add = (label: string, value: string, images?: string[]) =>
      fields.push({ character: character.name, label, value, images });
    for (const key of Object.keys(sheetFieldLabels) as Array<keyof typeof sheetFieldLabels>)
      add(sheetFieldLabels[key], visibleSheetValue(rawSheetValue(sheet[key])));
    add('Nome', character.name);
    if (character.ParentSpecies?.name) add('Espécie', character.ParentSpecies.name);
    if (character.ParentIRPWVocation?.name) add('Vocação', character.ParentIRPWVocation.name);
    const conditionDefinitions = this.injector.get(IrpwConditionCatalogService).getDefinitions();
    const conditions = array(sheet.conditions) as ActiveConditionState[];
    add('Condições', conditions.filter(condition => condition?.code).map(condition => {
      const name = conditionDefinitions.find(definition => definition.code === condition.code)?.label ?? condition.code;
      return `${name} · ${CONDITION_SEVERITY_LABEL[condition.severity] ?? condition.severity}`;
    }).join('\n'));
    const accounts = parseWallet(sheet.wallet)?.accounts ?? [];
    if (accounts.length) {
      const currencies = this.injector.get(IrpwCurrencyService).getCurrencies();
      for (const account of accounts) {
        const currency = currencies.find(entry => entry.id === account.currencyId);
        if (currency) add(`Carteira · ${currency.name}`, currency.units.map(unit =>
          `${unit.name}: ${account.balances[unit.id] ?? 0}`).join('\n'));
      }
    }
    const notes = LorekitDocumentCodec.deserialize(sheet.notes);
    const noteImages = notes.blocks.filter(block => block.type === 'image');
    const notesText = LorekitDocumentCodec.toPlainText(notes).trim();
    if (noteImages.length <= 4)
      add('Anotações gerais', notesText, noteImages.map(block => block.url));
    else {
      add('Anotações gerais · Texto', notesText);
      noteImages.forEach((block, index) => add(`Anotações gerais · Imagem ${index + 1}`,
        block.caption.map(inline => inline.kind === 'text' ? inline.text : inline.label).join(''), [block.url]));
    }
    const perceptions = parseIrpwPerceptions(sheet.perceptions);
    add('Olfato', String(perceptions.smell ?? 0));
    add('Visão', String(perceptions.vision ?? 0));
    add('Audição', String(perceptions.hearing ?? 0));
    const actions = this.buildSpeakerPreview(source).mechanics;
    if (actions?.kind === 'character') {
      for (const [group, label] of Object.entries(ATTRIBUTE_GROUP_LABEL)) {
        const skills = actions.actions.filter(action => action.attribute === group && action.id in SKILL_LABEL);
        if (skills.length) add(label, String(skills[0]!.sourceValue));
        for (const action of skills) add(action.name, String(action.skillLevel));
      }
    }
    for (const item of parseIrpwInventory(sheet.inventory)?.entries ?? []) {
      const { snapshot } = item;
      add(`Item · ${snapshot.name}`, visibleSheetValue({
        count: item.quantity, description: snapshot.description,
        effects: snapshot.effects, notes: item.notes,
      }));
    }
    for (const raw of [...array(sheet.habilities), ...array(character.ParentIRPWVocation?.habilities)]) {
      if (!raw || typeof raw !== 'object') continue;
      const ability = raw as IrpwVocationHability;
      add(`Habilidade · ${ability.name || 'Sem nome'}`, visibleSheetValue({
        description: ability.description, type: ability.type, grade: ability.grade, cost: ability.cost,
        spellKind: ability.spellKind, core: ability.core, tags: ability.tags,
        variations: ability.variations, remodelings: ability.remodelings,
      }));
    }
    return [...fields, ...extraFields];
  }

  private characterExtraFields(id: string, character: string): StorySheetFieldSelection[] {
    const configs = this.injector.get(UiFieldConfigService);
    const dynamicFields = this.injector.get(DynamicFieldService);
    const definitions = new Map(dynamicFields.getDynamicFields('Character').map(field => [field.id, field]));
    const values = new Map(dynamicFields.getEntityDynamicFieldsValues('Character', id)
      .map(entry => [entry.ParentDynamicField?.id, entry.value]));
    const visibleFields = new Set(configs.getResolvedConfig('Character', id).tabs.flatMap(tab =>
      tab.items.flatMap(item => item.kind === 'field' && item.token.startsWith('dynamic:') ? [item.token.slice(8)] : []),
    ));
    return [...visibleFields].flatMap(fieldId => {
      const field = definitions.get(fieldId);
      if (!field) return [];
      const content = this.extraFieldContent(field, values.get(fieldId) ?? '');
      if ((content.images?.length ?? 0) <= 4)
        return [{ character, label: field.name, ...content }];
      return [
        ...(content.value ? [{ character, label: `${field.name} · Texto`, value: content.value }] : []),
        ...content.images!.map((image, index) => ({
          character, label: `${field.name} · Imagem ${index + 1}`, value: '', images: [image],
        })),
      ];
    });
  }

  private extraFieldContent(field: DynamicField, value: string): Pick<StorySheetFieldSelection, 'value' | 'images'> {
    if (field.fieldType === 'editor' || field.isEditorField) {
      const document = LorekitDocumentCodec.deserialize(value);
      return {
        value: LorekitDocumentCodec.toPlainText(document).trim(),
        images: document.blocks.flatMap(block => block.type === 'image' ? [block.url] : []),
      };
    }
    if (field.fieldType === 'image') return { value: '', images: decodeDynamicImageValue(value) };
    if (field.fieldType === 'entity') {
      const label = field.targetEntityTable
        ? this.injector.get(UiFieldConfigService).getEntityItemsForTable(field.targetEntityTable)
          .find(item => item.value === value)?.label
        : undefined;
      return { value: label && label !== value ? label : value ? 'Referência indisponível' : '' };
    }
    if (field.fieldType === 'calendar-date') {
      if (!value) return { value: '' };
      try {
        const date = parseCalendarDate(value);
        if (!date) return { value: 'Data indisponível' };
        const { calendar, engine } = this.injector.get(CalendarService).resolve(date);
        const options = parseDynamicFieldOptions(field.fieldType, field.options);
        const fixed = options?.kind === 'calendar-date' && options.mode === 'fixed' ? options.bindings[calendar.worldId] : undefined;
        const formatId = options?.kind === 'calendar-date' ? options.formatId : undefined;
        return { value: engine.format(date, fixed?.formatId ?? formatId, fixed?.countId) };
      } catch {
        return { value: 'Data indisponível' };
      }
    }
    const options = parseDynamicFieldOptions(field.fieldType, field.options);
    if (options?.kind === 'slider') return { value: [parseSliderValue(value, options), options.unit].filter(item => item !== undefined && item !== '').join(' ') };
    if (options?.kind === 'list') {
      const rows = parseListValue(value, options).items;
      return { value: rows.map(row => typeof row === 'string' ? row : options.columns.map(column => {
        const cell = row[column.id];
        return `${column.label}: ${typeof cell === 'boolean' ? cell ? 'Sim' : 'Não' : cell ?? ''}`;
      }).join(' · ')).join('\n') };
    }
    if (options?.kind === 'chart') {
      const parsed = parseChartValue(value);
      const chart = options.chartType === 'radar' ? reconcileRadarValue(options, parsed) : parsed;
      return { value: chart.labels.map((label, index) => {
        const points = chart.series.map(series => {
          const name = options.series.find(entry => entry.id === series.id)?.label ?? 'Valor';
          return `${name}: ${series.values[index]}`;
        });
        return `${label} · ${points.join(' · ')}`;
      }).join('\n') };
    }
    return { value };
  }

  async sheetFieldImages(references: readonly string[]): Promise<File[]> {
    if (!this.provider.ready()) throw new Error('A biblioteca da ficha está indisponível.');
    const images = this.injector.get(ImageService);
    return Promise.all(references.map(async (reference, index) => {
      const asset = await images.readAsset(reference);
      return new File([asset.bytes], asset.originalName || `Imagem da ficha ${index + 1}`, { type: asset.mimeType });
    }));
  }

  preview(source: StorySharingSource): StorySharingPreview {
    this.assertWritable();
    return this.buildSpeakerPreview(source);
  }

  private buildSpeakerPreview(source: StorySharingSource): StorySharingPreview {
    const images = this.injector.get(ImageService);
    if (source.kind === 'npc') {
      const npc = this.injector.get(IrpwNpcCatalogService).get(source.id);
      if (!npc) throw new Error('PNJ não encontrado no catálogo.');
      return {
        source,
        color: npc.color,
        portrait: images.getImage('IRPWNpc', npc.id, 'portrait'),
        mechanics: {
          kind: 'npc',
          definition: { ...structuredClone(npc.definition), notes: '' },
        },
      };
    }
    const character = this.injector
      .get(CharacterService)
      .getCharacter(source.id);
    if (!character) throw new Error('Personagem não encontrado.');
    const sheet = this.injector
      .get(IrpwCharacterSheetService)
      .getSheet(source.id);
    const color = getPersonalizationValue(character, 'color');
    const result: StorySharingPreview = {
      source,
      color: color && /^#[a-f0-9]{6}$/i.test(color) ? color : '#d4d4d8',
      portrait: getImageByUsageKey(character.Images, 'profile'),
      mechanics: null,
    };
    if (!sheet) return result;
    const attrs = object(sheet.attributes) as Record<
      string,
      { value?: number; skills?: Record<string, number> }
    >;
    const minimums = getVocationSkillMinimums(
      character.ParentIRPWVocation?.attributes,
    );
    const conditions = array(sheet.conditions) as ActiveConditionState[];
    const definitions = this.injector
      .get(IrpwConditionCatalogService)
      .getDefinitions();
    const impacts = (targets: string[]) =>
      conditions.flatMap((condition) => {
        const definition = definitions.find(
          (entry) => entry.code === condition.code,
        );
        const effects =
          definition?.effects?.[condition.severity]?.conditionEffect;
        return (Array.isArray(effects) ? effects : effects ? [effects] : [])
          .map((effect) =>
            parseConditionImpact(
              effect,
              targets,
              `${condition.code}-${condition.severity}`,
              `${definition!.label} ${CONDITION_SEVERITY_LABEL[condition.severity]}`,
            ),
          )
          .filter((effect) => effect !== null);
      });
    const actions: StoryCharacterAction[] = [];
    for (const group of Object.keys(
      ATTRIBUTE_GROUP_SKILLS,
    ) as AttributeGroupCode[]) {
      for (const skill of ATTRIBUTE_GROUP_SKILLS[group])
        actions.push({
          id: skill,
          name: SKILL_LABEL[skill],
          attribute: group,
          description: '',
          skillLevel: Math.max(
            normalizeIrpwSkillLevel(attrs[group]?.skills?.[skill]),
            minimums[skill] ?? 0,
          ),
          sourceLabel: ATTRIBUTE_GROUP_LABEL[group],
          sourceValue: Number(attrs[group]?.value) || 0,
          impacts: impacts([skill, group]),
          perceptionImpacts: impacts([skill, group, 'PERCEPTION']),
        });
    }
    const conjuration = object(sheet.attributes)['_conjuration'] as
      { attribute?: AttributeGroupCode; level?: number } | undefined;
    if (conjuration?.attribute && ATTRIBUTE_GROUP_SKILLS[conjuration.attribute])
      actions.push({
        id: 'CONJURATION',
        name: 'Conjuração',
        attribute: conjuration.attribute,
        description: '',
        skillLevel: normalizeIrpwSkillLevel(conjuration.level),
        sourceLabel: ATTRIBUTE_GROUP_LABEL[conjuration.attribute],
        sourceValue: Number(attrs[conjuration.attribute]?.value) || 0,
        impacts: impacts(['CONJURATION', conjuration.attribute]),
      });
    const perceptions = parseIrpwPerceptions(sheet.perceptions);
    for (const [key, label] of [
      ['smell', 'Olfato'],
      ['vision', 'Visão'],
      ['hearing', 'Audição'],
    ] as const)
      actions.push({
        id: `perception:${key}`,
        name: label,
        attribute: 'PERCEPTION',
        description: '',
        skillLevel: 0,
        sourceLabel: label,
        sourceValue: perceptions[key] ?? 0,
        impacts: impacts(['PERCEPTION']),
      });
    for (const entry of parseIrpwInventory(sheet.inventory)?.entries ?? []) {
      if (entry.location !== 'equipment' || !entry.snapshot.definition.weapon)
        continue;
      const base = actions.find(
        (action) => action.id === entry.snapshot.definition.weapon!.attackSkill,
      );
      if (base)
        actions.push({
          ...base,
          id: `weapon:${entry.instanceId}`,
          name: `Ataque · ${entry.snapshot.name}`,
          description: entry.snapshot.definition.weapon.specialProperty || '',
        });
    }
    const ownAbilities = array(sheet.habilities),
      vocationAbilities = array(character.ParentIRPWVocation?.habilities);
    for (const [index, raw] of [
      ...ownAbilities,
      ...vocationAbilities,
    ].entries()) {
      if (!raw || typeof raw !== 'object') continue;
      const ability = raw as {
        id?: string;
        name?: string;
        description?: string;
        rollSkill?: SkillCode;
      };
      const base = actions.find((action) => action.id === ability.rollSkill);
      if (base)
        actions.push({
          ...base,
          id: `ability:${ability.id || index}`,
          name: ability.name || base.name,
          description: ability.description || '',
        });
    }
    const life = object(sheet.lifepoints);
    const resistance = sheet.defensepoints ? parseIrpwDefensePoints(sheet.defensepoints) : null;
    const point = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
    const resource = (raw: string | null | undefined) => {
      const data = object(raw);
      const maximum = point(data['maxPoints']);
      const current = point(data['currentPoints']);
      return { current: current !== null && maximum !== null ? Math.min(current, maximum) : current, maximum };
    };
    result.mechanics = parseStoryMechanics({ kind: 'character', actions, vitals: {
      current: point(life['currentPoints']), maximum: point(life['maxPoints']),
      temporary: point(life['temporaryCurrentPoints']),
      mana: resource(sheet.mana),
      vigor: resource(sheet.vigor),
      ...(resistance ? { resistance: {
        current: point(resistance.currentPoints), maximum: point(calculateDefensePointsMax(resistance)),
        temporary: point(resistance.temporaryCurrentPoints),
      } } : {}),
      conditions: conditions.map((condition) => {
        const definition = definitions.find((entry) => entry.code === condition.code);
        return `${definition?.label ?? condition.code} · ${CONDITION_SEVERITY_LABEL[condition.severity] ?? condition.severity}`;
      }),
    } });
    return result;
  }

  async publish(
    preview: StorySharingPreview,
    name: string,
    color: string,
    includePortrait: boolean,
    actionIds: string[],
    sceneId: string | null,
    existingSpeakerId?: string,
  ) {
    this.client.requireOnline();
    this.assertWritable();
    const storyId = this.client.current()?.story.id;
    if (!storyId) throw new Error('Abra uma História.');
    let portraitAssetId: string | null = null;
    if (includePortrait && preview.portrait) {
      const images = this.injector.get(ImageService);
      const image = await images.readAsset(
        images.referenceFor(preview.portrait),
      );
      portraitAssetId = crypto.randomUUID();
      await this.client.api.reserve(storyId, {
        id: portraitAssetId,
        name: 'Retrato',
        mimeType: image.mimeType,
        sizeBytes: image.bytes.byteLength,
        sha256: image.sha256,
      });
      await this.client.api.upload(
        storyId,
        portraitAssetId,
        image.bytes,
        image.mimeType,
      );
    }
    const mechanics =
      preview.mechanics?.kind === 'character'
        ? {
            kind: 'character' as const,
            vitals: preview.mechanics.vitals,
            actions: preview.mechanics.actions.filter((action) =>
              actionIds.includes(action.id),
            ),
          }
        : preview.mechanics;
    const input: StorySpeakerInput = {
      version: 1,
      operationId: crypto.randomUUID(),
      sceneId: preview.source.kind === 'npc' ? sceneId : null,
      kind: preview.source.kind,
      name,
      color,
      portraitAssetId,
      mechanics,
    };
    let published;
    try {
      published = await this.client.api.speaker(storyId, input, existingSpeakerId);
    } catch (error) {
      if (mechanics?.kind === 'character' && mechanics.vitals &&
          error instanceof HttpErrorResponse && error.status === 400 &&
          error.error?.message === 'Campo não permitido.') {
        throw new Error('O servidor recusou os dados da ficha. Ele pode estar em uma versão anterior; atualize e reinicie o servidor de Histórias antes de tentar novamente.');
      }
      throw error;
    }
    try {
      localStorage.setItem(`story-source:${storyId}:${published.id}`, JSON.stringify(preview.source));
      if (preview.source.kind === 'character') {
        localStorage.setItem(`story-sheet:${storyId}:${published.id}`, preview.source.id);
      }
    } catch { /* Sharing still succeeds if local storage is unavailable. */ }
    await this.client.refreshCurrent();
    return published;
  }

  private assertWritable(): void {
    if (!this.provider.ready() || this.provider.readOnly())
      throw new Error(
        'Abra seu conteúdo em uma sessão com permissão de edição para disponibilizá-lo à História.',
      );
  }
}
