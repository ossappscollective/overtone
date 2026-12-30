import { describe, expect, it } from 'vitest';
import { migrate } from '../db/migrations';
import { createNodeSqlitePort } from '../db/nodeSqlitePort';
import { track } from '../testkit';
import { QueueStateStore } from './QueueStateStore';

async function store() {
    const sql = createNodeSqlitePort();
    await migrate(sql);
    return { store: new QueueStateStore(sql, () => 1000), sql };
}

describe('QueueStateStore', () => {
    it('answers nothing before a first save', async () => {
        expect(await (await store()).store.load()).toBeUndefined();
    });

    it('gives back what was saved: the queue, the position and where it came from', async () => {
        const { store: queueStore } = await store();
        const items = [track('tidal', 'a', 'x'), track('local', 'b', 'x')];
        await queueStore.save({ snapshot: { items, index: 1, shuffle: true, repeat: 'all' }, positionMs: 42_000, context: { kind: 'album', title: 'LP' } });
        await queueStore.save({ snapshot: { items, index: 0, shuffle: false, repeat: 'off' }, positionMs: 7_000 });
        const loaded = await queueStore.load();
        expect(loaded?.snapshot.items.map((item) => item.title)).toEqual(['a', 'b']);
        expect(loaded?.snapshot.index).toBe(0);
        expect(loaded?.snapshot.repeat).toBe('off');
        expect(loaded?.positionMs).toBe(7_000);
        expect(loaded?.context).toBeUndefined();
    });

    it('forgets the queue when it is saved empty or cleared', async () => {
        const { store: queueStore } = await store();
        await queueStore.save({ snapshot: { items: [track('tidal', 'a', 'x')], index: 0, shuffle: false, repeat: 'off' }, positionMs: 0 });
        await queueStore.save({ snapshot: { items: [], index: -1, shuffle: false, repeat: 'off' }, positionMs: 0 });
        expect(await queueStore.load()).toBeUndefined();
    });

    it('ignores a row it cannot read', async () => {
        const { store: queueStore, sql } = await store();
        await sql.run("INSERT INTO queue_state (id, json, position_ms, updated_at) VALUES (1, 'not json', 0, 1)");
        expect(await queueStore.load()).toBeUndefined();
        await sql.run("UPDATE queue_state SET json = '{\"items\":[{\"x\":1}],\"index\":0}'");
        expect(await queueStore.load()).toBeUndefined();
    });
});
