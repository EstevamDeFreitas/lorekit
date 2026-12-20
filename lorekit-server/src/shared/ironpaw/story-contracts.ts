import type { ConditionImpact, RollPreview, RollResult } from './rolls';
import type { NpcDefinition } from './npcs';
import { parseNpcDefinition } from './npcs';

export const STORY_CONTRACT_VERSION = 1;
export const STORY_LIMITS = {
  title: 200,
  name: 120,
  text: 20_000,
  attachments: 4,
  imageBytes: 10 * 1024 * 1024,
  page: 100,
  actions: 100,
} as const;
export type StoryRole = 'owner' | 'participant';
export type StorySpeakerKind = 'character' | 'npc' | 'incidental';
export type StoryRollKind = 'test' | 'attack' | 'defense' | 'free';
export type StorySequence = string;
export interface Story {
  color?: string | null;
  sidebarAssetId?: string | null;
  version: 1;
  id: string;
  title: string;
  ownerUserId: string;
  createdAt: string;
  updatedAt: string;
  sequence: StorySequence;
}
export interface StoryMember {
  storyId: string;
  userId: string;
  name: string;
  role: StoryRole;
  readCursor: StorySequence;
  seen: Array<[StorySequence, StorySequence]>;
  preferences: { sound: boolean; external: boolean };
}
export interface StorySummary extends Story {
  role: StoryRole;
  readCursor: StorySequence;
  seen: Array<[StorySequence, StorySequence]>;
  unread: number;
  preferences: { sound: boolean; external: boolean };
}
export interface StoryDetail {
  story: Story;
  member: {
    storyId: string;
    userId: string;
    role: StoryRole;
    readCursor: StorySequence;
    seen: Array<[StorySequence, StorySequence]>;
    sound: boolean;
    external: boolean;
  };
  scenes: StoryScene[];
  speakers: StorySpeaker[];
  npcStates?: StoryNpcState[];
}
export interface StoryNpcState {
  sceneId: string;
  speakerId: string;
  revision: number;
  current: number | null;
  resistancePoints?: number | null;
  conditions: string[];
  resistances: string;
}
export interface StoryNpcStateInput {
  version: 1;
  operationId: string;
  revision: number;
  current?: number | null;
  resistancePoints?: number | null;
  conditions?: string[];
  resistances?: string;
}
export interface StoryScene {
  color?: string | null;
  id: string;
  storyId: string;
  title: string;
  position: StorySequence;
  createdAt: string;
}
export interface StoryCharacterAction {
  perceptionImpacts?: ConditionImpact[];
  id: string;
  name: string;
  attribute: string;
  description: string;
  skillLevel: number;
  sourceLabel: string;
  sourceValue: number;
  impacts: ConditionImpact[];
}
export interface StoryVitals {
  mana?: { current: number | null; maximum: number | null };
  vigor?: { current: number | null; maximum: number | null };
  current: number | null;
  maximum: number | null;
  temporary: number | null;
  conditions: string[];
  resistance?: { current: number | null; maximum: number | null; temporary: number | null };
}
export type StoryMechanics =
  | { kind: 'character'; actions: StoryCharacterAction[]; vitals?: StoryVitals }
  | { kind: 'npc'; definition: NpcDefinition };
export interface StorySpeakerRevision {
  id: string;
  storyId: string;
  speakerId: string;
  number: number;
  name: string;
  color: string;
  portraitAssetId: string | null;
  mechanics: StoryMechanics | null;
  createdAt: string;
}
export interface StorySpeaker {
  id: string;
  storyId: string;
  sceneId: string | null;
  kind: StorySpeakerKind;
  publisherUserId: string;
  revision: StorySpeakerRevision;
}
export interface StoryAsset {
  useAsBackground?: boolean;
  id: string;
  storyId: string;
  name: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  sizeBytes: number;
  sha256: string;
  state: 'pending' | 'ready';
  createdAt: string;
}
export interface StoryRollRecord {
  formulaMode?: 'auto' | 'manual';
  version: 1;
  rulesVersion: number;
  kind: StoryRollKind;
  actionId: string;
  actionName: string;
  formula: string;
  preview: RollPreview;
  results: RollResult[];
  target: number | null;
  targetSpeakerId: string | null;
  relatedRollMessageId: string | null;
}
export interface StoryMessage {
  sheetField?: StorySheetField | null;
  version: 1;
  id: string;
  storyId: string;
  sceneId: string;
  sequence: StorySequence;
  operationId: string;
  authorUserId: string;
  authorName: string;
  speaker: StorySpeakerRevision;
  text: string;
  assets: StoryAsset[];
  roll: StoryRollRecord | null;
  createdAt: string;
  editedAt: string | null;
}
export type StoryEventType =
  | 'story.updated'
  | 'scene.created'
  | 'scene.updated'
  | 'speaker.updated'
  | 'message.created'
  | 'message.updated'
  | 'member.removed';
