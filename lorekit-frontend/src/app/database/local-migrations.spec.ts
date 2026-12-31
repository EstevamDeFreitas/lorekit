import initSqlJs from 'sql.js/dist/sql-wasm.js';
import type { Database, SqlValue } from 'sql.js';
import { ensureSchema } from './database.helper';
import { LOCAL_SCHEMA_VERSION, runLocalMigrations } from './local-migrations';
import { SYNC_ENTITIES } from './sync-entity-registry';

describe('local database migrations', () => {
  let SQL: Awaited<ReturnType<typeof initSqlJs>>;

  beforeAll(async () => {
    SQL = await initSqlJs({ locateFile: file => `assets/${file}` });
  });

  it('adds one vocational specialty while preserving existing vocations', () => {
    const db = new SQL.Database();
    db.exec("CREATE TABLE IRPWVocation (id TEXT PRIMARY KEY, name TEXT); INSERT INTO IRPWVocation VALUES ('v', 'Guarda')");
    ensureSchema(db);
    db.exec("UPDATE IRPWVocation SET subspecialization = 'Escudos'");
    ensureSchema(db);
    expect(db.exec('SELECT name, subspecialization FROM IRPWVocation')[0].values[0]).toEqual(['Guarda', 'Escudos']);
    db.close();
  });

  it('adds calendars to a version 9 database without changing legacy positions', () => {
    const db = new SQL.Database(); ensureSchema(db); runLocalMigrations(db);
    db.run('INSERT INTO "Timeline" ("id", "name", "description") VALUES (?, ?, ?)', ['legacy-timeline', 'Antiga', 'preservado']);
    db.run('INSERT INTO "Event" ("id", "name", "description", "startDate", "endDate", "date") VALUES (?, ?, ?, ?, ?, ?)', ['legacy-event', 'Evento', '', -1.5, 3, 'durante a guerra']);
    db.exec('DROP TABLE "CalendarRevision"; DROP TABLE "Calendar"; UPDATE "_SchemaMetadata" SET "value" = \'9\' WHERE "key" = \'schemaVersion\'');
    runLocalMigrations(db); runLocalMigrations(db);
    expect(columnNames(db, 'Calendar')).toContain('worldId');
    expect(columnNames(db, 'CalendarRevision')).toContain('rulesJson');
    expect(scalar(db, 'SELECT "calendarId" FROM "Timeline" WHERE "id" = \'legacy-timeline\'')).toBeNull();
    expect(db.exec('SELECT "startDate", "endDate", "date" FROM "Event" WHERE "id" = \'legacy-event\'')[0].values[0]).toEqual([-1.5, 3, 'durante a guerra']);
    db.close();
  });

  it('preserves unknown legacy columns and removes only the known invalid table', () => {
    const db = new SQL.Database();
    db.exec(`
      CREATE TABLE "World" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "name" TEXT NOT NULL,
        "description" TEXT NOT NULL,
        "legacyColumn" TEXT
      );
      CREATE TABLE "" ("id" TEXT NOT NULL PRIMARY KEY);
    `);

    ensureSchema(db);
    runLocalMigrations(db);

    const worldColumns = columnNames(db, 'World');
    expect(worldColumns).toContain('legacyColumn');
    expect(worldColumns).toContain('theme');
    expect(worldColumns).toContain('concept');
    expect(scalar(db, `SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = ''`)).toBe(0);
    expect(Number(scalar(
      db,
      `SELECT "value" FROM "_SchemaMetadata" WHERE "key" = 'schemaVersion'`,
    ))).toBe(LOCAL_SCHEMA_VERSION);
  });

  it('upgrades version 10 sheets with notes and captures subsequent edits', () => {
    const db = new SQL.Database();
    db.exec('CREATE TABLE "IRPWCharacterSheet" ("id" TEXT PRIMARY KEY, "inventory" TEXT)');
    db.run('INSERT INTO "IRPWCharacterSheet" ("id", "inventory") VALUES (?, ?)', ['legacy', 'preservado']);
    ensureSchema(db);
    db.exec('CREATE TABLE "_SchemaMetadata" ("key" TEXT NOT NULL PRIMARY KEY, "value" TEXT NOT NULL)');
    db.run('INSERT INTO "_SchemaMetadata" ("key", "value") VALUES (?, ?)', ['schemaVersion', '10']);
    runLocalMigrations(db);
    expect(columnNames(db, 'IRPWCharacterSheet')).toContain('notes');
    db.run('UPDATE "IRPWCharacterSheet" SET "notes" = ? WHERE "id" = ?', ['anotação preservada', 'legacy']);
    expect(scalar(db, `SELECT "notes" FROM "IRPWCharacterSheet" WHERE "id" = 'legacy'`)).toBe('anotação preservada');
    expect(scalar(db, `SELECT "inventory" FROM "IRPWCharacterSheet" WHERE "id" = 'legacy'`)).toBe('preservado');
    expect(Number(scalar(db, `SELECT COUNT(*) FROM "_SyncDirty" WHERE "entityType" = 'IRPWCharacterSheet' AND "entityId" = 'legacy'`))).toBe(1);
    db.close();
  });

  it('adds wallet storage to legacy sheets and captures money configurations', () => {
    const db = new SQL.Database();
    db.exec('CREATE TABLE "IRPWCharacterSheet" ("id" TEXT PRIMARY KEY, "inventory" TEXT)');
    db.run('INSERT INTO "IRPWCharacterSheet" ("id", "inventory") VALUES (?, ?)', ['legacy', 'inventory preserved']);
    ensureSchema(db); runLocalMigrations(db);
    expect(columnNames(db, 'IRPWCharacterSheet')).toContain('wallet');
    expect(scalar(db, `SELECT "inventory" FROM "IRPWCharacterSheet" WHERE "id" = 'legacy'`)).toBe('inventory preserved');
    db.run('INSERT INTO "IRPWCurrency" ("id", "name", "unitsJson") VALUES (?, ?, ?)', ['credits', 'Créditos', '[]']);
    expect(Number(scalar(db, `SELECT COUNT(*) FROM "_SyncDirty" WHERE "entityType" = 'IRPWCurrency'`))).toBe(1);
    db.close();
  });

  it('captures every synchronizable entity and respects remote-apply suppression', () => {
    const db = new SQL.Database();
    ensureSchema(db);
    runLocalMigrations(db);

    expect(Number(scalar(
      db,
      `SELECT COUNT(*) FROM sqlite_master WHERE type = 'trigger' AND name LIKE '_sync_%'`,
    ))).toBe(SYNC_ENTITIES.length * 3);

    db.run(
      `INSERT INTO "World" ("id", "name", "description") VALUES (?, ?, ?)`,
      ['world-1', 'Mundo', 'Descrição'],
    );

    const dirty = db.exec(
      `SELECT "entityType", "entityId", "operation" FROM "_SyncDirty"`,
    )[0].values[0];
    expect(dirty).toEqual(['World', 'world-1', 'upsert']);

    db.exec(`UPDATE "_SyncControl" SET "suppressCapture" = 1 WHERE "id" = 1`);
    db.run(
      `INSERT INTO "LocationCategory" ("id", "name") VALUES (?, ?)`,
      ['category-1', 'Região'],
    );
    expect(Number(scalar(db, `SELECT COUNT(*) FROM "_SyncDirty"`))).toBe(1);
  });

  it('uses key as the GlobalParameter identity and coalesces updates', () => {
    const db = new SQL.Database();
    ensureSchema(db);
    runLocalMigrations(db);

    db.run(
      `INSERT INTO "GlobalParameter" ("key", "Value") VALUES (?, ?)`,
      ['theme', 'dark'],
    );
    db.run(`UPDATE "GlobalParameter" SET "Value" = ? WHERE "key" = ?`, ['light', 'theme']);

    const dirty = db.exec(
      `SELECT "entityId", "operation" FROM "_SyncDirty" WHERE "entityType" = 'GlobalParameter'`,
    )[0].values;
    expect(dirty).toEqual([['theme', 'upsert']]);
  });

  it('records a new clock for edits and keeps a tombstone clock after deletion', () => {
    const db = new SQL.Database();
    ensureSchema(db);
    runLocalMigrations(db);
    db.exec(`UPDATE "_SyncState" SET "value" = '60000' WHERE "key" = 'clockOffsetMs'`);

    db.run(
      `INSERT INTO "World" ("id", "name", "description") VALUES (?, ?, ?)`,
      ['world-clock', 'Relógio', 'Teste'],
    );
    const inserted = db.exec(`
      SELECT "operation", "modifiedAt", "changeId", "capturedOffsetMs", "source"
      FROM "_SyncRecordClock" WHERE "entityType" = 'World' AND "entityId" = 'world-clock'
    `)[0].values[0];
    expect(inserted[0]).toBe('upsert');
    expect(String(inserted[1])).toMatch(/^\d{13}$/);
    expect(String(inserted[2])).toMatch(/^[0-9a-f]{32}$/);
    expect(inserted[3]).toBe(60_000);
    expect(inserted[4]).toBe('local');

    const firstChangeId = String(inserted[2]);
    db.run(`UPDATE "World" SET "description" = ? WHERE "id" = ?`, ['Atualizado', 'world-clock']);
    const updatedChangeId = String(scalar(
      db,
      `SELECT "changeId" FROM "_SyncRecordClock" WHERE "entityType" = 'World' AND "entityId" = 'world-clock'`,
    ));
    expect(updatedChangeId).not.toBe(firstChangeId);

    db.run(`DELETE FROM "World" WHERE "id" = ?`, ['world-clock']);
    expect(scalar(
      db,
      `SELECT "operation" FROM "_SyncRecordClock" WHERE "entityType" = 'World' AND "entityId" = 'world-clock'`,
    )).toBe('delete');
    expect(scalar(
      db,
      `SELECT "operation" FROM "_SyncDirty" WHERE "entityType" = 'World' AND "entityId" = 'world-clock'`,
    )).toBe('delete');
  });
  it('repairs the Event lane column for databases already marked as version 4', () => {
    const db = new SQL.Database();
    ensureSchema(db);
    runLocalMigrations(db);

    db.exec(`
      DROP TABLE "Event";
      CREATE TABLE "Event" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "name" TEXT NOT NULL,
        "concept" TEXT,
        "date" TEXT,
        "description" TEXT NOT NULL,
        "startDate" REAL NOT NULL DEFAULT 0,
        "endDate" REAL NOT NULL DEFAULT 0,
        "sortOrder" REAL NOT NULL DEFAULT 0,
        "chronologyOrder" REAL NOT NULL DEFAULT 0
      );
      UPDATE "_SchemaMetadata" SET "value" = '4' WHERE "key" = 'schemaVersion';
    `);

    runLocalMigrations(db);

    expect(columnNames(db, 'Event')).toContain('lane');
    expect(Number(scalar(
      db,
      `SELECT "value" FROM "_SchemaMetadata" WHERE "key" = 'schemaVersion'`,
    ))).toBe(LOCAL_SCHEMA_VERSION);
  });
  it('adds the timeline unit and GreatMark detail fields to databases already marked as version 5', () => {
    const db = new SQL.Database();
    ensureSchema(db);
    runLocalMigrations(db);

    db.exec(`
      DROP TABLE "Timeline";
      CREATE TABLE "Timeline" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "name" TEXT NOT NULL,
        "concept" TEXT,
        "description" TEXT NOT NULL
      );
      DROP TABLE "GreatMark";
      CREATE TABLE "GreatMark" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "name" TEXT NOT NULL,
        "concept" TEXT,
        "description" TEXT NOT NULL,
        "date" REAL NOT NULL DEFAULT 0,
        "sortOrder" REAL NOT NULL DEFAULT 0
      );
      UPDATE "_SchemaMetadata" SET "value" = '5' WHERE "key" = 'schemaVersion';
    `);

    runLocalMigrations(db);

    expect(columnNames(db, 'Timeline')).toContain('timeUnitName');
    expect(columnNames(db, 'GreatMark')).toEqual(jasmine.arrayContaining(['startDate', 'endDate', 'lane', 'displayDate']));
  });});

function columnNames(db: Database, tableName: string): string[] {
  const result = db.exec(`PRAGMA table_info("${tableName}")`)[0];
  const nameIndex = result.columns.indexOf('name');
  return result.values.map(row => String(row[nameIndex]));
}

function scalar(db: Database, sql: string): SqlValue | undefined {
  return db.exec(sql)[0]?.values[0]?.[0];
}
