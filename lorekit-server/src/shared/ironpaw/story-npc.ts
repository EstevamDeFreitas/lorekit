import { calculateNpc, createNpcDefinition, NpcDefinition, parseNpcDefinition } from './npcs';

export interface SheetEntry {
  id: string;
  name: string;
  kind: 'Item' | 'Equipamento' | 'Moeda' | 'Recurso' | 'Condição';
  quantity: number;
  maximum: number | null;
  description: string;
}
export interface SheetData {
  name: string;
  portraitAssetId: string | null;
  description: string;
  personality: string;
  motivation: string;
  secrets: string;
  current: number | null;
  maximum: number | null;
  resistance: number | null;
  maxResistance: number | null;
  definition: NpcDefinition;
  entries: SheetEntry[];
  visible: string[];
}
export interface StoryNpcSheet {
  id: string;
  storyId: string;
  version: number;
  owner: boolean;
  editable: boolean;
  editors: string[];
  speakers: string[];
  data: SheetData;
}
export function initialSheet(
  name: string,
  portraitAssetId: string | null,
  definition = createNpcDefinition(),
): SheetData {
  const base = calculateNpc(definition);
  return {
    name,
    portraitAssetId,
    definition,
    description: '',
    personality: '',
    motivation: '',
    secrets: '',
    current: base?.life ?? null,
    maximum: null,
    resistance: base?.resistance ?? null,
    maxResistance: null,
    entries: [],
    visible: ['description'],
  };
}

export function publicSheet(data: SheetData): SheetData {
  const shown = new Set(data.visible);
  const result = initialSheet(data.name, data.portraitAssetId);
  const base = calculateNpc(data.definition);
  for (const key of ['description', 'personality', 'motivation', 'secrets'] as const)
    if (shown.has(key)) result[key] = data[key];
  for (const key of ['current', 'resistance'] as const) if (shown.has(key)) result[key] = data[key];
  if (shown.has('maximum')) result.maximum = data.maximum ?? base?.life ?? null;
  if (shown.has('maxResistance')) result.maxResistance = data.maxResistance ?? base?.resistance ?? null;
  const def = data.definition;
  for (const key of ['concept', 'protection', 'resistances', 'weaknesses', 'notes'] as const)
    if (shown.has(key)) result.definition[key] = def[key];
  if (shown.has('threatLevel')) result.definition.threatLevel = def.threatLevel;
  if (shown.has('lifeAdjustment')) result.definition.lifeAdjustment = def.lifeAdjustment;
  if (shown.has('resistanceAdjustment')) result.definition.resistanceAdjustment = def.resistanceAdjustment;
  result.definition.actions = def.actions.filter((x) => shown.has('actions:' + x.id));
  result.definition.signatures = def.signatures.filter((x) => shown.has('signatures:' + x.id));
  result.definition.tags = def.tags.filter((x) => shown.has('tags:' + x.id));
  result.entries = data.entries.filter((x) => shown.has('entries:' + x.id));
  result.visible = [...shown].filter((key) => !key.includes(':'));
  return result;
}

export function validateSheet(data: SheetData): SheetData {
  const text = (v: string, max = 20000) => typeof v === 'string' && v.length <= max;
  const amount = (v: number | null) => v === null || (Number.isSafeInteger(v) && v >= 0);
  if (
    !data ||
    !text(data.name, 120) ||
    !data.name.trim() ||
    ![data.description, data.personality, data.motivation, data.secrets].every((v) => text(v)) ||
    ![data.current, data.maximum, data.resistance, data.maxResistance].every(amount) ||
    !Array.isArray(data.visible) ||
    data.visible.length > 1000 ||
    !data.visible.every((v) => text(v, 160)) ||
    !Array.isArray(data.entries) ||
    data.entries.length > 500 ||
    new Set(data.entries.map((x) => x.id)).size !== data.entries.length ||
    data.entries.some(
      (x) =>
        !text(x.id, 120) ||
        !x.id ||
        !text(x.name, 200) ||
        !x.name.trim() ||
        !text(x.description) ||
        !['Item', 'Equipamento', 'Moeda', 'Recurso', 'Condição'].includes(x.kind) ||
        x.quantity === null ||
        !amount(x.quantity) ||
        !amount(x.maximum) ||
        (x.maximum !== null && x.quantity > x.maximum),
    )
  )
    throw new Error('Confira nomes, quantidades e campos da ficha.');
  return { ...data, definition: parseNpcDefinition(data.definition) };
}
