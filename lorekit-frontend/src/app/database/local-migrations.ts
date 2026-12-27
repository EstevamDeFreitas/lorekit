import type { BindParams, SqlValue } from 'sql.js';
import { schema, TableDef } from './schema';
import { SYNC_ENTITIES } from './sync-entity-registry';

export const LOCAL_SCHEMA_VERSION = 14;

interface SqlDatabase {
  exec(sql: string, params?: BindParams): Array<{
    columns: string[];
    values: SqlValue[][];
  }>;
}

interface LocalMigration {
  readonly version: number;
  readonly name: string;
  readonly up: (db: SqlDatabase) => void;
}

const migrations: readonly LocalMigration[] = [
  {
    version: 1,
    name: 'baseline-aditivo-do-schema',
    up: db => {
      for (const table of schema) addMissingColumns(db, table);
      db.exec('DROP TABLE IF EXISTS ""');
    },
  },
  {
    version: 2,
    name: 'infraestrutura-local-de-sincronizacao',
    up: db => {
      createSyncTables(db);
      createSyncTriggers(db);
    },
  },
  {
    version: 3,
    name: 'relogio-lww-e-historico-de-resolucoes',
    up: db => {
      createSyncTables(db);
      backfillRecordClocks(db);
      createSyncTriggers(db);
    },
  },
  {
    version: 4,
    name: 'timeline-horizontal-ages-and-ranges',
    up: db => {
      const ageTable = schema.find(table => table.name === 'Age');
      const markTable = schema.find(table => table.name === 'GreatMark');
      const eventTable = schema.find(table => table.name === 'Event');
      if (ageTable) addMissingColumns(db, ageTable);
      if (markTable) addMissingColumns(db, markTable);
      if (eventTable) addMissingColumns(db, eventTable);
      db.exec(`UPDATE "GreatMark" SET "date" = "sortOrder" WHERE "date" = 0 AND "sortOrder" != 0`);
      db.exec(`
        UPDATE "Event"
        SET "startDate" = CASE
          WHEN TRIM(COALESCE("date", '')) GLOB '-[0-9]*' THEN CAST("date" AS REAL)
          WHEN TRIM(COALESCE("date", '')) GLOB '[0-9]*' THEN CAST("date" AS REAL)
          WHEN "chronologyOrder" != 0 THEN "chronologyOrder"
          ELSE "sortOrder"
        END
        WHERE "startDate" = 0
      `);
      db.exec(`UPDATE "Event" SET "endDate" = "startDate" WHERE "endDate" = 0`);
      createSyncTables(db);
      createSyncTriggers(db);
    },
  },
  {
    version: 5,
    name: 'repara-faixa-vertical-de-eventos',
    up: db => {
      const eventTable = schema.find(table => table.name === 'Event');
      if (eventTable) addMissingColumns(db, eventTable);
      createSyncTables(db);
      createSyncTriggers(db);
    },
  },
  {
    version: 6,
    name: 'unidade-de-tempo-e-detalhes-de-grandes-marcos',
    up: db => {
      const timelineTable = schema.find(table => table.name === 'Timeline');
      const markTable = schema.find(table => table.name === 'GreatMark');
      if (timelineTable) addMissingColumns(db, timelineTable);
      if (markTable) addMissingColumns(db, markTable);
      db.exec(`UPDATE "Timeline" SET "timeUnitName" = 'Anos' WHERE TRIM(COALESCE("timeUnitName", '')) = ''`);
      db.exec(`UPDATE "GreatMark" SET "startDate" = "date" WHERE "startDate" = 0 AND "date" != 0`);
      db.exec(`UPDATE "GreatMark" SET "endDate" = "startDate" WHERE "endDate" = 0`);
      createSyncTables(db);
      createSyncTriggers(db);
    },
  },
  {
    version: 7,
    name: 'catalogo-de-itens-ironpaw',
    up: db => {
      const itemTable = schema.find(table => table.name === 'IRPWItem');
      if (itemTable) addMissingColumns(db, itemTable);
      db.exec(`
        CREATE UNIQUE INDEX IF NOT EXISTS "idx_irpw_item_portable_id"
          ON "IRPWItem" ("portableId")
          WHERE "portableId" IS NOT NULL AND TRIM("portableId") != ''
      `);
      db.exec(`UPDATE "IRPWItem" SET "revision" = 1 WHERE "revision" IS NULL OR "revision" < 1`);
      db.exec(`UPDATE "IRPWItem" SET "archived" = 0 WHERE "archived" IS NULL`);
      createSyncTables(db);
      createSyncTriggers(db);
    },
  },
  {
    version: 8,
    name: 'operacoes-de-assets-do-catalogo',
    up: db => {
      createAssetOperationTable(db);
      createSyncTables(db);
      createSyncTriggers(db);
    },
  },
  {
    version: 9,
    name: 'dinheiro-configuravel-nas-fichas',
    up: db => {
      const sheetTable = schema.find(table => table.name === 'IRPWCharacterSheet');
      if (sheetTable) addMissingColumns(db, sheetTable);
      createSyncTables(db);
      createSyncTriggers(db);
    },
  },
  {
    version: 10,
    name: 'calendarios-configuraveis-por-mundo',
    up: db => {
      for (const name of ['Calendar', 'CalendarRevision']) {
        const table = schema.find(t => t.name === name)!;
        db.exec('CREATE TABLE IF NOT EXISTS "' + name + '" (' + table.columns.map(c => c.def).join(', ') + ')');
        for (const index of table.indexes ?? []) db.exec(index);
      }
      for (const name of ['Timeline', 'Age', 'Event', 'GreatMark']) addMissingColumns(db, schema.find(t => t.name === name)!);
      createSyncTables(db);
      createSyncTriggers(db);
    },
  },
  {
    version: 11,
    name: 'anotacoes-gerais-da-ficha-ironpaw',
    up: db => {
      const sheetTable = schema.find(table => table.name === 'IRPWCharacterSheet');
      if (sheetTable) addMissingColumns(db, sheetTable);
      createSyncTables(db);
      createSyncTriggers(db);
    },
  },
  {
    version: 12,
    name: 'quarentena-de-sincronizacao',
    up: createSyncTables,
  },
  {
    version: 13,
    name: 'mapas-editaveis-por-mundo',
    up: db => db.exec(`
      CREATE TABLE IF NOT EXISTS CartographyMap (
        id TEXT PRIMARY KEY, worldId TEXT NOT NULL, name TEXT NOT NULL,
        currentRevisionId TEXT NOT NULL, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL, deletedAt TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_map_world ON CartographyMap(worldId, updatedAt);
      CREATE TABLE IF NOT EXISTS CartographyRevision (
        id TEXT PRIMARY KEY, mapId TEXT NOT NULL, revision INTEGER NOT NULL,
        engineVersion TEXT NOT NULL, seed TEXT NOT NULL, hash TEXT NOT NULL,
        content BLOB NOT NULL, createdAt TEXT NOT NULL, UNIQUE(mapId, revision)
      );
      CREATE TRIGGER IF NOT EXISTS remove_world_maps AFTER DELETE ON World BEGIN
        DELETE FROM CartographyMap WHERE worldId = OLD.id;
      END;
      CREATE TRIGGER IF NOT EXISTS remove_map_revisions AFTER DELETE ON CartographyMap BEGIN
        DELETE FROM CartographyRevision WHERE mapId = OLD.id;
      END;
    `),
  },
  {
    version: 14,
    name: 'vinculos-cartograficos',
    up: db => db.exec(`
      CREATE TABLE IF NOT EXISTS CartographyLink (
        id TEXT PRIMARY KEY, mapId TEXT NOT NULL, revisionId TEXT NOT NULL,
        kind TEXT NOT NULL, stableId TEXT NOT NULL, engineId TEXT NOT NULL,
        featureName TEXT NOT NULL, x REAL NOT NULL, y REAL NOT NULL,
        entityTable TEXT NOT NULL, entityId TEXT NOT NULL,
        UNIQUE(mapId, kind, stableId, entityTable, entityId)
      );
      CREATE INDEX IF NOT EXISTS idx_cartography_entity ON CartographyLink(entityTable,entityId);
      CREATE TRIGGER IF NOT EXISTS remove_map_links AFTER DELETE ON CartographyMap BEGIN
        DELETE FROM CartographyLink WHERE mapId = OLD.id;
      END;
    `),
  },
];

