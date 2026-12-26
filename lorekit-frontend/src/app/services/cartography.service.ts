import { Injectable, inject } from '@angular/core';
import { DbProvider } from '../database/db-provider.service';

export const ENGINE_VERSION = '1.163.2';
export const MAX_MAP_BYTES = 32 * 1024 * 1024;

export interface MapSummary {
  id: string;
  worldId: string;
  name: string;
  revisionId: string;
  updatedAt: string;
}

export function validateMap(content: string) {
  if (!content || content.length > MAX_MAP_BYTES || new Blob([content]).size > MAX_MAP_BYTES) {
    throw Error('Escolha um arquivo .map de até 32 MB.');
  }
  const records = content.split('\r\n', 58);
  const [version, , , seed, width, height] = records[0].split('|');
  if (/^\d+\.\d+\.\d+$/.test(version) && version !== ENGINE_VERSION) {
    throw Error('Versão incompatível. Use um mapa do Azgaar ' + ENGINE_VERSION + '.');
  }
  try {
    if (version !== ENGINE_VERSION || records.length !== 57 || !seed ||
        ![width, height].every(n => Number.isFinite(+n) && +n > 0 && +n <= 20000)) throw Error();
    const options = JSON.parse(records[1]);
    const grid = JSON.parse(records[6]);
    if (!options?.lore || options.viewOnly || !Array.isArray(grid.points) || !grid.points.length ||
        grid.points.length > 200000 || !Array.isArray(JSON.parse(records[15])) ||
        !JSON.parse(records[48]) || !Array.isArray(JSON.parse(records[56]))) throw Error();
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
  readonly readOnly = this.provider.readOnly;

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
      const stream = new Blob([Uint8Array.from(row[0])]).stream().pipeThrough(new DecompressionStream('gzip'));
      const content = await new Response(stream).text();
      if (await digest(content) !== row[1]) throw Error();
      validateMap(content);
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
