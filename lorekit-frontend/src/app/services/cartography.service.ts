import { Injectable, inject, signal } from '@angular/core';
import { EntityWorldScopeService } from './entity-world-scope.service';
import { EntityChangeService } from './entity-change.service';
import type { MapFeature } from '../pages/cartography/map-session';
import type { TabEntityType } from '../models/workspace.model';
import { DbProvider } from '../database/db-provider.service';

export const ENGINE_VERSION = '1.164.0';
export const MAX_MAP_BYTES = 32 * 1024 * 1024;

const tables = {
  Location: 'Localidade', Character: 'Personagem', Organization: 'Organização',
  Culture: 'Cultura', Species: 'Espécie', Object: 'Objeto', Document: 'Documento',
  Timeline: 'Linha do tempo',
};
type Table = keyof typeof tables;
export const mapEntityTypes = (Object.keys(tables) as Table[]).map(table => ({ table, label: tables[table] }));
export interface NewMapEntity { table: Table; label: string }
export interface MapEntity { table: Table; id: string; label: string; category: string }
export interface MapLink {
  id: string; mapId: string; worldId: string; mapName: string; revisionId: string;
  kind: string; stableId: string; featureName: string; x: number; y: number;
  entity?: MapEntity;
}

export function matchesLink(link: MapLink, feature: MapFeature) {
  return link.kind === feature.ref.kind && link.stableId === feature.ref.stableId;
}

export interface MapSummary {
  id: string;
  worldId: string;
  name: string;
  revisionId: string;
  updatedAt: string;
}

async function readGzip(file: Blob) {
  const reader = file.stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const chunks: BlobPart[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if ((size += value.byteLength) > MAX_MAP_BYTES) {
      await reader.cancel();
      throw Error('O mapa descompactado excede 32 MB.');
    }
    chunks.push(Uint8Array.from(value));
  }
  return new Blob(chunks).text();
}

export async function readMapFile(file: Blob) {
  if (file.size > MAX_MAP_BYTES) throw Error('Escolha um arquivo .map de até 32 MB.');
  const [a, b] = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  let content = a === 31 && b === 139 ? await readGzip(file) : await file.text();
  if (!content.slice(0, 16).includes('|')) {
    try { content = decodeURIComponent(atob(content)); }
    catch { throw Error('Arquivo .map inválido.'); }
  }
  validateMap(content, true);
  return content;
}

export function validateMap(content: string, allowLegacy = false) {
  if (!content || content.length > MAX_MAP_BYTES || new Blob([content]).size > MAX_MAP_BYTES) {
    throw Error('Escolha um arquivo .map de até 32 MB.');
  }
  // Legacy SVG may span several lines. Match the engine's grid boundary.
  const separator = content.includes('\r\n') ? '\r\n' : '\n';
  const records = content.split(separator, 1001);
  const gridIndex = records.findIndex(line => line.startsWith('{"spacing"'));
  if (gridIndex > 6) records.splice(5, gridIndex - 5, '');
  const [version, , , seed, width, height] = records[0].split('|');
  const legacy = version !== ENGINE_VERSION;
  if (legacy && /^\d+\.\d+(?:\.\d+|[a-z])?$/.test(version)) {
    const [major, minor, patch] = version.split('.');
    const parts = [+major, parseInt(patch ? minor : minor.slice(0, 2)), parseInt(patch ?? minor.slice(2)) || 0];
    const current = ENGINE_VERSION.split('.').map(Number);
    const diff = parts.findIndex((n, i) => n !== current[i]);
    if (diff >= 0 && parts[diff] > current[diff]) {
      throw Error('Versão incompatível. Este mapa é mais recente que o Azgaar ' + ENGINE_VERSION + '.');
    }
    if (!allowLegacy) throw Error('Versão incompatível. Salve com o Azgaar ' + ENGINE_VERSION + '.');
    if (!parts[0] && parts[1] < 70) throw Error('Versão incompatível. Use mapas a partir do Azgaar 0.70.0.');
  } else if (legacy) {
    throw Error('Versão de mapa inválida.');
  }
  try {
    if ((legacy ? records.length < 16 : records.length !== 57) || !seed ||
        ![width, height].every(n => Number.isFinite(+n) && +n > 0 && +n <= 20000)) throw Error();
    const grid = JSON.parse(records[6]);
    if (!Array.isArray(grid.points) || !grid.points.length || grid.points.length > 200000 ||
        !Array.isArray(JSON.parse(records[15]))) throw Error();
    // Some early versions used pipe-delimited settings. Check JSON flags before migration.
    const options = records[1].trimStart().startsWith('{') ? JSON.parse(records[1]) : null;
    if (options?.viewOnly) throw Error();
    if (!legacy || version === '1.163.2') {
      if (records.length !== 57 || !options?.lore ||
          !JSON.parse(records[48]) || !Array.isArray(JSON.parse(records[56]))) throw Error();
    }
    return { seed, version };
  } catch {
    throw Error('Arquivo .map inválido, incompleto ou sem permissão de edição.');
  }
}

