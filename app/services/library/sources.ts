import { get } from 'svelte/store';
import type { SourceId } from '~/core/model/types';
import { disabledSources, sourceOrder } from '../settings';
import { enabledOrder, moveSource as move } from '~/core/library/sourceOrder';

/** The drag handle of Settings > Sources: the source at `from` ends at `to`, and the new order is saved. */
export function moveSource(from: number, to: number) {
    sourceOrder.update((order) => move(order, from, to));
}

export function setSourceEnabled(source: SourceId, enabled: boolean) {
    disabledSources.update((disabled) => (enabled ? disabled.filter((id) => id !== source) : [...new Set([...disabled, source])]));
}

/** In playback order, without the switched-off ones. */
export function enabledSources(): SourceId[] {
    return enabledOrder(get(sourceOrder), get(disabledSources));
}