export function runLocalMigrations(db: SqlDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS "_SchemaMetadata" (
      "key" TEXT NOT NULL PRIMARY KEY,
      "value" TEXT NOT NULL
    )
  `);

  const currentVersion = getCurrentVersion(db);
  const pendingMigrations = migrations.filter(migration => migration.version > currentVersion);

  for (const migration of pendingMigrations) {
    db.exec('BEGIN IMMEDIATE');
    try {
      migration.up(db);
      setMetadata(db, 'schemaVersion', String(migration.version));
      setMetadata(db, 'lastMigration', migration.name);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  if (getCurrentVersion(db) >= 2) {
    createSyncTables(db);
    createSyncTriggers(db);
  }
}

function getCurrentVersion(db: SqlDatabase): number {
  const result = db.exec(
    'SELECT "value" FROM "_SchemaMetadata" WHERE "key" = ?',
    ['schemaVersion'],
  );
  const rawValue = result[0]?.values[0]?.[0];
  const parsedValue = typeof rawValue === 'string' ? Number.parseInt(rawValue, 10) : 0;
  return Number.isFinite(parsedValue) ? parsedValue : 0;
}

function setMetadata(db: SqlDatabase, key: string, value: string): void {
  db.exec(
    `INSERT INTO "_SchemaMetadata" ("key", "value") VALUES (?, ?)
     ON CONFLICT("key") DO UPDATE SET "value" = excluded."value"`,
    [key, value],
  );
}

function addMissingColumns(db: SqlDatabase, table: TableDef): void {
  const existingColumns = getExistingColumns(db, table.name);
  for (const column of table.columns) {
    if (!existingColumns.has(column.name)) {
      db.exec(`ALTER TABLE ${quoteIdentifier(table.name)} ADD COLUMN ${column.def}`);
    }
  }
}

function addColumnIfMissing(db: SqlDatabase, table: string, column: string, definition: string): void {
  if (!getExistingColumns(db, table).has(column)) {
    db.exec(`ALTER TABLE ${quoteIdentifier(table)} ADD COLUMN ${quoteIdentifier(column)} ${definition}`);
  }
}

function getExistingColumns(db: SqlDatabase, tableName: string): Set<string> {
  const result = db.exec(`PRAGMA table_info(${quoteIdentifier(tableName)})`);
  if (!result.length) return new Set();
  const nameIndex = result[0].columns.indexOf('name');
  return new Set(result[0].values.map(row => String(row[nameIndex])));
}

function createSyncTables(db: SqlDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS "_SyncControl" (
      "id" INTEGER NOT NULL PRIMARY KEY CHECK ("id" = 1),
      "suppressCapture" INTEGER NOT NULL DEFAULT 0
    );
    INSERT OR IGNORE INTO "_SyncControl" ("id", "suppressCapture") VALUES (1, 0);

    CREATE TABLE IF NOT EXISTS "_SyncDirty" (
      "entityType" TEXT NOT NULL,
      "entityId" TEXT NOT NULL,
      "operation" TEXT NOT NULL CHECK ("operation" IN ('upsert', 'delete')),
      "changedAt" TEXT NOT NULL,
      PRIMARY KEY ("entityType", "entityId")
    );

    CREATE TABLE IF NOT EXISTS "_SyncOutbox" (
      "operationId" TEXT NOT NULL PRIMARY KEY,
      "entityType" TEXT NOT NULL,
      "entityId" TEXT NOT NULL,
      "operation" TEXT NOT NULL CHECK ("operation" IN ('upsert', 'delete')),
      "baseVersion" TEXT,
      "schemaVersion" INTEGER NOT NULL,
      "payload" TEXT,
      "createdAt" TEXT NOT NULL,
      "attempts" INTEGER NOT NULL DEFAULT 0,
      "lastError" TEXT,
      "modifiedAt" TEXT,
      "changeId" TEXT
    );
    CREATE INDEX IF NOT EXISTS "idx_sync_outbox_created" ON "_SyncOutbox" ("createdAt");

    CREATE TABLE IF NOT EXISTS "_SyncQuarantine" (
      "sourceId" TEXT NOT NULL PRIMARY KEY,
      "entityType" TEXT NOT NULL,
      "entityId" TEXT NOT NULL,
      "original" TEXT NOT NULL,
      "reason" TEXT NOT NULL,
      "detectedAt" TEXT NOT NULL,
      "resolvedAt" TEXT
    );
    CREATE INDEX IF NOT EXISTS "idx_sync_quarantine_pending"
      ON "_SyncQuarantine" ("entityType", "entityId") WHERE "resolvedAt" IS NULL;

    CREATE TABLE IF NOT EXISTS "_SyncVersions" (
      "entityType" TEXT NOT NULL,
      "entityId" TEXT NOT NULL,
      "version" TEXT NOT NULL,
      PRIMARY KEY ("entityType", "entityId")
    );

    CREATE TABLE IF NOT EXISTS "_SyncState" (
      "key" TEXT NOT NULL PRIMARY KEY,
      "value" TEXT NOT NULL
    );
    INSERT OR IGNORE INTO "_SyncState" ("key", "value") VALUES ('clockOffsetMs', '0');

    CREATE TABLE IF NOT EXISTS "_SyncRecordClock" (
      "entityType" TEXT NOT NULL,
      "entityId" TEXT NOT NULL,
      "operation" TEXT NOT NULL CHECK ("operation" IN ('upsert', 'delete')),
      "modifiedAt" TEXT NOT NULL,
      "changeId" TEXT NOT NULL,
      "capturedOffsetMs" INTEGER NOT NULL DEFAULT 0,
      "source" TEXT NOT NULL CHECK ("source" IN ('local', 'remote')),
      PRIMARY KEY ("entityType", "entityId")
    );

    CREATE TABLE IF NOT EXISTS "_SyncConflicts" (
      "entityType" TEXT NOT NULL,
      "entityId" TEXT NOT NULL,
      "operation" TEXT NOT NULL,
      "localPayload" TEXT,
      "remotePayload" TEXT,
      "remoteVersion" TEXT NOT NULL,
      "detectedAt" TEXT NOT NULL,
      PRIMARY KEY ("entityType", "entityId")
    );

    CREATE TABLE IF NOT EXISTS "_SyncResolutionHistory" (
      "resolutionKey" TEXT NOT NULL PRIMARY KEY,
      "entityType" TEXT NOT NULL,
      "entityId" TEXT NOT NULL,
      "winnerOperation" TEXT NOT NULL,
      "winnerPayload" TEXT,
      "winnerModifiedAt" TEXT NOT NULL,
      "winnerChangeId" TEXT NOT NULL,
      "loserOperation" TEXT NOT NULL,
      "loserPayload" TEXT,
      "loserModifiedAt" TEXT NOT NULL,
      "loserChangeId" TEXT NOT NULL,
      "createdAt" TEXT NOT NULL,
      "expiresAt" TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS "idx_sync_resolution_created" ON "_SyncResolutionHistory" ("createdAt");

    CREATE TABLE IF NOT EXISTS "_SyncResolutionOutbox" (
      "resolutionKey" TEXT NOT NULL PRIMARY KEY,
      "attempts" INTEGER NOT NULL DEFAULT 0,
      "lastError" TEXT
    );

    CREATE TABLE IF NOT EXISTS "_BlobOutbox" (
      "blobId" TEXT NOT NULL PRIMARY KEY,
      "localPath" TEXT,
      "mimeType" TEXT NOT NULL,
      "originalName" TEXT,
      "sha256" TEXT NOT NULL,
      "state" TEXT NOT NULL DEFAULT 'pending',
      "createdAt" TEXT NOT NULL,
      "lastError" TEXT
    );

    CREATE TABLE IF NOT EXISTS "_LocalBlobCache" (
      "blobId" TEXT NOT NULL PRIMARY KEY,
      "cacheKey" TEXT NOT NULL,
      "mimeType" TEXT,
      "sha256" TEXT,
      "updatedAt" TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS "_AssetOperations" (
      "operationId" TEXT NOT NULL PRIMARY KEY,
      "state" TEXT NOT NULL CHECK ("state" IN ('pending', 'committed')),
      "assetIds" TEXT NOT NULL,
      "createdAt" TEXT NOT NULL
    );
  `);

  addColumnIfMissing(db, '_SyncOutbox', 'modifiedAt', 'TEXT');
  addColumnIfMissing(db, '_SyncOutbox', 'changeId', 'TEXT');
  db.exec(`
    UPDATE "_SyncOutbox"
    SET
      "modifiedAt" = COALESCE("modifiedAt", CAST(strftime('%s', "createdAt") AS INTEGER) * 1000),
      "changeId" = COALESCE("changeId", lower(hex(randomblob(16))))
    WHERE "modifiedAt" IS NULL OR "changeId" IS NULL
  `);
}

