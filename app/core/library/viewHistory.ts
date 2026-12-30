import type { Album, Artist, Entity, Playlist } from '../model/types';

/** Pages that can be opened again from their entity: songs play, they have no page. */
export type ViewedEntity = Album | Artist | Playlist;

export const VIEW_HISTORY_LIMIT = 50;

const isViewed = (entity: Entity): entity is ViewedEntity => entity.kind !== 'track';

function sameThing(first: ViewedEntity, second: ViewedEntity): boolean {
    if (first.kind !== second.kind) {
        return false;
    }
    if (first.key && first.key === second.key) {
        return true;
    }
    return first.refs.some((ref) => second.refs.some((other) => other.source === ref.source && other.id === ref.id));
}

/** The history with `entity` on top (a page opened again moves up) and at most `limit` entries. */
export function recordView(history: readonly ViewedEntity[], entity: ViewedEntity, limit = VIEW_HISTORY_LIMIT): ViewedEntity[] {
    return [entity, ...history.filter((entry) => !sameThing(entry, entity))].slice(0, limit);
}

/** What was saved by `JSON.stringify(history)`, tolerant: a corrupt or foreign value gives an empty list, bad entries are dropped. */
export function parseViewHistory(raw: string): ViewedEntity[] {
    try {
        const value: unknown = JSON.parse(raw);
        if (!Array.isArray(value)) {
            return [];
        }
        return value.filter((entry): entry is ViewedEntity => isEntity(entry) && isViewed(entry) && entry.refs.length > 0).slice(0, VIEW_HISTORY_LIMIT);
    } catch {
        return [];
    }
}

function isEntity(value: unknown): value is Entity {
    return typeof value === 'object' && value !== null && 'kind' in value && 'refs' in value && Array.isArray(value.refs);
}
