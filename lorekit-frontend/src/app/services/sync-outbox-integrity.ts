import type { Database, SqlValue } from 'sql.js';
import { SYNC_ENTITY_BY_TYPE, SyncEntityDefinition } from '../database/sync-entity-registry';

type Row = Record<string, SqlValue>;
type Validation = { payload: Record<string, unknown> } | { reason: string };

export function validateUpsert(entityType: string, entityId: string, value: unknown): Validation {
  const definition = SYNC_ENTITY_BY_TYPE.get(entityType);
  if (!definition) return { reason: 'tipo desconhecido' };
  if (value == null) return { reason: 'dados ausentes' };
  if (typeof value !== 'object' || Array.isArray(value)) return { reason: 'formato inválido' };
  const payload = value as Record<string, unknown>;
  if (payload[definition.primaryKey] !== entityId) return { reason: 'identificador divergente' };
  return { payload };
}

export function readUpsert(row: Row): Validation {
  const raw = row['payload'];
  let value: unknown = null;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      return { reason: 'JSON inválido' };
    }
  }
  return validateUpsert(String(row['entityType']), String(row['entityId']), value);
}

// Call inside the transaction that consumes the source row.
export function quarantine(db: Database, row: Row, reason: string): void {
  const sourceId = row['operationId'] ?? JSON.stringify([row['entityType'], row['entityId'], row['changeId']]);
  db.run(`INSERT INTO "_SyncQuarantine"
    ("sourceId", "entityType", "entityId", "original", "reason", "detectedAt")
    VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT("sourceId") DO NOTHING`,
    [sourceId, row['entityType'], row['entityId'], JSON.stringify(row), reason, new Date().toISOString()]);
}

export function repairOutbox(
  db: Database,
  localPayload: (definition: SyncEntityDefinition, id: string) => Record<string, unknown> | null,
): boolean {
  let changed = false;
  let cursor: number | null = null;
  db.exec('BEGIN IMMEDIATE');
  try {
    while (true) {
      const page = db.exec(`SELECT rowid AS position, * FROM "_SyncOutbox"
        WHERE rowid >= COALESCE(? + 1, -9223372036854775808) AND operation = 'upsert' ORDER BY rowid LIMIT 100`, [cursor])[0];
      if (!page) break;
      for (const values of page.values) {
        const row: Row = Object.fromEntries(page.columns.map((key, i) => [key, values[i]]));
        cursor = Number(row['position']);
        const result = readUpsert(row);
        if ('payload' in result) continue;
        changed = true;
        const type = String(row['entityType']);
        const id = String(row['entityId']);
        const definition = SYNC_ENTITY_BY_TYPE.get(type);
        // A previously attempted operation must never acquire a different body.
        if (definition && row['attempts'] === 0 && row['schemaVersion'] === definition.schemaVersion
            && row['changeId'] && db.exec(`
          SELECT 1 FROM "_SyncRecordClock" c
          LEFT JOIN "_SyncVersions" v USING (entityType, entityId)
          WHERE c.entityType = ? AND c.entityId = ? AND c.changeId = ?
            AND c.source = 'local' AND c.operation = 'upsert' AND v.version IS ?
            AND NOT EXISTS (SELECT 1 FROM "_SyncDirty" WHERE entityType = c.entityType AND entityId = c.entityId)
            AND NOT EXISTS (SELECT 1 FROM "_SyncConflicts" WHERE entityType = c.entityType AND entityId = c.entityId)
        `, [type, id, row['changeId'], row['baseVersion']]).length) {
          const recovered = validateUpsert(type, id, localPayload(definition, id));
          if ('payload' in recovered) {
            db.run('UPDATE "_SyncOutbox" SET payload = ? WHERE operationId = ?',
              [JSON.stringify(recovered.payload), row['operationId']]);
            continue;
          }
        }
        quarantine(db, row, result.reason);
        db.run('DELETE FROM "_SyncOutbox" WHERE operationId = ?', [row['operationId']]);
      }
    }
    db.exec('COMMIT');
    return changed;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
