import { TestBed } from '@angular/core/testing';
import initSqlJs from 'sql.js/dist/sql-wasm.js';
import { DbProvider } from '../database/db-provider.service';
import { ensureSchema } from '../database/database.helper';
import { runLocalMigrations } from '../database/local-migrations';
import { BrowserDatabaseStorageService } from '../database/browser-database-storage.service';
import { SyncEngineService } from './sync-engine.service';
import { AuthService } from './auth.service';
import { AssetResolverService } from './asset-resolver.service';
import { CloudTransferPacerService } from './cloud-transfer-pacer.service';
import { ComponentRefreshService } from './component-refresh.service';
import { LegacyAssetMigrationService } from './legacy-asset-migration.service';
import { CloudSyncApiService, RemoteSyncChange, SyncPushOperation } from './cloud-sync-api.service';

describe('sync outbox integrity', () => {
  let SQL: Awaited<ReturnType<typeof initSqlJs>>, provider: DbProvider, engine: SyncEngineService;
  let enabled: boolean, incoming: RemoteSyncChange[], pushed: SyncPushOperation[], calls: number;
  beforeAll(async () => { SQL = await initSqlJs({ locateFile: file => 'assets/' + file }); });
  beforeEach(() => {
    enabled = true; incoming = []; pushed = []; calls = 0;
    const api = {
      status: async () => ({ serverTime: String(Date.now()), contractVersion: 1, recordCount: 0 }),
      changes: async () => { calls++; const changes = incoming; incoming = []; return { changes, cursor: String(calls), hasMore: false, serverTime: String(Date.now()) }; },
      push: async (_vault: string, operations: SyncPushOperation[]) => { expect(operations.length).toBeGreaterThan(0); pushed.push(...operations); return { serverTime: String(Date.now()), results: operations.map(o => ({ operationId: o.operationId, entityType: o.entityType, entityId: o.entityId, status: 'applied', version: '1', modifiedAt: o.modifiedAt, changeId: o.changeId })) }; },
    };
    TestBed.configureTestingModule({ providers: [DbProvider, SyncEngineService,
      { provide: AuthService, useValue: { deviceId: () => 'local', user: () => ({ id: 'user' }), isAuthenticated: () => true, syncEnabled: () => enabled, clearError: () => {}, markSyncError: (message: string) => { throw new Error(message); } } },
      { provide: CloudSyncApiService, useValue: api }, { provide: BrowserDatabaseStorageService, useValue: {} }, { provide: AssetResolverService, useValue: { prepareAssets: () => {} } },
      { provide: CloudTransferPacerService, useValue: { waitForTurn: async () => {} } }, { provide: ComponentRefreshService, useValue: { refreshFromRemote: () => {} } }, { provide: LegacyAssetMigrationService, useValue: { migrateForSync: async () => {} } },
    ] });
    provider = TestBed.inject(DbProvider); const db = new SQL.Database(); ensureSchema(db); runLocalMigrations(db); provider.setDb(db, async () => {});
    engine = TestBed.inject(SyncEngineService);
  });
  afterEach(async () => { engine.stop(); await provider.flushPendingWrites(); provider.close(); });
  const remote = (entityType: string, entityId: string, payload: Record<string, unknown>): RemoteSyncChange => ({ entityType, entityId, payload, sequence: '1', operation: 'upsert', version: '1', modifiedAt: String(Date.now()), changeId: crypto.randomUUID().replaceAll('-', ''), createdAt: new Date().toISOString(), actorDeviceId: 'remote' });

  const db = () => provider.getDb();
  const scalar = (sql: string) => db().exec(sql)[0]?.values[0][0];
  const count = (table: string) => scalar('SELECT COUNT(*) FROM ' + table);
  const start = () => engine.start('vault', { requireInitialSuccess: true });
  function insert(id = 'r') {
    db().run("INSERT OR REPLACE INTO Relationship VALUES (?, 'World', 'w', 'World', 'x')", [id]);
  }
  function queue(id: string, payload: string | null = null, attempts = 0) {
    db().run(`INSERT INTO _SyncOutbox
      (operationId, entityType, entityId, operation, schemaVersion, payload, createdAt, modifiedAt, changeId, attempts)
      VALUES (?, 'Relationship', ?, 'upsert', 1, ?, 'today', ?, ?, ?)`,
      [crypto.randomUUID(), id, payload, String(Date.now()), crypto.randomUUID(), attempts]);
  }
  function captured() {
    insert();
    queue('r');
    db().exec(`UPDATE _SyncOutbox SET changeId = (SELECT changeId FROM _SyncRecordClock WHERE entityId = 'r');
      DELETE FROM _SyncDirty`);
  }

  it('tracks replacement, explicit removal and cascading CRUD removal', async () => {
    insert();
    insert();
    expect(scalar("SELECT operation FROM _SyncDirty WHERE entityId='r'")).toBe('upsert');
    db().run("DELETE FROM Relationship WHERE id='r'");
    insert('second');
    provider.getCrudHelper().delete('World', 'w', true);
    expect(scalar("SELECT COUNT(*) FROM _SyncDirty WHERE entityType='Relationship' AND operation='delete'")).toBe(2);
    await start();
    expect(pushed.filter(o => o.entityType === 'Relationship').length).toBe(2);
    expect(pushed.every(o => o.operation === 'delete' && !('payload' in o))).toBeTrue();
  });

  it('isolates an orphan before capture and avoids empty pushes', async () => {
    insert();
    db().exec('UPDATE _SyncControl SET suppressCapture=1; DELETE FROM Relationship; UPDATE _SyncControl SET suppressCapture=0');
    await start();
    expect(count('_SyncDirty')).toBe(0);
    expect(count('_SyncOutbox')).toBe(0);
    expect(count('_SyncQuarantine')).toBe(1);
    expect(engine.quarantineSummary()[0].count).toBe(1);
    expect(pushed).toEqual([]);
  });

  it('sends the other 99 operations and retains one diagnostic after reopening', async () => {
    for (let i = 0; i < 100; i++) queue(String(i), i === 7 ? null : JSON.stringify({id: String(i)}), 1780);
    await start();
    expect(pushed.length).toBe(99);
    expect(pushed.some(o => o.entityId === '7')).toBeFalse();
    expect(JSON.parse(String(scalar('SELECT original FROM _SyncQuarantine'))).attempts).toBe(1780);
    engine.stop();
    await provider.flushPendingWrites();
    const reopened = new SQL.Database(db().export());
    provider.close();
    runLocalMigrations(reopened);
    provider.setDb(reopened, async () => {});
    await start();
    expect(count('_SyncQuarantine')).toBe(1);
    expect(pushed.length).toBe(99);
  });

  it('advances past an invalid page and rejects malformed or mismatched objects', async () => {
    for (let i = 0; i < 100; i++) queue(String(i));
    for (const value of ['{', '[]', 'null', '1', '{}', '{"id":"other"}']) queue(crypto.randomUUID(), value);
    queue('ok', '{"id":"ok"}');
    await start();
    expect(count('_SyncQuarantine')).toBe(106);
    expect(pushed.map(o => o.entityId)).toEqual(['ok']);
  });

  it('rebuilds only an unattempted matching local change', async () => {
    captured();
    await start();
    expect(pushed.length).toBe(1);
    expect(pushed[0].payload?.['parentId']).toBe('w');
    expect(count('_SyncQuarantine')).toBe(0);
  });

  it('preserves later edits under a fresh operation', async () => {
    captured();
    const old = scalar('SELECT operationId FROM _SyncOutbox');
    db().run("UPDATE Relationship SET parentId='later'");
    await start();
    expect(count('_SyncQuarantine')).toBe(1);
    expect(engine.quarantineSummary()).toEqual([]);
    expect(pushed[0].operationId).not.toBe(String(old));
    expect(pushed[0].payload?.['parentId']).toBe('later');
  });

  it('preserves both versions when pull meets an attempted invalid upsert', async () => {
    captured();
    db().run("UPDATE _SyncOutbox SET attempts=1, payload='{'");
    incoming = [remote('Relationship','r',{id:'r',parentId:'remote',parentTable:'World',entityId:'x',entityTable:'World'})];
    await start();
    expect(scalar('SELECT parentId FROM Relationship')).toBe('w');
    expect(engine.conflicts()[0].remotePayload?.['parentId']).toBe('remote');
    expect(pushed).toEqual([]);
    await engine.useCloud(engine.conflicts()[0]);
    expect(scalar('SELECT parentId FROM Relationship')).toBe('remote');
    expect(engine.quarantineSummary()).toEqual([]);
  });

  it('never infers a delete from a quarantined missing relationship', async () => {
    queue('r', null, 1780);
    incoming = [remote('Relationship', 'r', { id: 'r', parentId: 'remote' })];
    await start();
    const conflict = engine.conflicts()[0];
    expect(conflict.missingLocalData).toBeTrue();
    await engine.keepMine(conflict);
    expect(pushed).toEqual([]);
    expect(count('_SyncConflicts')).toBe(1);
  });

  it('does not reconstruct a stale base version', async () => {
    captured();
    db().run("INSERT INTO _SyncVersions VALUES ('Relationship','r','2')");
    await start();
    expect(count('_SyncQuarantine')).toBe(1);
    expect(pushed).toEqual([]);
  });

  it('reproduces orphan capture when a primary key changes before push', async () => {
    insert();
    db().run("UPDATE Relationship SET id='new' WHERE id='r'");
    expect(count('_SyncDirty')).toBe(2);
    await start();
    expect(scalar('SELECT entityId FROM _SyncQuarantine')).toBe('r');
    expect(pushed.map(o => o.entityId)).toEqual(['new']);
  });

  it('rolls back the entire isolation transaction on failure', async () => {
    queue('a');
    queue('b');
    db().exec("CREATE TRIGGER fail BEFORE DELETE ON _SyncOutbox WHEN OLD.entityId='b' BEGIN SELECT RAISE(ABORT,'blocked'); END");
    await expectAsync(start()).toBeRejected();
    expect(count('_SyncOutbox')).toBe(2);
    expect(count('_SyncQuarantine')).toBe(0);
  });
});
