import type { SqlPort } from '../db/sqlPort';
import type { QueueContext } from '../player/PlayerController';
import type { QueueSnapshot } from './PlayQueue';

export interface SavedQueue {
    snapshot: QueueSnapshot;
    positionMs: number;
    context?: QueueContext;
}

const REPEATS = ['off', 'all', 'one'];

function parse(text: string, positionMs: number): SavedQueue | undefined {
    try {
        const stored: unknown = JSON.parse(text);
        if (typeof stored !== 'object' || stored === null) {
            return undefined;
        }
        const { items, index, shuffle, repeat, context, autoplay } = stored as Partial<QueueSnapshot & { context: QueueContext }>;
        const readable = Array.isArray(items) && items.length > 0 && items.every((item) => item?.kind === 'track' && typeof item.title === 'string' && Array.isArray(item.refs));
        if (!readable || typeof index !== 'number' || index < 0 || index >= items.length) {
            return undefined;
        }
        return { snapshot: { items, index, shuffle: shuffle === true, repeat: repeat && REPEATS.includes(repeat) ? repeat : 'off', ...(Array.isArray(autoplay) ? { autoplay: autoplay.filter((position) => Number.isInteger(position)) } : {}) }, positionMs, context: context?.title ? context : undefined };
    } catch {
        return undefined;
    }
}

/** `queue_state`: the one row that lets the app start with the queue it was closed with (paused, at the same second). Tracks only, never a stream url. */
export class QueueStateStore {
    constructor(
        private readonly port: SqlPort,
        private readonly now: () => number = Date.now
    ) {}

    /** An empty queue removes the row. */
    async save({ snapshot, positionMs, context }: SavedQueue): Promise<void> {
        if (!snapshot.items.length) {
            await this.port.run('DELETE FROM queue_state');
            return;
        }
        await this.port.run('INSERT OR REPLACE INTO queue_state (id, json, position_ms, updated_at) VALUES (1, ?, ?, ?)', [JSON.stringify({ ...snapshot, context }), Math.max(0, Math.round(positionMs)), this.now()]);
    }

    async load(): Promise<SavedQueue | undefined> {
        const row = await this.port.get('SELECT json, position_ms FROM queue_state WHERE id = 1');
        return row ? parse(String(row.json), Number(row.position_ms)) : undefined;
    }
}
