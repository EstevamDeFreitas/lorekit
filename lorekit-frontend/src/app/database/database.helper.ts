import initSqlJs from 'sql.js/dist/sql-wasm.js';
import { schema, TableDef } from './schema';
import { runLocalMigrations } from './local-migrations';

type IncludeDef = {table:string, firstOnly?: boolean, isParent?: boolean, subInclude?: IncludeDef[]};

declare const window: any;

export const ElectronSafeAPI = {
  get electron() {
    return window?.electronAPI ?? {
      // fallback para web: mock simples
      getDbPath: async () => 'browser-mode.db',
      getImagePath: async () => 'browser-images',
      readFile: async () => null,
      writeFile: async () => null,
      writeFileAtomic: async () => null,
      clearWorkspaceForCloudRestore: async () => null,
      restartApp: async () => null,
    };
  }
};

export async function openDbAndEnsureSchema() {
  // AGORA aguardando IPC/bridge corretamente
  const dbPath = await ElectronSafeAPI.electron.getDbPath();
  const data: Uint8Array | null = await ElectronSafeAPI.electron.readFile(dbPath);
  const db = await openSqliteDatabase(data);

  // garante que o arquivo inicial existe/atualiza schema no disco
  await persistDbToDisk(db);

  return db;
}

export async function openSqliteDatabase(data: Uint8Array | null = null) {
  const SQL = await initSqlJs({
    locateFile: file => `assets/${file}`,
  });
  const db = data ? new SQL.Database(new Uint8Array(data)) : new SQL.Database();
  assertDatabaseIntegrity(db);
  db.exec('PRAGMA foreign_keys = ON');

  ensureSchema(db);
  runLocalMigrations(db);

  return db;
}

export function assertDatabaseIntegrity(db: any): void {
  try {
    const result = db.exec('PRAGMA quick_check');
    const messages = result.flatMap((entry: any) => entry.values)
      .flat()
      .map((value: unknown) => String(value));
    if (messages.length !== 1 || messages[0].toLowerCase() !== 'ok') {
      const detail = messages.length > 0 ? messages.join('; ') : 'sem resultado';
      throw new Error(`SQLite integrity check failed: ${detail}`);
    }
  } catch (error) {
    try {
      db.close();
    } catch {
      // Preserve the integrity-check error.
    }
    throw error;
  }
}
export async function persistDbToDisk(db: any): Promise<void> {
  const dbPath = await ElectronSafeAPI.electron.getDbPath();
  const binary = db.export();
  const electron = ElectronSafeAPI.electron;
  if (typeof electron.writeFileAtomic === 'function') {
    await electron.writeFileAtomic(dbPath, binary);
  } else {
    await electron.writeFile(dbPath, binary);
  }
}

type PersistWriter = (db: any) => Promise<void>;

export class DatabasePersistenceCoordinator {
  private dirty = false;
  private scheduled = false;
  private activeDrain: Promise<void> | null = null;
  private pauseDepth = 0;

  constructor(
    private readonly db: any,
    private readonly writer: PersistWriter = persistDbToDisk
  ) {}

  requestPersist(): void {
    this.dirty = true;
    this.scheduleDrain();
  }

  pause(): void {
    this.pauseDepth++;
  }

  resume(): void {
    if (this.pauseDepth <= 0) {
      throw new Error('Database persistence is not paused');
    }
    this.pauseDepth--;
    if (this.pauseDepth === 0 && this.dirty) {
      this.scheduleDrain();
    }
  }

  async flush(): Promise<void> {
    if (this.pauseDepth > 0) {
      throw new Error('Cannot flush database persistence during an active transaction');
    }
    if (this.scheduled) {
      this.scheduled = false;
    }

    while (this.dirty || this.activeDrain) {
      const drain = this.activeDrain ?? this.startDrain();
      await drain;
    }
  }