export interface StoryEvent {
  version: 1;
  id: string;
  storyId: string;
  sequence: StorySequence;
  type: StoryEventType;
  entityId: string;
  createdAt: string;
}
export interface StoryPage<T> {
  version: 1;
  items: T[];
  cursor: StorySequence;
  highWater: StorySequence;
  complete: boolean;
}
export interface StoryHistoryWindow {
  version: 1;
  items: StoryMessage[];
  from: StorySequence;
  through: StorySequence;
  hasOlder: boolean;
}
export interface StoryOperation<T = StoryMessage> {
  operationId: string;
  storyId: string;
  result: T;
}
export interface CreateStoryInput {
  version: 1;
  operationId: string;
  title: string;
}
export interface StorySceneInput {
  version: 1;
  operationId: string;
  title: string;
}
export interface StoryMessageInput {
  sheetField?: StorySheetField;
  backgroundAssetIds?: string[];
  version: 1;
  operationId: string;
  sceneId: string;
  speakerId: string;
  revisionId: string;
  text: string;
  assetIds: string[];
}
export interface StorySheetField {
  character: string;
  label: string;
  value: string;
}
export interface StoryMessageEditInput {
  version: 1;
  operationId: string;
  text: string;
}
export interface StoryCharacterRollInput {
  customFormula?: string;
  bonusSource?: 'attribute' | 'perception';
  perceptionId?: string | null;
  version: 1;
  operationId: string;
  sceneId: string;
  speakerId: string;
  revisionId: string;
  kind: Exclude<StoryRollKind, 'free'>;
  actionId: string;
  manualModifier: number;
  competenceId: string | null;
  target: number | null;
  conditionImpacts: ConditionImpact[];
  targetSpeakerId: string | null;
  relatedRollMessageId: string | null;
}
export interface StoryFreeRollInput {
  version: 1;
  operationId: string;
  sceneId: string;
  kind: 'free';
  name: string;
  formula: string;
}
export type StoryRollInput = StoryCharacterRollInput | StoryFreeRollInput;
export interface StorySpeakerInput {
  version: 1;
  operationId: string;
  sceneId: string | null;
  kind: StorySpeakerKind;
  name: string;
  color: string;
  portraitAssetId: string | null;
  mechanics: StoryMechanics | null;
}
export interface StoryInvite {
  id: string;
  storyId: string;
  expiresAt: string;
  consumedAt: string | null;
  cancelledAt: string | null;
}

