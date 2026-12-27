import { TestBed } from '@angular/core/testing';
import { DbProvider } from '../database/db-provider.service';
import { openSqliteDatabase } from '../database/database.helper';
import { runLocalMigrations } from '../database/local-migrations';
import { CartographyService, ENGINE_VERSION, mapEntityTypes, matchesLink, readMapFile, validateMap } from './cartography.service';

describe('CartographyService', () => {
  const sample = (seed: string) => {
    const records = Array<string>(57).fill('');
    records[0] = ENGINE_VERSION + '|license|2026-1-1|' + seed + '|1000|800|1';
    records[1] = '{"lore":{"name":"Ilhas"}}';
    records[6] = '{"points":[[2,3]]}';
    records[15] = records[56] = '[]';
    records[48] = '{}';
    return records.join('\r\n');
  };
  let store: CartographyService;
  let provider: DbProvider;
  let fail = false;

  beforeEach(async () => {
    fail = false;
    TestBed.configureTestingModule({ providers: [DbProvider] });
    provider = TestBed.inject(DbProvider);
    const db = await openSqliteDatabase();
    db.run("INSERT INTO World(id,name,description) VALUES ('a','A',''),('b','B','')");
    provider.setDb(db, async () => { if (fail) throw Error('disk full'); });
    store = TestBed.inject(CartographyService);
  });
  afterEach(() => provider.close());

  it('creates a world entity and its link together, including rollback on disk failure', async () => {
    spyOn(console, 'error');
    const map = await store.save('a', 'Costa', sample('1'));
    const feature = { ref: { kind: 'burg' as const, stableId: crypto.randomUUID(), engineId: '1' },
      name: 'Vila', position: { x: 1, y: 1 } };
    fail = true;
    await expectAsync(store.link(map, feature, {table: 'Location', label: 'Vila'})).toBeRejected();
    fail = false;
    await provider.flushPendingWrites();
    expect(store.links(map.id)).toEqual([]);
    expect(store.search('a', 'Vila')).toEqual([]);
    expect(provider.getDb().exec('SELECT * FROM Location')).toEqual([]);
    for (const {table} of mapEntityTypes) {
      await store.link(map, feature, {table, label: 'Vila ' + table});
    }
    expect(store.links(map.id).filter(link => link.entity)).toHaveSize(mapEntityTypes.length);
    expect(store.search('b', 'Vila')).toEqual([]);
  });

  it('scopes links to the world and keeps stable identities across edits and reloads', async () => {
    provider.getDb().exec(`
      INSERT INTO Location(id,name,description) VALUES ('x','Porto A',''),('y','Porto B','');
      INSERT INTO Relationship VALUES ('r1','World','a','Location','x'),('r2','World','b','Location','y');
    `);
    const map = await store.save('a', 'Costa', sample('1'));
    const city = { ref: { kind: 'burg' as const, stableId: crypto.randomUUID(), engineId: '2' },
      name: 'Capital', position: { x: 5, y: 8 } };
    const matches = store.search('a', 'porto');
    expect(matches.map(entity => entity.id)).toEqual(['x']);
    await expectAsync(store.link(map, city, store.search('b', 'porto')[0])).toBeRejected();
    await store.link(map, city, matches[0]);
    await expectAsync(store.link(map, city, matches[0])).toBeRejected();
    const next = await store.save('a', 'Costa', sample('2'), map);
    provider.setDb(await openSqliteDatabase(provider.getDb().export()), async () => {});
    const [link] = store.forEntity('Location', 'x');
    expect(link.revisionId).toBe(map.revisionId);
    expect(matchesLink(link, { ...city, name: 'Nova capital' })).toBeTrue();
    expect(matchesLink(link, { ...city, ref: { ...city.ref, stableId: crypto.randomUUID() } })).toBeFalse();
    expect(store.links(next.id)[0].entity?.label).toBe('Porto A');
    provider.getDb().exec("DELETE FROM Relationship WHERE id='r1'");
    expect(store.links(map.id)[0].entity).toBeUndefined();
    expect(store.forEntity('Location', 'x')).toEqual([]);
    await store.unlink(next, link.id);
    expect(store.links(map.id)).toEqual([]);
    expect(provider.getDb().exec("SELECT count(*) FROM Location")[0].values[0][0]).toBe(2);
  });

  it('rolls back failed links and keeps entities when deleting a linked map', async () => {
    spyOn(console, 'error');
    provider.getDb().exec(`
      INSERT INTO Location(id,name,description) VALUES ('x','Porto','');
      INSERT INTO Relationship VALUES ('r','World','a','Location','x');
    `);
    const map = await store.save('a', 'Costa', sample('1'));
    const entity = store.search('a', 'Porto')[0];
    const city = { ref: { kind: 'burg' as const, stableId: crypto.randomUUID(), engineId: '1' },
      name: 'Vila', position: { x: 1, y: 1 } };
    fail = true;
    await expectAsync(store.link(map, city, entity)).toBeRejected();
    expect(store.links(map.id)).toEqual([]);
    fail = false;
    await provider.flushPendingWrites();
    await store.link(map, city, entity);
    await store.change(map, null);
    expect(store.forEntity('Location', entity.id)).toEqual([]);
    expect(store.search('a', 'Porto')).toEqual([entity]);
    provider.getDb().exec("DELETE FROM World WHERE id='a'");
    expect(provider.getDb().exec('SELECT * FROM CartographyLink')).toEqual([]);
  });

  it('opens a Marco 3 revision and preserves it when saving an upgraded map', async () => {
    const map = await store.save('a', 'Ilhas', sample('1'));
    const original = sample('1').replace(ENGINE_VERSION, '1.163.2');
    const gzip = new Blob([original]).stream().pipeThrough(new CompressionStream('gzip'));
    const bytes = new Uint8Array(await new Response(gzip).arrayBuffer());
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(original));
    const hex = Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('');
    const db = provider.getDb();
    db.run('UPDATE CartographyRevision SET content=?,hash=?,engineVersion=? WHERE id=?',
      [bytes, hex, '1.163.2', map.revisionId]);
    expect(await store.load(map)).toBe(original);
    const updated = await store.save('a', map.name, sample('1'), map);
    expect(await store.load(updated)).toBe(sample('1'));
    expect(db.exec('SELECT engineVersion,hash FROM CartographyRevision ORDER BY revision')[0].values)
      .toEqual([['1.163.2', hex], [ENGINE_VERSION, jasmine.any(String)]]);
  });

  it('imports earlier versions without allowing legacy writes', async () => {
    const old = sample('1').replace(ENGINE_VERSION, '1.163.2').replaceAll('\r\n', '\n');
    expect(() => validateMap(old)).toThrow();
    expect(await readMapFile(new Blob([old]))).toBe(old);
    expect(await readMapFile(new Blob([btoa(encodeURIComponent(old))]))).toBe(old);
    const gzip = new Blob([old]).stream().pipeThrough(new CompressionStream('gzip'));
    expect(await readMapFile(await new Response(gzip).blob())).toBe(old);
    for (const version of ['0.69.0', '1.164.1', '2.0.0']) {
      await expectAsync(readMapFile(new Blob([old.replace('1.163.2', version)]))).toBeRejectedWithError(/incompatível/);
    }
    expect(() => validateMap(old.replace('"lore"', '"viewOnly":true,"lore"'), true)).toThrow();
  });

  it('migrates v12 databases without deleting worlds', () => {
    const db = provider.getDb();
    db.exec("DROP TRIGGER remove_world_maps; DROP TABLE CartographyMap; DROP TABLE CartographyRevision; UPDATE _SchemaMetadata SET value='12' WHERE key='schemaVersion'");
    runLocalMigrations(db);
    runLocalMigrations(db);
    expect(store.worlds().length).toBe(2);
    expect(store.list('a')).toEqual([]);
  });

  it('isolates two maps and worlds, deduplicates, renames and deletes without touching worlds', async () => {
    const a = await store.save('a', 'Ilhas', sample('1'));
    const b = await store.save('a', 'Norte', sample('2'));
    expect(await store.save('a', a.name, sample('1'), a)).toEqual(a);
    expect(store.list('b')).toEqual([]);
    await expectAsync(store.load({ ...b, worldId: 'b' })).toBeRejected();
    await expectAsync(store.save('b', a.name, sample('2'), a)).toBeRejected();
    expect(provider.getDb().exec('SELECT COUNT(*) FROM CartographyRevision')[0].values[0][0]).toBe(2);
    const bytes = provider.getDb().export();
    provider.setDb(await openSqliteDatabase(bytes), async () => {});
    expect(await store.load(a)).toBe(sample('1'));
    expect(await store.load(b)).toBe(sample('2'));
    await store.change(a, 'Sul');
    await store.change(b, null);
    expect(store.list('a').map(m => m.name)).toEqual(['Sul']);
    expect(store.worlds().length).toBe(2);
  });

  it('keeps the previous revision on storage failure and rejects corrupt data', async () => {
    spyOn(console, 'error');
    const a = await store.save('a', 'Ilhas', sample('1'));
    fail = true;
    await expectAsync(store.save('a', 'Ilhas', sample('2'), a)).toBeRejected();
    fail = false;
    await provider.flushPendingWrites();
    expect(await store.load(a)).toBe(sample('1'));
    expect(() => validateMap('invalid')).toThrow();
    expect(() => validateMap(sample('1').replace(ENGINE_VERSION, '9.9.9'))).toThrowError(/incompatível/);
    provider.getDb().run("UPDATE CartographyRevision SET hash='broken'");
    await expectAsync(store.load(a)).toBeRejected();
  });

  it('refuses stale revisions, preserves history and scopes world deletion', async () => {
    const first = await store.save('a', 'Mar', sample('1'));
    const other = await store.save('b', 'Mar', sample('2'));
    const second = await store.save('a', 'Mar', sample('3'), first);
    await expectAsync(store.save('a', 'Mar', sample('4'), first)).toBeRejected();
    expect(await store.load(second)).toBe(sample('3'));
    const db = provider.getDb();
    expect(db.exec('SELECT count(*) FROM CartographyRevision WHERE mapId=?', [first.id])[0].values[0][0]).toBe(2);
    db.run("DELETE FROM World WHERE id='a'");
    expect(db.exec('SELECT count(*) FROM CartographyRevision WHERE mapId=?', [first.id])[0].values[0][0]).toBe(0);
    expect(await store.load(other)).toBe(sample('2'));
  });

  it('rejects read-only writes and rolls back failed creation', async () => {
    spyOn(console, 'error');
    fail = true;
    await expectAsync(store.save('a', 'Mar', sample('1'))).toBeRejected();
    expect(store.list('a')).toEqual([]);
    fail = false;
    await provider.flushPendingWrites();
    provider.setDb(await openSqliteDatabase(provider.getDb().export()), async () => {}, true);
    await expectAsync(store.save('a', 'Mar', sample('1'))).toBeRejected();
    expect(store.list('a')).toEqual([]);
  });
});