  private scheduleDrain(): void {
    if (this.pauseDepth > 0 || this.scheduled || this.activeDrain) {
      return;
    }

    this.scheduled = true;
    queueMicrotask(() => {
      if (!this.scheduled) {
        return;
      }

      this.scheduled = false;
      void this.startDrain().catch(error => {
        console.error('Failed to persist DB', error);
      });
    });
  }

  private startDrain(): Promise<void> {
    if (this.activeDrain) {
      return this.activeDrain;
    }
    if (this.pauseDepth > 0) {
      return Promise.resolve();
    }

    let succeeded = false;
    const drain = this.drain().then(() => {
      succeeded = true;
    });

    this.activeDrain = drain.finally(() => {
      this.activeDrain = null;
      if (succeeded && this.dirty) {
        this.scheduleDrain();
      }
    });

    return this.activeDrain;
  }

  private async drain(): Promise<void> {
    while (this.dirty && this.pauseDepth === 0) {
      this.dirty = false;
      try {
        await this.writer(this.db);
      } catch (error) {
        this.dirty = true;
        throw error;
      }
    }
  }
}

export function ensureSchema(db: any) {
  for (const t of schema) {
    db.exec(buildCreateTableSQL(t));


    // Adiciona colunas opcionais novas da ficha sem afetar os dados legados.
    if (t.name === 'IRPWVocation' && !getExistingColumns(db, t.name).has('subspecialization')) {
      db.exec('ALTER TABLE "IRPWVocation" ADD COLUMN "subspecialization" TEXT');
    }
    if (t.name === 'IRPWCharacterSheet') {
      if (!getExistingColumns(db, t.name).has('wallet')) {
        db.exec('ALTER TABLE "IRPWCharacterSheet" ADD COLUMN "wallet" TEXT');
      }
      if (!getExistingColumns(db, t.name).has('favoriteActions')) {
        db.exec('ALTER TABLE "IRPWCharacterSheet" ADD COLUMN "favoriteActions" TEXT');
      }
      if (!getExistingColumns(db, t.name).has('seriousWoundCount')) {
        db.exec('ALTER TABLE "IRPWCharacterSheet" ADD COLUMN "seriousWoundCount" INTEGER DEFAULT 0');
      }
    }

    // Remove colunas que não existem mais no schema

    if (t.indexes) for (const idx of t.indexes) db.exec(idx);

    //TODO: melhorar verificação para evitar re-insert desnecessário
    if( t.insertCommands ) {
      for(const cmd of t.insertCommands) {
        try{
          db.exec(cmd);
        }
        catch(e){
          console.log(`Insert command skipped (probably already exists): ${cmd}`);
        }
      }
    }
  }
}

function buildCreateTableSQL(t: TableDef) {
  const parts = [...t.columns.map(c => c.def), ...(t.fks ?? [])];
  console.log(`Creating table if not exists "${t.name}" with columns: ${parts.join(", ")}`);
  return `CREATE TABLE IF NOT EXISTS "${t.name}" (\n  ${parts.join(",\n  ")}\n);`;
}

function getExistingColumns(db: any, table: string): Set<string> {
  const res = db.exec(`PRAGMA table_info("${table}")`);
  if (!res.length) return new Set();
  const cols = res[0];
  const idx = cols.columns.indexOf("name");
  return new Set(cols.values.map((row: any[]) => row[idx]));
}

function toSqlValue(v: any) {
  return v === undefined ? null : v;
}


export class CrudHelper {
  private debugging: boolean = false;
  constructor(
    private db: any,
    private readonly schedulePersist: () => void,
    private readonly assertWritable: () => void = () => undefined,
  ) {}

  create(table: string, data: Record<string, any>) {
    this.assertWritable();
    const existing = getExistingColumns(this.db, table);

    // garante ID quando a tabela tem coluna 'id'
    if ((!data['id'] || data['id'] === '') && existing.has('id')) {
      data = { ...data, id: crypto.randomUUID() };
    }

    const keys = Object.keys(data).filter(k => existing.has(k));
    if (keys.length === 0) return;

    const values = keys.map(k => toSqlValue(data[k]));
    const placeholders = keys.map(() => '?').join(', ');
    const sql = `INSERT INTO "${table}" (${keys.map(k => `"${k}"`).join(', ')}) VALUES (${placeholders})`;

    if(this.debugging){
      console.log(sql, values);
    }

    this.db.run(sql, values);

    this.schedulePersist();
    return data;
  }

