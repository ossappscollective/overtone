import { SOURCE_LABEL } from '~/core/library/availability';
import type { SourceId, Track } from '~/core/model/types';
import { qualityLabel } from '~/core/ui/quality';
import { type PriorityConfig, sortRefs } from '~/core/unify/priority';

export interface PlayFromOption {
    source: SourceId;
    name: string;
    /** `preferred` plays first, `fallback` plays when it fails, `unavailable` failed before, `missing` has no copy of the track. */
    state: 'preferred' | 'fallback' | 'unavailable' | 'missing';
    detail: string;
    /** What the row offers when the track is not there. */
    action?: 'download';
}

/** The rows of the "Play from" sheet: one per enabled source, in priority order. */
export function playFromOptions(track: Track, config: PriorityConfig, canDownload: boolean): PlayFromOption[] {
    const sorted = sortRefs(track.refs, config);
    const preferred = sorted.find((ref) => ref.available !== false);
    return config.order.map((source) => {
        const name = SOURCE_LABEL[source];
        const ref = sorted.find((candidate) => candidate.source === source);
        if (!ref) {
            return { source, name, state: 'missing', detail: source === 'local' ? 'Not on this device' : `Not on ${name}`, ...(source === 'local' && canDownload ? { action: 'download' as const } : {}) };
        }
        if (ref.available === false) {
            return { source, name, state: 'unavailable', detail: `Not available on ${name}` };
        }
        const quality = qualityLabel(ref.quality);
        const lead = quality ? `${quality} · ` : '';
        return ref === preferred ? { source, name, state: 'preferred', detail: `${lead}plays first` } : { source, name, state: 'fallback', detail: `${lead}used if ${preferred ? SOURCE_LABEL[preferred.source] : 'the first source'} fails` };
    });
}

/** The track as the "Play from" sheet plays it: only the chosen source, and a past failure forgotten so it is tried again. */
export function onlyFrom(track: Track, source: SourceId): Track {
    return { ...track, pinnedSource: source, refs: track.refs.filter((ref) => ref.source === source).map(({ available, ...ref }) => ref) };
}
