import { beforeEach, describe, expect, it } from 'vitest';
import { SCROBBLE_OUTBOX } from '../db/migrations';
import { createNodeSqlitePort } from '../db/nodeSqlitePort';
import { track } from '../testkit';
import type { SubmitResult } from './ListenBrainzClient';
import { ScrobbleOutbox } from './ScrobbleOutbox';
import { type ScrobbleStatus, Scrobbler } from './Scrobbler';
import type { Listen } from './listen';

class FakeClient {
    submitted: Listen[][] = [];
    playing: Listen[] = [];
    answers: SubmitResult[] = [];
    rejectTitles = new Set<string>();

    async submit(_token: string, listens: readonly Listen[]): Promise<SubmitResult> {
        if (listens.some((listen) => this.rejectTitles.has(listen.trackName))) {
            return { kind: 'rejected', message: 'bad listen' };
        }
        const answer = this.answers.shift() ?? { kind: 'ok' };
        if (answer.kind === 'ok') {
            this.submitted.push([...listens]);
        }
        return answer;
    }

    async playingNow(_token: string, listen: Listen): Promise<SubmitResult> {
        this.playing.push(listen);
        return { kind: 'ok' };
    }
}

async function setup() {
    const port = createNodeSqlitePort();
    for (const statement of SCROBBLE_OUTBOX.statements) {
        await port.run(statement);
    }
    const clock = { now: 1_700_000_000_000 };
    const client = new FakeClient();
    const outbox = new ScrobbleOutbox(port, () => clock.now);
    const state: { enabled: boolean; token: string | undefined; status?: ScrobbleStatus } = { enabled: true, token: 'tok' };
    const scrobbler = new Scrobbler({ client, outbox, token: () => state.token, enabled: () => state.enabled, now: () => clock.now, report: (status) => (state.status = status) });
    return { client, outbox, scrobbler, state, clock };
}

const song = (title: string, durationMs = 200_000) => track('tidal', title, 'Band', { durationMs });

describe('Scrobbler', () => {
    let kit: Awaited<ReturnType<typeof setup>>;
    beforeEach(async () => {
        kit = await setup();
    });

    it('sends playing now when a track starts', async () => {
        await kit.scrobbler.started(song('One'));
        expect(kit.client.playing.map((listen) => listen.trackName)).toEqual(['One']);
    });

    it('sends no playing now for a short track, when off or without a token', async () => {
        await kit.scrobbler.started(song('Jingle', 20_000));
        kit.state.enabled = false;
        await kit.scrobbler.started(song('Off'));
        kit.state.enabled = true;
        kit.state.token = undefined;
        await kit.scrobbler.started(song('NoToken'));
        expect(kit.client.playing).toEqual([]);
    });

    it('submits a track once half of it was heard, dated to when it started', async () => {
        const one = song('One');
        await kit.scrobbler.started(one);
        kit.clock.now += 150_000;
        await kit.scrobbler.listened(one, 150_000);
        expect(kit.client.submitted).toHaveLength(1);
        expect(kit.client.submitted[0][0]).toMatchObject({ trackName: 'One', listenedAt: 1_700_000_000 });
        expect(await kit.outbox.count()).toBe(0);
        expect(kit.state.status).toMatchObject({ lastAt: kit.clock.now, lastCount: 1, pending: 0 });
    });

    it('ignores a listen that stopped early or a short track', async () => {
        await kit.scrobbler.listened(song('Skipped'), 40_000);
        await kit.scrobbler.listened(song('Jingle', 20_000), 20_000);
        expect(await kit.outbox.count()).toBe(0);
        expect(kit.client.submitted).toEqual([]);
    });

    it('queues nothing while off or without a token', async () => {
        kit.state.enabled = false;
        await kit.scrobbler.listened(song('One'), 150_000);
        kit.state.enabled = true;
        kit.state.token = undefined;
        await kit.scrobbler.listened(song('Two'), 150_000);
        expect(await kit.outbox.count()).toBe(0);
    });

    it('keeps the listen offline and submits it with the next ones', async () => {
        kit.client.answers.push({ kind: 'retry', message: 'offline' });
        await kit.scrobbler.listened(song('One'), 150_000);
        expect(await kit.outbox.count()).toBe(1);
        expect(kit.state.status).toMatchObject({ lastError: 'offline', pending: 1 });
        kit.clock.now += 40_000;
        await kit.scrobbler.listened(song('Two'), 150_000);
        expect(kit.client.submitted[0].map((listen) => listen.trackName)).toEqual(['One', 'Two']);
        expect(await kit.outbox.count()).toBe(0);
        expect(kit.state.status?.lastError).toBeUndefined();
    });

    it('sends the backlog in batches of 100', async () => {
        kit.state.enabled = true;
        for (let index = 0; index < 250; index++) {
            await kit.outbox.enqueue({ ...(await listenFor(index)) });
        }
        const result = await kit.scrobbler.flush();
        expect(kit.client.submitted.map((batch) => batch.length)).toEqual([100, 100, 50]);
        expect(result.sent).toBe(250);
        expect(await kit.outbox.count()).toBe(0);
    });

    it('stops at the first batch that has to wait', async () => {
        for (let index = 0; index < 150; index++) {
            await kit.outbox.enqueue(await listenFor(index));
        }
        kit.client.answers.push({ kind: 'ok' }, { kind: 'retry', message: 'down' });
        const result = await kit.scrobbler.flush();
        expect(result).toMatchObject({ sent: 100, failed: 50 });
        expect(await kit.outbox.count()).toBe(50);
    });

    it('submit pending ignores the backoff', async () => {
        kit.client.answers.push({ kind: 'retry', message: 'offline' });
        await kit.scrobbler.listened(song('One'), 150_000);
        expect((await kit.scrobbler.flush()).sent).toBe(0);
        expect((await kit.scrobbler.flush({ force: true })).sent).toBe(1);
    });

    it('drops only the listen ListenBrainz refuses and sends the rest', async () => {
        kit.client.rejectTitles.add('Bad');
        for (const title of ['One', 'Bad', 'Two']) {
            await kit.outbox.enqueue(await listenFor(0, title));
        }
        const result = await kit.scrobbler.flush();
        expect(kit.client.submitted.flat().map((listen) => listen.trackName)).toEqual(['One', 'Two']);
        expect(result).toMatchObject({ sent: 2, dropped: 1 });
        expect(await kit.outbox.count()).toBe(0);
    });

    it('keeps everything and says so when the token is rejected', async () => {
        kit.client.answers.push({ kind: 'invalid-token' });
        await kit.scrobbler.listened(song('One'), 150_000);
        expect(await kit.outbox.count()).toBe(1);
        expect(kit.state.status).toMatchObject({ lastError: 'ListenBrainz rejected the token', pending: 1 });
    });

    it('joins a flush that is already running', async () => {
        await kit.outbox.enqueue(await listenFor(0));
        const [first, second] = await Promise.all([kit.scrobbler.flush(), kit.scrobbler.flush()]);
        expect(first).toBe(second);
        expect(kit.client.submitted).toHaveLength(1);
    });
});

import { listenOf } from './listen';
async function listenFor(index: number, title = `Song ${index}`) {
    return listenOf(track('tidal', title, 'Band'), 1_600_000_000_000 + index * 1000);
}