  updateKey(table: string, key: string, value : string) {
    this.assertWritable();
    const sql = `UPDATE "${table}" SET Value = ? WHERE key = ?`;

    if(this.debugging){
      console.log(sql, [value, key]);
    }
    this.db.run(sql, [value, key]);

    this.schedulePersist();
  }

  update(table: string, id: string, data: Record<string, any>) {
    this.assertWritable();
    const existing = getExistingColumns(this.db, table);
    const keys = Object.keys(data).filter(k => existing.has(k) && k !== 'id');
    if (keys.length === 0) return;

    const setClause = keys.map(k => `"${k}" = ?`).join(', ');
    const values = keys.map(k => toSqlValue(data[k]));
    const sql = `UPDATE "${table}" SET ${setClause} WHERE id = ?`;

    if(this.debugging){
      console.log(sql, [...values, id]);
    }

    this.db.run(sql, [...values, id]);

    this.schedulePersist();
    return data;
  }

  deleteWhen(table: string, where: Record<string, any>) {
    this.assertWritable();
    const clauses = Object.keys(where).map(k => `"${k}" = ?`);

    if (clauses.length === 0) throw new Error('deleteWhen requires at least one condition');

    const sql = `DELETE FROM "${table}" ${`WHERE ${clauses.join(' AND ')}`}`;

    if(this.debugging){
      console.log(sql, Object.values(where));
    }

    this.db.run(sql, Object.values(where));

    this.schedulePersist();
  }

  delete(table: string, id: string, deleteRelatedItems: boolean = false) {
    this.assertWritable();
    const relsAsParent = mapResult(
      this.db.exec(
        `SELECT * FROM "Relationship" WHERE parentTable = ? AND parentId = ?`,
        [table, id]
      )
    );

    if (deleteRelatedItems) {
      for (const rel of relsAsParent) {
        this.delete(rel.entityTable, rel.entityId, true);
      }
    }

    this.db.run(`DELETE FROM "Relationship" WHERE parentTable = ? AND parentId = ?`, [table, id]);
    this.db.run(`DELETE FROM "Relationship" WHERE entityTable = ? AND entityId = ?`, [table, id]);

    const sql = `DELETE FROM "${table}" WHERE id = ?`;

    if(this.debugging){
      console.log(sql, [id]);
    }

    this.db.run(sql, [id]);

    this.schedulePersist();
  }

  findById(table: string, id: string, include: IncludeDef[] = []) {
    const sql = `SELECT * FROM "${table}" WHERE id = ?`;
    if(this.debugging){
      console.log(sql, [id]);
    }
    const res = this.db.exec(sql, [id]);
    if (!res.length) return null;
    const row = mapResult(res)[0];

    if (include.length) {
      const inc = this.loadIncludes(table, id, include);
      Object.assign(row, inc);
    }

    return row;
  }

  //TODO: Implementar multiplo existsRelation
  findAll(table: string, where: Record<string, any> = {}, include: IncludeDef[] = [], existsRelation?: {parentTable: string, parentId: string}) {
    const clauses = Object.keys(where).map(k => `"${k}" = ?`);
    const sql = `SELECT * FROM "${table}"` + (clauses.length ? ` WHERE ${clauses.join(' AND ')}` : '');
    if(this.debugging){
      console.log(sql, Object.values(where));
    }

    const res = this.db.exec(sql, Object.values(where));
    let rows = mapResult(res);

    if (existsRelation) {
      let rels = this.loadIncludes(existsRelation.parentTable, existsRelation.parentId, [{table: table}]);

      const relIds = new Set((rels[table + 's'] || []).map((r: any) => r.id));

      rows = rows.filter((r:any) => relIds.has(r.id));
    }

    if (include.length) {
      for (const row of rows) {
        const inc = this.loadIncludes(table, row.id, include);
        Object.assign(row, inc);
      }
    }

    return rows;
  }