export class StoryContractError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StoryContractError';
  }
}
export function contractRecord(
  value: unknown,
  keys: readonly string[],
): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new StoryContractError('Objeto inválido.');
  const source = value as Record<string, unknown>;
  if (Object.keys(source).some((key) => !keys.includes(key)))
    throw new StoryContractError('Campo não permitido.');
  return source;
}
export function contractString(
  value: unknown,
  label: string,
  maximum: number,
  empty = false,
): string {
  if (
    typeof value !== 'string' ||
    value.length > maximum ||
    (!empty && !value.trim())
  )
    throw new StoryContractError(`${label} inválido.`);
  return value;
}
export function contractId(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    )
  )
    throw new StoryContractError('Identificador inválido.');
  return value;
}
export function contractInteger(
  value: unknown,
  label: string,
  minimum: number,
  maximum: number,
): number {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < minimum ||
    value > maximum
  )
    throw new StoryContractError(`${label} inválido.`);
  return value;
}
export function contractSequence(value: unknown): StorySequence {
  if (
    typeof value !== 'string' ||
    !/^(0|[1-9]\d{0,18})$/.test(value) ||
    BigInt(value) > 9223372036854775807n
  )
    throw new StoryContractError('Cursor inválido.');
  return value;
}
export function contractVersion(value: unknown): 1 {
  if (value !== STORY_CONTRACT_VERSION)
    throw new StoryContractError('Versão de História não suportada.');
  return 1;
}
export function assertStoryScope(
  storyId: string,
  resources: readonly { storyId: string }[],
): void {
  if (resources.some((resource) => resource.storyId !== storyId))
    throw new StoryContractError('Recurso não pertence à História.');
}
export function parseStoryMessageInput(value: unknown): StoryMessageInput {
  const input = contractRecord(value, [
    'version',
    'operationId',
    'sceneId',
    'speakerId',
    'revisionId',
    'text',
    'assetIds',
    'backgroundAssetIds',
    'sheetField',
  ]);
  const text = contractString(input['text'], 'Texto', STORY_LIMITS.text, true);
  if (
    !Array.isArray(input['assetIds']) ||
    input['assetIds'].length > STORY_LIMITS.attachments
  )
    throw new StoryContractError('Anexos inválidos.');
  const assetIds = input['assetIds'].map(contractId);
  const background = input['backgroundAssetIds'];
  let sheetField: StorySheetField | undefined;
  if (input['sheetField'] !== undefined) {
    const field = contractRecord(input['sheetField'], ['character', 'label', 'value']);
    sheetField = {
      character: contractString(field['character'], 'Personagem', STORY_LIMITS.name),
      label: contractString(field['label'], 'Campo', 200),
      value: contractString(field['value'], 'Conteúdo', STORY_LIMITS.text, true),
    };
  }
  if (background !== undefined && (!Array.isArray(background) ||
    background.length > assetIds.length || new Set(background).size !== background.length ||
    background.some(asset => !assetIds.includes(asset))))
    throw new StoryContractError('Fundos devem ser imagens anexadas à mensagem.');
  if (
    new Set(assetIds).size !== assetIds.length ||
    (!text.trim() && !assetIds.length && !sheetField)
  )
    throw new StoryContractError('Mensagem vazia ou anexos duplicados.');
  return {
    version: contractVersion(input['version']),
    operationId: contractId(input['operationId']),
    sceneId: contractId(input['sceneId']),
    speakerId: contractId(input['speakerId']),
    revisionId: contractId(input['revisionId']),
    text,
    assetIds,
    ...(Array.isArray(background) ? { backgroundAssetIds: background as string[] } : {}),
    ...(sheetField ? { sheetField } : {}),
  };
}
export function parseStoryMessageEditInput(
  value: unknown,
): StoryMessageEditInput {
  const input = contractRecord(value, ['version', 'operationId', 'text']);
  return {
    version: contractVersion(input['version']),
    operationId: contractId(input['operationId']),
    text: contractString(input['text'], 'Texto', STORY_LIMITS.text, true),
  };
}
export function parseStoryRollInput(value: unknown): StoryRollInput {
  const input = contractRecord(value, [
    'version',
    'operationId',
    'sceneId',
    'speakerId',
    'revisionId',
    'kind',
    'actionId',
    'manualModifier',
    'competenceId',
    'target',
    'targetSpeakerId',
    'relatedRollMessageId',
    'conditionImpacts',
    'name',
    'formula',
    'customFormula',
    'bonusSource',
    'perceptionId',
  ]);
  const kind = input['kind'];
  if (kind === 'free') {
    contractRecord(value, ['version', 'operationId', 'sceneId', 'kind', 'name', 'formula']);
    return {
      version: contractVersion(input['version']), operationId: contractId(input['operationId']),
      sceneId: contractId(input['sceneId']), kind,
      name: contractString(input['name'], 'Nome', 120).trim(),
      formula: contractString(input['formula'], 'Fórmula', 80).trim(),
    };
  }
  if (kind !== 'test' && kind !== 'attack' && kind !== 'defense')
    throw new StoryContractError('Tipo de rolagem inválido.');
  const nullableId = (entry: unknown): string | null =>
    entry === null ? null : contractId(entry);
  const bonusSource = input['bonusSource'];
  if (bonusSource !== undefined && bonusSource !== 'attribute' && bonusSource !== 'perception')
    throw new StoryContractError('Bônus base inválido.');
  return {
    version: contractVersion(input['version']),
    operationId: contractId(input['operationId']),
    sceneId: contractId(input['sceneId']),
    speakerId: contractId(input['speakerId']),
    revisionId: contractId(input['revisionId']),
    kind,
    ...(input['customFormula'] !== undefined ? { customFormula: contractString(input['customFormula'], 'Fórmula', 80).trim() } : {}),
    ...(bonusSource !== undefined ? { bonusSource } : {}),
    ...(input['perceptionId'] !== undefined ? { perceptionId: input['perceptionId'] === null ? null :
      contractString(input['perceptionId'], 'Percepção', 120) } : {}),
    actionId: contractString(input['actionId'], 'Ação', 120),
    manualModifier: contractInteger(input['manualModifier'], 'Ajuste', -50, 50),
    competenceId:
      input['competenceId'] === null
        ? null
        : contractString(input['competenceId'], 'Competência', 120),
    target:
      input['target'] === null
        ? null
        : contractInteger(input['target'], 'Dificuldade', -1000, 1000),
    conditionImpacts: parseConditionImpacts(input['conditionImpacts'] ?? []),
    targetSpeakerId: nullableId(input['targetSpeakerId']),
    relatedRollMessageId: nullableId(input['relatedRollMessageId']),
  };
}
export function parseCreateStoryInput(value: unknown): CreateStoryInput {
  const input = contractRecord(value, ['version', 'operationId', 'title']);
  return {
    version: contractVersion(input['version']),
    operationId: contractId(input['operationId']),
    title: contractString(input['title'], 'Título', STORY_LIMITS.title).trim(),
  };
}