async function digest(content: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(content));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

@Injectable({ providedIn: 'root' })
export class CartographyService {
  private readonly provider = inject(DbProvider);
  private readonly entityChanges = inject(EntityChangeService);
  readonly readOnly = this.provider.readOnly;
  readonly destination = signal<MapLink | null>(null);
  private readonly changes = signal(0);

  constructor() {
    this.provider.subscribeToMutations(() => this.changes.update(n => n + 1));
  }

  private scope(worldId: string) {
    return new EntityWorldScopeService(this.provider).getEntityKeysForWorld(worldId);
  }

  private entities(table: Table, scope: Set<string>, id?: string): MapEntity[] {
    if (!Object.hasOwn(tables, table)) return [];
    const column = table === 'Document' ? 'title' : 'name';
    const rows = this.provider.getDb().exec(
      'SELECT id,' + column + ' FROM "' + table + '"' + (id ? ' WHERE id=?' : ''), id ? [id] : []
    )[0]?.values ?? [];
    return rows.filter(row => scope.has(table + ':' + row[0])).map(([key, label]) =>
      ({ table, id: String(key), label: String(label || 'Sem título'), category: tables[table] }));
  }

  search(worldId: string, term: string) {
    this.changes();
    const query = term.trim().toLocaleLowerCase();
    if (!query) return [];
    const scope = this.scope(worldId);
    return (Object.keys(tables) as Table[]).flatMap(table => this.entities(table, scope))
      .filter(entity => entity.label.toLocaleLowerCase().includes(query))
      .sort((a, b) => a.label.localeCompare(b.label)).slice(0, 20);
  }

  forEntity(type: TabEntityType, id: string) {
    const table = type === 'Specie' ? 'Species' : type;
    if (!Object.hasOwn(tables, table) || !this.provider.ready()) return [];
    return this.links(undefined, table, id).filter(link => link.entity);
  }

  links(mapId?: string, table?: string, id?: string): MapLink[] {
    this.changes();
    if (!this.provider.ready() || (!mapId && (!table || !id))) return [];
    const rows = this.provider.getDb().exec(
      'SELECT l.id,l.mapId,m.worldId,m.name,l.revisionId,l.kind,l.stableId,l.featureName,l.x,l.y,l.entityTable,l.entityId ' +
      'FROM CartographyLink l JOIN CartographyMap m ON m.id=l.mapId WHERE m.deletedAt IS NULL AND ' +
      (mapId ? 'l.mapId=?' : 'l.entityTable=? AND l.entityId=?'), mapId ? [mapId] : [table!, id!]
    )[0]?.values ?? [];
    const scopes = new Map<string, Set<string>>();
    return rows.map(row => {
      const [key, map, worldId, mapName, revisionId, kind, stableId, featureName, x, y, target, entityId] = row.map(String);
      if (!scopes.has(worldId)) scopes.set(worldId, this.scope(worldId));
      const entity = this.entities(target as Table, scopes.get(worldId)!, entityId)[0];
      return { id: key, mapId: map, worldId, mapName, revisionId, kind, stableId, featureName, x: +x, y: +y, entity };
    });
  }

