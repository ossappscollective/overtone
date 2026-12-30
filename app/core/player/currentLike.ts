import type { Track } from '../model/types';

export interface PlayingTrackSource {
    subscribe(listener: (state: { track?: Track }) => void): () => void;
    readonly current: { track?: Track };
}

export interface LikePort {
    isLiked(track: Track): Promise<boolean>;
    /** Resolves with the new state: true = liked. */
    toggle(track: Track): Promise<boolean>;
}

/**
 * Whether the track that plays is liked, as a store: the heart of Now playing and the like button of the notification and the lock screen read it, and a like from either shows in both.
 */
export function createCurrentLike(source: PlayingTrackSource, likes: LikePort) {
    const listeners = new Set<(liked: boolean) => void>();
    let liked = false;
    let watched: Track | undefined;

    const set = (next: boolean) => {
        if (next === liked) {
            return;
        }
        liked = next;
        for (const listener of [...listeners]) {
            listener(liked);
        }
    };

    source.subscribe(({ track }) => {
        if (track === watched) {
            return;
        }
        watched = track;
        set(false);
        if (track) {
            likes
                .isLiked(track)
                .then((state) => track === watched && set(state))
                .catch(() => undefined);
        }
    });

    return {
        get value() {
            return liked;
        },
        subscribe(listener: (liked: boolean) => void): () => void {
            listeners.add(listener);
            listener(liked);
            return () => listeners.delete(listener);
        },
        /** Flips at once, then takes what the store answers; a failure puts the heart back. */
        async toggle(): Promise<void> {
            const track = source.current.track;
            if (!track) {
                return;
            }
            set(!liked);
            try {
                const state = await likes.toggle(track);
                if (track === watched) {
                    set(state);
                }
            } catch (error) {
                console.error('toggle like', error);
                if (track === watched) {
                    set(!liked);
                }
            }
        }
    };
}