export const parseStorySceneInput = parseCreateStoryInput;

export function parseConditionImpacts(value: unknown): ConditionImpact[] {
  if (!Array.isArray(value) || value.length > 100)
    throw new StoryContractError('Condições inválidas.');
  return value.map((entry: unknown): ConditionImpact => {
    const impact = contractRecord(entry, [
      'key',
      'label',
      'type',
      'value',
      'displayValue',
    ]);
    const type = impact['type'];
    if (type !== 'modifier' && type !== 'minus-dice' && type !== 'disadvantage')
      throw new StoryContractError('Tipo de efeito inválido.');
    return {
      key: contractString(impact['key'], 'Identidade do efeito', 200),
      label: contractString(impact['label'], 'Efeito', 200),
      type,
      value: contractInteger(
        impact['value'],
        'Valor do efeito',
        type === 'modifier' ? -50 : 0,
        50,
      ),
      displayValue: contractString(
        impact['displayValue'],
        'Descrição do efeito',
        200,
        true,
      ),
    };
  });
}

export function parseStoryMechanics(value: unknown): StoryMechanics | null {
  if (value === null) return null;
  const mechanics = contractRecord(value, ['kind', 'actions', 'definition', 'vitals']);
  if (mechanics['kind'] === 'npc') {
    if ('actions' in mechanics)
      throw new StoryContractError('Ações de personagem não pertencem a PNJ.');
    return {
      kind: 'npc',
      definition: parseNpcDefinition(mechanics['definition']),
    };
  }
  if (mechanics['kind'] !== 'character' || 'definition' in mechanics)
    throw new StoryContractError('Ficha compartilhada inválida.');
  if (
    !Array.isArray(mechanics['actions']) ||
    mechanics['actions'].length > STORY_LIMITS.actions
  )
    throw new StoryContractError('Lista de ações inválida.');
  const ids = new Set<string>();
  const actions = mechanics['actions'].map(
    (entry: unknown): StoryCharacterAction => {
      const action = contractRecord(entry, [
        'id',
        'name',
        'attribute',
        'description',
        'skillLevel',
        'sourceLabel',
        'sourceValue',
        'impacts',
        'perceptionImpacts',
      ]);
      const id = contractString(action['id'], 'Identidade da ação', 120);
      if (ids.has(id)) throw new StoryContractError('Ações duplicadas.');
      ids.add(id);
      const impacts = parseConditionImpacts(action['impacts']);
      return {
        id,
        name: contractString(action['name'], 'Ação', 120),
        attribute: contractString(action['attribute'], 'Atributo', 120),
        description: contractString(
          action['description'],
          'Descrição',
          20_000,
          true,
        ),
        skillLevel: contractInteger(action['skillLevel'], 'Treino', 0, 50),
        sourceLabel: contractString(action['sourceLabel'], 'Fonte', 200),
        sourceValue: contractInteger(
          action['sourceValue'],
          'Valor da fonte',
          -50,
          50,
        ),
        impacts,
        ...(action['perceptionImpacts'] !== undefined ? { perceptionImpacts: parseConditionImpacts(action['perceptionImpacts']) } : {}),
      };
    },
  );
  let vitals: StoryVitals | undefined;
  if (mechanics['vitals'] !== undefined) {
    const raw = contractRecord(mechanics['vitals'], ['current', 'maximum', 'temporary', 'conditions', 'resistance', 'mana', 'vigor']);
    const point = (value: unknown): number | null => {
      if (value === null) return null;
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 10000)
        throw new StoryContractError('Valor de vida inválido.');
      return value;
    };
    if (!Array.isArray(raw['conditions']) || raw['conditions'].length > 100)
      throw new StoryContractError('Lista de condições inválida.');
    vitals = {
      current: point(raw['current']), maximum: point(raw['maximum']), temporary: point(raw['temporary']),
      conditions: raw['conditions'].map((condition: unknown) => contractString(condition, 'Condição', 200)),
    };
    if (raw['resistance'] !== undefined) {
      const resistance = contractRecord(raw['resistance'], ['current', 'maximum', 'temporary']);
      vitals.resistance = {
        current: point(resistance['current']), maximum: point(resistance['maximum']),
        temporary: point(resistance['temporary']),
      };
    }
    for (const key of ['mana', 'vigor'] as const) {
      if (raw[key] === undefined) continue;
      const resource = contractRecord(raw[key], ['current', 'maximum']);
      vitals[key] = { current: point(resource['current']), maximum: point(resource['maximum']) };
    }
  }
  return { kind: 'character', actions, ...(vitals ? { vitals } : {}) };
}