  async link(map: MapSummary, feature: MapFeature, target: MapEntity | NewMapEntity) {
    const id = crypto.randomUUID();
    const db = this.provider.getDb();
    const creating = !('id' in target);
    const entity = { table: target.table, id: 'id' in target ? target.id : crypto.randomUUID() };
    const relationshipId = crypto.randomUUID();
    await this.commit(() => {
      this.checkCurrent(map);
      if (creating) {
        const name = target.label.trim();
        if (!Object.hasOwn(tables, entity.table) || !name || name.length > 150) {
          throw Error('Escolha um tipo e informe um nome de até 150 caracteres.');
        }
        const crud = this.provider.getCrudHelper();
        const fields = entity.table === 'Document' ? { title: name, content: '' } : { name, description: '' };
        crud.create(entity.table, { id: entity.id, ...fields });
        crud.create('Relationship', { id: relationshipId, parentTable: 'World', parentId: map.worldId,
          entityTable: entity.table, entityId: entity.id });
      }
      if (!entity.id || !this.entities(entity.table, this.scope(map.worldId), entity.id).length) {
        throw Error('Esta entidade não pertence ao mundo do mapa.');
      }
      const { kind, stableId, engineId } = feature.ref;
      if (!stableId || this.links(map.id).some(link => matchesLink(link, feature) &&
          link.entity?.table === entity.table && link.entity.id === entity.id)) throw Error('Vínculo inválido ou já existente.');
      db.run('INSERT INTO CartographyLink (id,mapId,revisionId,kind,stableId,engineId,featureName,x,y,entityTable,entityId) ' +
        'VALUES (?,?,?,?,?,?,?,?,?,?,?)', [id, map.id, map.revisionId, kind, stableId, engineId, feature.name,
          feature.position.x, feature.position.y, entity.table, entity.id]);
    }, () => {
      db.run('DELETE FROM CartographyLink WHERE id=?', [id]);
      if (creating) {
        db.run('DELETE FROM Relationship WHERE id=?', [relationshipId]);
        db.run('DELETE FROM "' + entity.table + '" WHERE id=?', [entity.id]);
      }
    });
    if (creating) this.entityChanges.notifySave(entity.table, entity.id);
  }

  async unlink(map: MapSummary, id: string) {
    const db = this.provider.getDb();
    this.checkCurrent(map);
    const row = db.exec('SELECT * FROM CartographyLink WHERE mapId=? AND id=?', [map.id, id])[0]?.values[0];
    if (!row) throw Error('Vínculo indisponível.');
    await this.commit(() => db.run('DELETE FROM CartographyLink WHERE mapId=? AND id=?', [map.id, id]),
      () => db.run('INSERT INTO CartographyLink VALUES (?,?,?,?,?,?,?,?,?,?,?)', row));
  }

  onWorldChange(refresh: () => void) {
    let previous = JSON.stringify(this.worlds());
    return this.provider.subscribeToMutations(() => {
      const next = JSON.stringify(this.worlds());
      if (next === previous) return;
      previous = next;
      refresh();
    });
  }

  worlds() {
    return this.provider.getDb().exec('SELECT id, name FROM World ORDER BY name COLLATE NOCASE')[0]?.values
      .map(([id, name]) => ({ id: String(id), name: String(name) })) ?? [];
  }

  list(worldId: string): MapSummary[] {
    const result = this.provider.getDb().exec(
      'SELECT id, name, currentRevisionId, updatedAt FROM CartographyMap WHERE worldId=? AND deletedAt IS NULL ORDER BY updatedAt DESC',
      [worldId]);
    return result[0]?.values.map(([id, name, revision, updated]) => ({
      id: String(id), worldId, name: String(name), revisionId: String(revision), updatedAt: String(updated),
    })) ?? [];
  }

  async load(map: MapSummary): Promise<string> {
    const row = this.provider.getDb().exec(
      'SELECT r.content,r.hash FROM CartographyRevision r JOIN CartographyMap m ON m.id=r.mapId AND m.currentRevisionId=r.id ' +
      'WHERE m.worldId=? AND m.id=? AND r.id=? AND m.deletedAt IS NULL',
      [map.worldId, map.id, map.revisionId])[0]?.values[0];
    if (!row || !(row[0] instanceof Uint8Array)) throw Error('Mapa indisponível. Atualize a lista.');
    try {
      const content = await readGzip(new Blob([Uint8Array.from(row[0])]));
      if (await digest(content) !== row[1]) throw Error();
      validateMap(content, true);
      return content;
    } catch {
      throw Error('O conteúdo deste mapa está corrompido ou é incompatível. Os dados foram preservados.');
    }
  }

