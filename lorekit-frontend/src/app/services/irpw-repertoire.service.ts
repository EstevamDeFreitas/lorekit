import { Injectable, inject } from '@angular/core';
import { DbProvider } from '../database/db-provider.service';
import { GlobalParameterService } from './global-parameter.service';
import { IrpwVocationHability as Ability, IrpwVocation } from '../models/irpw-vocation.model';
import { IrpwSpecie } from '../models/irpw-specie.model';
import { Specie } from '../models/specie.model';
import { SKILL_LABEL } from '../models/irpw-attributes-skills.model';
import { normalizeAbilityMechanics } from '../models/irpw-ability.model';

const KEY = 'ironpaw.repertoire.v1';
const FORMAT = 'ironpaw-repertoire';
export const TYPES = { technical: 'Poder', magic: 'Magia', passive: 'Passiva' } as const;
export interface Entry {
  key: string;
  origin: string;
  ability: Ability;
  local: boolean;
  weakness?: boolean;
}
export function weaknessCopy(a: Ability): Ability {
  return { id: crypto.randomUUID(), name: a.name?.trim() || '', description: a.description };
}

export function entryKey(e: Entry) {
  return e.weakness ? JSON.stringify(['weakness', e.ability.name, e.ability.description]) : fingerprint(e.ability);
}

export interface Destination {
  key: string;
  label: string;
  id: string;
  species: boolean;
}

export function cleanAbility(a: Ability, fallback: Ability['type'] = 'technical'): Ability {
  const type = a.type && Object.hasOwn(TYPES, a.type) ? a.type : fallback;
  return {
    id: typeof a.id === 'string' && a.id || crypto.randomUUID(),
    name: typeof a.name === 'string' ? a.name.trim() : '',
    description: typeof a.description === 'string' ? a.description : '',
    type, rollSkill: a.rollSkill && Object.hasOwn(SKILL_LABEL, a.rollSkill) ? a.rollSkill : null,
    ...normalizeAbilityMechanics({ ...a, type }),
  };
}

export function copyAbility(a: Ability): Ability {
  return { ...cleanAbility(a), id: crypto.randomUUID() };
}

function parse(raw?: string | null): Ability[] {
  if (!raw) return [];
  const data = JSON.parse(raw);
  const list = Array.isArray(data) ? data : [data];
  if (list.some(a => !a || typeof a !== 'object' || Array.isArray(a))) throw Error('Repertório inválido.');
  return list;
}

export function pack(name: string, entries: Entry[]) {
  return JSON.stringify({ format: FORMAT, version: 1, name,
    entries: entries.map(({ origin, ability, weakness }) => weakness
      ? { origin, weakness: true, ability: { id: ability.id, name: ability.name || '', description: ability.description } }
      : { origin, ability: cleanAbility(ability) }) }, null, 2);
}

export function unpack(text: string): Entry[] {
  const data = JSON.parse(text);
  if (data?.format !== FORMAT || data.version !== 1 || typeof data.name !== 'string' ||
      !Array.isArray(data.entries) || !data.entries.length || data.entries.length > 5000) throw Error('Pacote inválido ou incompatível.');
  return data.entries.map((entry: Partial<Entry>) => {
    const a = entry?.ability;
    if (!a || (entry.weakness !== undefined && typeof entry.weakness !== 'boolean') ||
        (!entry.weakness && (!a.type || !Object.hasOwn(TYPES, a.type))) || typeof a.description !== 'string' ||
        typeof a.name !== 'string' || !(a.name.trim() || a.description.trim()) || typeof entry.origin !== 'string' ||
        (a.variations != null && !Array.isArray(a.variations)) || (a.remodelings != null && !Array.isArray(a.remodelings))) {
      throw Error('Há uma entrada inválida no pacote.');
    }
    const ability = entry.weakness ? weaknessCopy(a) : copyAbility(a);
    return { key: ability.id!, ability, weakness: !!entry.weakness, origin: entry.origin || data.name, local: true };
  });
}