  findFirst(table: string, where: Record<string, any> = {}, include: IncludeDef[] = []) {
    return this.findAll(table, where, include)[0];
  }

  private loadIncludes(table: string, id: string, include: IncludeDef[]) {
    const results: Record<string, any[]> = {};
    for (const relTable of include) {
      // Normal flow: current (table,id) is the parent; fetch its children in relTable.table
      if (!relTable.isParent) {
        const relSql = `
          SELECT entityTable, entityId
          FROM "Relationship"
          WHERE parentTable = ? AND parentId = ? AND entityTable = ?
        `;
        if (this.debugging) {
          console.log(relSql, [table, id, relTable.table]);
        }
        const relRes = this.db.exec(relSql, [table, id, relTable.table]);
        const relRows = mapResult(relRes);

        const entities: any[] = [];
        for (const r of relRows) {
          const dataSql = `SELECT * FROM "${r.entityTable}" WHERE id = ?`;
          if (this.debugging) {
            console.log(dataSql, [r.entityId]);
          }
          const dataRes = mapResult(this.db.exec(dataSql, [r.entityId]));

          if (relTable.subInclude && relTable.subInclude.length > 0) {

            const inc = this.loadIncludes(relTable.table, r.entityId, relTable.subInclude);

            dataRes.forEach((res: any) => {

              Object.assign(res, inc);

            });
          }

          entities.push(...dataRes);
        }
        if (relTable.firstOnly) {
          // Keep existing shape: singular key returns single object (or null)
          results[relTable.table] = entities[0] || null;
        } else {
          results[relTable.table + 's'] = entities;
        }
      } else {
        // Reverse flow: current (table,id) is the child; fetch its PARENT(s) from relTable.table
        const revSql = `
          SELECT parentTable, parentId
          FROM "Relationship"
          WHERE entityTable = ? AND entityId = ? AND parentTable = ?
        `;
        if (this.debugging) {
          console.log(revSql, [table, id, relTable.table]);
        }
        const revRes = this.db.exec(revSql, [table, id, relTable.table]);
        const revRows = mapResult(revRes);

        const parents: any[] = [];
        for (const r of revRows) {
          const parentSql = `SELECT * FROM "${r.parentTable}" WHERE id = ?`;
          if (this.debugging) {
            console.log(parentSql, [r.parentId]);
          }
          const parentRes = this.db.exec(parentSql, [r.parentId]);
          parents.push(...mapResult(parentRes));
        }

        const parentKeyBase = 'Parent' + relTable.table;
        if (relTable.firstOnly) {
          (results as any)[parentKeyBase] = parents[0] || null;
        } else {
          (results as any)[parentKeyBase + 's'] = parents;
        }
      }
    }
    return results;
  }

  public searchInTable(table: string, term: string, columns: string[]) {
    if (!columns.length) {
      return [];
    }
    const likeTerm = `%${term}%`;
    const clauses = columns.map(col => `"${col}" LIKE ?`).join(' OR ');
    const sql = `SELECT * FROM "${table}" WHERE ${clauses}`;

    if(this.debugging){
      console.log(sql, Array(columns.length).fill(likeTerm));
    }

    const stmt = this.db.prepare(sql);
    stmt.bind(Array(columns.length).fill(likeTerm));

    const results = [];
    while (stmt.step()) {
      results.push(stmt.getAsObject());
    }
    stmt.free();

    return results;
  }
}

function mapResult(res: any) {
  if (!res.length) return [];
  const cols = res[0].columns;
  return res[0].values.map((row: any[]) => {
    const obj: Record<string, any> = {};
    for (let i = 0; i < cols.length; i++) obj[cols[i]] = row[i];
    return obj;
  });
}
