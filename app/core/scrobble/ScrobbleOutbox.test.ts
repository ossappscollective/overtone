import { beforeEach, describe, expect, it } from 'vitest';
import { SCROBBLE_OUTBOX } from '../db/migrations';
import { type NodeSqlitePort, createNodeSqlitePort } from '../db/nodeSqlitePort';
import { track } from '../testkit';
import { MAX_ATTEMPTS, ScrobbleOutbox } from './ScrobbleOutbox';
import { listenOf } from './listen';

let port: NodeSqlitePort;
let now: number;
let outbox: ScrobbleOutbox;

const listen = (title: string, startedAt: number) => listenOf(track('tidal', title, 'Band'), startedAt);

beforeEach(async () => {
    port = createNodeSqlitePort();
    for (const statement of SCROBBLE_OUTBOX.statements) {
        await port.run(statement);
    }
    now = 1_000_000;
    outbox = new ScrobbleOutbox(port, () => now);
});

describe('ScrobbleOutbox', () => {
    it('keeps a listen once, however many times it is queued', async () => {
        const song = listen('One', 1_700_000_000_000);
        expect(await outbox.enqueue(song)).toBe(true);
        expect(await outbox.enqueue(song)).toBe(false);
        expect(await outbox.count()).toBe(1);
    });

    it('hands back the oldest listens first, at most a batch', async () => {
        for (let index = 0; index < 5; index++) {
            await outbox.enqueue(listen(`Song ${index}`, 1_700_000_000_000 + index * 1000));
        }
        const batch = await outbox.due(3);
        expect(batch.map((entry) => entry.listen.trackName)).toEqual(['Song 0', 'Song 1', 'Song 2']);
    });

    it('round trips the whole listen', async () => {
        const song = listenOf(track('tidal', 'Rich', 'Band', { isrc: 'ISRC1', mbid: 'abc', album: { title: 'LP', refs: [] } }), 1_700_000_000_000);
        await outbox.enqueue(song);
        expect((await outbox.due(10))[0].listen).toEqual(song);
    });

    it('completes sent listens', async () => {
        await outbox.enqueue(listen('One', 1_700_000_000_000));
        await outbox.enqueue(listen('Two', 1_700_000_100_000));
        const [first] = await outbox.due(10);
        await outbox.complete([first.id]);
        expect((await outbox.due(10)).map((entry) => entry.listen.trackName)).toEqual(['Two']);
    });

    it('waits out the backoff after a failure, then offers the listen again', async () => {
        await outbox.enqueue(listen('One', 1_700_000_000_000));
        const [entry] = await outbox.due(10);
        expect(await outbox.fail([entry.id], 'offline')).toBe(0);
        expect(await outbox.due(10)).toEqual([]);
        now += 31_000;
        expect((await outbox.due(10))[0].attempts).toBe(1);
    });

    it('honours a retry time given by the server', async () => {
        await outbox.enqueue(listen('One', 1_700_000_000_000));
        const [entry] = await outbox.due(10);
        await outbox.fail([entry.id], 'Rate limited', 120_000);
        now += 60_000;
        expect(await outbox.due(10)).toEqual([]);
        now += 61_000;
        expect(await outbox.due(10)).toHaveLength(1);
    });

    it('drops a listen after too many failures and says how many', async () => {
        await outbox.enqueue(listen('One', 1_700_000_000_000));
        let dropped = 0;
        for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
            now += 4_000_000;
            const [entry] = await outbox.due(10);
            dropped += await outbox.fail([entry.id], 'offline');
        }
        expect(dropped).toBe(1);
        expect(await outbox.count()).toBe(0);
    });

    it('lets a stuck listen go at once when the user asks to submit', async () => {
        await outbox.enqueue(listen('One', 1_700_000_000_000));
        const [entry] = await outbox.due(10);
        await outbox.fail([entry.id], 'offline');
        await outbox.releaseAll();
        expect(await outbox.due(10)).toHaveLength(1);
    });

    it('forgets a listen that was sent so a later repeat is a new one', async () => {
        const song = listen('One', 1_700_000_000_000);
        await outbox.enqueue(song);
        const [entry] = await outbox.due(10);
        await outbox.complete([entry.id]);
        expect(await outbox.enqueue(song)).toBe(true);
    });
});