export function fingerprint(a: Ability): string {
  return JSON.stringify(cleanAbility(a), (key, value) => key === 'id' ? undefined : value);
}

@Injectable({ providedIn: 'root' })
export class IrpwRepertoireService {
  private parameters = inject(GlobalParameterService);
  private database = inject(DbProvider);
  private get db() { return this.database.getCrudHelper(); }

  private library(): Entry[] {
    const raw = this.parameters.getParameter(KEY);
    return raw ? JSON.parse(raw) : [];
  }

  save(entries: Entry[], remove?: string) {
    const map = new Map(this.library().map(entry => [entry.key, entry]));
    if (remove) map.delete(remove);
    for (const entry of entries) map.set(entry.key, entry);
    this.parameters.setParameter(KEY, JSON.stringify([...map.values()]));
  }

  read() {
    const entries = this.library();
    const destinations: Destination[] = [];
    const configs = new Map((this.db.findAll('IRPWSpecie', {}) as IrpwSpecie[]).map(s => [s.id, s]));
    const add = (dest: Destination, raw: string | null | undefined, passive: boolean, weakness = false) => {
      let list: Ability[];
      try { list = parse(raw); } catch { return; }
      list.forEach((a, i) => {
        const ability = cleanAbility(a, passive ? 'passive' : 'technical');
        if (passive && !dest.species) ability.type = 'passive';
        if (!ability.name && !ability.description) return;
        entries.push({ weakness, key: [dest.key, weakness ? 'weakness' : passive, i].join(':'), origin: dest.label, ability: weakness ? weaknessCopy(ability) : ability, local: false });
      });
    };
    for (const s of this.db.findAll('Species', {}) as Specie[]) {
      const dest = { key: 's:' + s.id, label: 'Espécie · ' + s.name, id: s.id, species: true };
      destinations.push(dest);
      add(dest, configs.get(s.id)?.passive, true);
      add(dest, configs.get(s.id)?.weakness, true, true);
    }
    for (const v of this.db.findAll('IRPWVocation', {}) as IrpwVocation[]) {
      const dest = { key: 'v:' + v.id, label: 'Vocação · ' + v.name, id: v.id, species: false };
      destinations.push(dest);
      add(dest, v.passive, true);
      add(dest, v.habilities, false);
    }
    return { entries, destinations };
  }

  append(dest: Destination, entries: Entry[]) {
    const table = dest.species ? 'IRPWSpecie' : 'IRPWVocation';
    const field = dest.species ? 'passive' : 'habilities';
    const row = this.db.findById(table, dest.id) as (IrpwVocation & { weakness?: string }) | null;
    if (!row && (!dest.species || !this.db.findById('Species', dest.id))) throw Error('Destino indisponível.');
    if (!dest.species && entries.some(e => e.weakness)) throw Error('Vocações não possuem fraquezas.');
    let count = 0;
    const patch: Record<string, string> = {};
    for (const column of [field, 'weakness'] as const) {
      const weaknesses = column === 'weakness';
      const group = entries.filter(e => !!e.weakness === weaknesses);
      if (!group.length) continue;
      const list = parse(row?.[column]);
      const before = list.length;
      const identity = (a: Ability) => weaknesses ? JSON.stringify([a.name?.trim() || '', a.description]) :
        fingerprint(cleanAbility(a, dest.species ? 'passive' : 'technical'));
      const existing = new Set(list.map(identity));
      if (!dest.species) for (const a of parse(row?.passive)) existing.add(identity({ ...a, type: 'passive' }));
      for (const { ability } of group) {
        const key = identity(ability);
        if (existing.has(key)) continue;
        existing.add(key);
        list.push(weaknesses ? weaknessCopy(ability) : copyAbility(ability));
        count++;
      }
      if (list.length > before) patch[column] = JSON.stringify(list);
    }
    if (count) {
      if (row) this.db.update(table, dest.id, patch);
      else this.db.create(table, { id: dest.id, ...patch });
    }
    return count;
  }
}