  async save(worldId: string, name: string, content: string, current?: MapSummary): Promise<MapSummary> {
    const { seed, version } = validateMap(content);
    const db = this.provider.getDb();
    const hash = await digest(content);
    const gzip = new Blob([content]).stream().pipeThrough(new CompressionStream('gzip'));
    const bytes = new Uint8Array(await new Response(gzip).arrayBuffer());
    const updatedAt = new Date().toISOString();
    const id = current?.id ?? crypto.randomUUID();
    const revisionId = crypto.randomUUID();
    const next = { id, worldId, name: this.checkName(name), revisionId, updatedAt };
    if (db !== this.provider.getDb() || !this.worlds().some(world => world.id === worldId)) {
      throw Error('O mundo selecionado não está mais disponível.');
    }
    if (current) {
      this.checkCurrent(current);
      if (worldId !== current.worldId) throw Error('Este mapa pertence a outro mundo.');
      if (db.exec('SELECT hash FROM CartographyRevision WHERE mapId=? AND id=?', [id, current.revisionId])[0]?.values[0][0] === hash) {
        await this.provider.flushPendingWrites();
        return current;
      }
    }
    await this.commit(() => {
      if (current) {
        db.run('UPDATE CartographyMap SET currentRevisionId=?, updatedAt=? WHERE id=? AND worldId=?',
          [revisionId, updatedAt, id, worldId]);
      } else {
        db.run('INSERT INTO CartographyMap(id,worldId,name,currentRevisionId,createdAt,updatedAt) VALUES(?,?,?,?,?,?)',
          [id, worldId, next.name, revisionId, updatedAt, updatedAt]);
      }
      db.run('INSERT INTO CartographyRevision(id,mapId,revision,engineVersion,seed,hash,content,createdAt) ' +
        'SELECT ?,?,COALESCE(MAX(revision),0)+1,?,?,?,?,? FROM CartographyRevision WHERE mapId=?',
        [revisionId, id, version, seed, hash, bytes, updatedAt, id]);
    }, () => {
      if (!current) db.run('DELETE FROM CartographyMap WHERE id=?', [id]);
      else {
        db.run('UPDATE CartographyMap SET currentRevisionId=?, updatedAt=? WHERE id=? AND currentRevisionId=?',
          [current.revisionId, current.updatedAt, id, revisionId]);
        db.run('DELETE FROM CartographyRevision WHERE id=?', [revisionId]);
      }
    });
    return next;
  }

  async change(map: MapSummary, name: string | null) {
    this.checkCurrent(map);
    const db = this.provider.getDb();
    const updated = new Date().toISOString();
    const apply = (title: string, date: string, deleted: string | null) =>
      db.run('UPDATE CartographyMap SET name=?,updatedAt=?,deletedAt=? WHERE id=? AND worldId=?',
        [title, date, deleted, map.id, map.worldId]);
    await this.commit(() => apply(name === null ? map.name : this.checkName(name), updated, name === null ? updated : null),
      () => apply(map.name, map.updatedAt, null));
  }

  private checkCurrent(map: MapSummary) {
    const latest = this.list(map.worldId).find(item => item.id === map.id);
    if (!latest || latest.revisionId !== map.revisionId || latest.updatedAt !== map.updatedAt) {
      throw Error('Este mapa mudou ou foi excluído. Atualize a lista.');
    }
  }

  private checkName(name: string) {
    if (!name.trim() || name.trim().length > 100) throw Error('Use um nome de 1 a 100 caracteres.');
    return name.trim();
  }

  private async commit(write: () => void, undo: () => void) {
    const db = this.provider.getDb();
    const run = (operation: () => void) => this.provider.runInTransaction(async () => {
      operation();
      this.provider.requestPersist();
    });
    await run(write);
    try {
      await this.provider.flushPendingWrites();
    } catch {
      // SQLite committed in memory. Restore just this map before the next disk retry.
      if (this.provider.ready() && this.provider.getDb() === db) await run(undo);
      throw Error('Falha ao gravar o mapa. Verifique o espaço disponível e tente novamente.');
    }
  }
}
