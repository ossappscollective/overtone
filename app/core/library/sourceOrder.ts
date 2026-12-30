import { SOURCE_IDS, type SourceId } from '../model/types';

/** Moves the source at `from` so it ends at `to` (the drag handle of Settings > Sources). Returns the same order for a move that does nothing or points outside the list. */
export function moveSource(order: readonly SourceId[], from: number, to: number): SourceId[] {
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= order.length || to >= order.length || from === to) {
        return [...order];
    }
    const result = [...order];
    const [moved] = result.splice(from, 1);
    result.splice(to, 0, moved);
    return result;
}

/** A stored order that lost or gained a source (an upgrade, a hand edit): known sources keep their place, missing ones go last, unknown ones and repeats go away. */
export function normalizeOrder(stored: readonly unknown[]): SourceId[] {
    const known = stored.filter((value): value is SourceId => SOURCE_IDS.some((source) => source === value));
    return [...new Set([...known, ...SOURCE_IDS])];
}

/** The order playback and search use: the full order without the sources the user switched off. */
export function enabledOrder(order: readonly SourceId[], disabled: readonly SourceId[]): SourceId[] {
    return order.filter((source) => !disabled.includes(source));
}