export function parseStorySpeakerInput(value: unknown): StorySpeakerInput {
  const input = contractRecord(value, [
    'version',
    'operationId',
    'sceneId',
    'kind',
    'name',
    'color',
    'portraitAssetId',
    'mechanics',
  ]);
  const kind = input['kind'];
  if (kind !== 'character' && kind !== 'npc' && kind !== 'incidental')
    throw new StoryContractError('Tipo de locutor inválido.');
  const color = contractString(input['color'], 'Cor', 7);
  if (!/^#[0-9a-f]{6}$/i.test(color))
    throw new StoryContractError('Use cor hexadecimal de seis dígitos.');
  const sceneId =
    input['sceneId'] === null ? null : contractId(input['sceneId']);
  const mechanics = parseStoryMechanics(input['mechanics']);
  if (kind === 'incidental' && (!sceneId || mechanics))
    throw new StoryContractError(
      'Locutor incidental exige cena e não possui ficha.',
    );
  if (mechanics && mechanics.kind !== kind)
    throw new StoryContractError('Ficha incompatível com o locutor.');
  return {
    version: contractVersion(input['version']),
    operationId: contractId(input['operationId']),
    sceneId,
    kind,
    name: contractString(input['name'], 'Nome', STORY_LIMITS.name).trim(),
    color,
    portraitAssetId:
      input['portraitAssetId'] === null
        ? null
        : contractId(input['portraitAssetId']),
    mechanics,
  };
}

export function parseStoryNpcStateInput(value: unknown): StoryNpcStateInput {
  const input = contractRecord(value, [
    'version', 'operationId', 'revision', 'current', 'resistancePoints', 'conditions', 'resistances',
  ]);
  const result: StoryNpcStateInput = {
    version: contractVersion(input['version']),
    operationId: contractId(input['operationId']),
    revision: contractInteger(input['revision'], 'Revisão', 0, Number.MAX_SAFE_INTEGER),
  };
  if ('current' in input) {
    result.current = input['current'] === null
      ? null
      : contractInteger(input['current'], 'Vida', 0, 10_000);
  }
  if ('resistancePoints' in input) {
    result.resistancePoints = input['resistancePoints'] === null
      ? null
      : contractInteger(input['resistancePoints'], 'Pontos de resistência', 0, 10_000);
  }
  if ('conditions' in input) {
    const conditions = input['conditions'];
    if (!Array.isArray(conditions) || conditions.length > 100)
      throw new StoryContractError('Condições inválidas.');
    result.conditions = conditions.map(condition => contractString(condition, 'Condição', 120).trim());
  }
  if ('resistances' in input)
    result.resistances = contractString(input['resistances'], 'Resistências', 2_000, true).trim();
  if (!('current' in result || 'resistancePoints' in result || 'conditions' in result || 'resistances' in result))
    throw new StoryContractError('Informe ao menos uma alteração.');
  return result;
}
