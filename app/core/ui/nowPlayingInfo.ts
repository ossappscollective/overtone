import { SOURCE_LABEL } from '../library/availability';
import type { DownloadItem } from '../download/DownloadManager';
import type { SourceId, Track } from '../model/types';
import type { ResolveAttempt } from '../unify/playback';

/** One line under the source line when the track plays from a fallback: why the source before it was skipped. */
export function fallbackCaption(skipped: readonly ResolveAttempt[]): string | undefined {
    const first = skipped[0];
    if (!first) {
        return undefined;
    }
    const name = SOURCE_LABEL[first.ref.source];
    switch (first.error.reason) {
        case 'region':
            return `Not available in your region on ${name}`;
        case 'unavailable':
            return `Not available on ${name}`;
        case 'login-required':
            return `Sign in to ${name} to play this`;
        default:
            return `${name} could not play this`;
    }
}

/** The source that would take over if `playing` failed: another enabled source that has the track and did not already fail. */
export function backupSource(track: Track, playing: SourceId, enabled: readonly SourceId[]): SourceId | undefined {
    return track.refs.find((ref) => ref.source !== playing && ref.available !== false && enabled.includes(ref.source))?.source;
}

export type TrackDownloadState = 'none' | 'queued' | 'running' | 'done' | 'failed';

/** What the download button of Now playing shows: the job of any source ref of the track. A finished one wins over a running one. */
export function trackDownloadState(items: readonly DownloadItem[], track: Track): { state: TrackDownloadState; progress: number } {
    const jobs = items.filter((item) => item.status !== 'cancelled' && track.refs.some((ref) => ref.source === item.source && ref.id === item.sourceId));
    const job = jobs.find((item) => item.status === 'done') ?? jobs[0];
    return job ? { state: job.status === 'cancelled' ? 'none' : job.status, progress: job.progress } : { state: 'none', progress: 0 };
}