function createAssetOperationTable(db: SqlDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS "_AssetOperations" (
      "operationId" TEXT NOT NULL PRIMARY KEY,
      "state" TEXT NOT NULL CHECK ("state" IN ('pending', 'committed')),
      "assetIds" TEXT NOT NULL,
      "createdAt" TEXT NOT NULL
    )
  `);
}

function backfillRecordClocks(db: SqlDatabase): void {
  const offsetExpression = `COALESCE(CAST((SELECT "value" FROM "_SyncState" WHERE "key" = 'clockOffsetMs') AS INTEGER), 0)`;
  const nowExpression = normalizedNowExpression();

  for (const definition of SYNC_ENTITIES) {
    const table = quoteIdentifier(definition.entityType);
    const primaryKey = quoteIdentifier(definition.primaryKey);
    db.exec(`
      INSERT OR IGNORE INTO "_SyncRecordClock" (
        "entityType", "entityId", "operation", "modifiedAt", "changeId", "capturedOffsetMs", "source"
      )
      SELECT
        ${quoteLiteral(definition.entityType)},
        CAST(record.${primaryKey} AS TEXT),
        COALESCE(dirty."operation", 'upsert'),
        CASE
          WHEN dirty."changedAt" IS NOT NULL
            THEN CAST(CAST(strftime('%s', dirty."changedAt") AS INTEGER) * 1000 AS TEXT)
          WHEN versions."version" IS NOT NULL THEN '0'
          ELSE CAST(${nowExpression} AS TEXT)
        END,
        lower(hex(randomblob(16))),
        ${offsetExpression},
        CASE WHEN versions."version" IS NOT NULL AND dirty."changedAt" IS NULL THEN 'remote' ELSE 'local' END
      FROM ${table} record
      LEFT JOIN "_SyncDirty" dirty
        ON dirty."entityType" = ${quoteLiteral(definition.entityType)}
       AND dirty."entityId" = CAST(record.${primaryKey} AS TEXT)
      LEFT JOIN "_SyncVersions" versions
        ON versions."entityType" = ${quoteLiteral(definition.entityType)}
       AND versions."entityId" = CAST(record.${primaryKey} AS TEXT)
    `);
  }

  db.exec(`
    INSERT OR IGNORE INTO "_SyncRecordClock" (
      "entityType", "entityId", "operation", "modifiedAt", "changeId", "capturedOffsetMs", "source"
    )
    SELECT
      dirty."entityType",
      dirty."entityId",
      dirty."operation",
      CAST(CAST(strftime('%s', dirty."changedAt") AS INTEGER) * 1000 AS TEXT),
      lower(hex(randomblob(16))),
      COALESCE(CAST((SELECT "value" FROM "_SyncState" WHERE "key" = 'clockOffsetMs') AS INTEGER), 0),
      'local'
    FROM "_SyncDirty" dirty;

    INSERT OR IGNORE INTO "_SyncRecordClock" (
      "entityType", "entityId", "operation", "modifiedAt", "changeId", "capturedOffsetMs", "source"
    )
    SELECT
      outbox."entityType",
      outbox."entityId",
      outbox."operation",
      outbox."modifiedAt",
      outbox."changeId",
      COALESCE(CAST((SELECT "value" FROM "_SyncState" WHERE "key" = 'clockOffsetMs') AS INTEGER), 0),
      'local'
    FROM "_SyncOutbox" outbox;
  `);
}

function createSyncTriggers(db: SqlDatabase): void {
  const offsetExpression = `COALESCE(CAST((SELECT "value" FROM "_SyncState" WHERE "key" = 'clockOffsetMs') AS INTEGER), 0)`;
  for (const definition of SYNC_ENTITIES) {
    for (const action of ['INSERT', 'UPDATE', 'DELETE'] as const) {
      const suffix = action.toLowerCase();
      const rowAlias = action === 'DELETE' ? 'OLD' : 'NEW';
      const operation = action === 'DELETE' ? 'delete' : 'upsert';
      const triggerName = `_sync_${definition.entityType}_${suffix}`;

      db.exec(`DROP TRIGGER IF EXISTS ${quoteIdentifier(triggerName)}`);
      db.exec(`
        CREATE TRIGGER ${quoteIdentifier(triggerName)}
        AFTER ${action} ON ${quoteIdentifier(definition.entityType)}
        WHEN COALESCE((SELECT "suppressCapture" FROM "_SyncControl" WHERE "id" = 1), 0) = 0
        BEGIN
          INSERT INTO "_SyncRecordClock" (
            "entityType", "entityId", "operation", "modifiedAt", "changeId", "capturedOffsetMs", "source"
          ) VALUES (
            ${quoteLiteral(definition.entityType)},
            CAST(${rowAlias}.${quoteIdentifier(definition.primaryKey)} AS TEXT),
            ${quoteLiteral(operation)},
            CAST(${normalizedNowExpression()} AS TEXT),
            lower(hex(randomblob(16))),
            ${offsetExpression},
            'local'
          )
          ON CONFLICT("entityType", "entityId") DO UPDATE SET
            "operation" = excluded."operation",
            "modifiedAt" = excluded."modifiedAt",
            "changeId" = excluded."changeId",
            "capturedOffsetMs" = excluded."capturedOffsetMs",
            "source" = 'local';

          INSERT INTO "_SyncDirty" ("entityType", "entityId", "operation", "changedAt")
          SELECT "entityType", "entityId", "operation", "modifiedAt"
          FROM "_SyncRecordClock"
          WHERE "entityType" = ${quoteLiteral(definition.entityType)}
            AND "entityId" = CAST(${rowAlias}.${quoteIdentifier(definition.primaryKey)} AS TEXT)
          ON CONFLICT("entityType", "entityId") DO UPDATE SET
            "operation" = excluded."operation",
            "changedAt" = excluded."changedAt";
        END
      `);
    }
  }
}

function normalizedNowExpression(): string {
  return `CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)
    + COALESCE(CAST((SELECT "value" FROM "_SyncState" WHERE "key" = 'clockOffsetMs') AS INTEGER), 0)`;
}

function quoteIdentifier(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}

function quoteLiteral(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}
