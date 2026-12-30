import type { AudioTier } from '../model/types';

export type StreamingSource = 'tidal' | 'youtube';
export type NetworkKind = 'wifi' | 'mobile';
export type Normalisation = 'off' | 'track' | 'album';

export const NORMALISATIONS: readonly { id: Normalisation; label: string }[] = [
    { id: 'off', label: 'Off' },
    { id: 'track', label: 'Track' },
    { id: 'album', label: 'Album' }
];

export type StreamQuality = Record<StreamingSource, Record<NetworkKind, AudioTier>>;

export const DEFAULT_STREAM_QUALITY: StreamQuality = {
    tidal: { wifi: 'max', mobile: 'medium' },
    youtube: { wifi: 'high', mobile: 'medium' }
};

export interface QualityOption {
    tier: AudioTier;
    label: string;
    detail: string;
}

/** What each ceiling means for a source: Tidal's tiers are its own formats, YouTube's are bitrate ceilings (see `TIER_BITRATE_CEILING`). */
const OPTIONS: Record<StreamingSource, readonly QualityOption[]> = {
    tidal: [
        { tier: 'max', label: 'Max', detail: 'FLAC up to 24/192' },
        { tier: 'high', label: 'High', detail: 'FLAC 16/44.1' },
        { tier: 'medium', label: 'Standard', detail: 'AAC 320' },
        { tier: 'low', label: 'Low', detail: 'AAC 96' }
    ],
    youtube: [
        { tier: 'high', label: 'Best', detail: 'Opus 160' },
        { tier: 'medium', label: 'Standard', detail: 'AAC 128' },
        { tier: 'low', label: 'Low', detail: 'Opus 50' }
    ]
};

export const SOURCE_NAMES: Record<StreamingSource, string> = { tidal: 'Tidal', youtube: 'YouTube Music' };

export function qualityOptions(source: StreamingSource): readonly QualityOption[] {
    return OPTIONS[source];
}

/** The option a stored tier shows as; a tier the source does not offer shows as the closest one below it. */
export function optionOf(source: StreamingSource, tier: AudioTier): QualityOption {
    const options = OPTIONS[source];
    return options.find((option) => option.tier === tier) ?? options.find((option) => rank(option.tier) <= rank(tier)) ?? options[options.length - 1];
}

const ORDER: readonly AudioTier[] = ['low', 'medium', 'high', 'max', 'atmos'];
const rank = (tier: AudioTier) => ORDER.indexOf(tier);

export function tierFor(quality: StreamQuality, source: StreamingSource, network: NetworkKind): AudioTier {
    return quality[source][network];
}

/** A stored value that is not a complete choice (first launch, an older build) falls back to the defaults. */
export function parseStreamQuality(text: string | undefined): StreamQuality {
    try {
        const stored: unknown = text ? JSON.parse(text) : undefined;
        const read = (source: StreamingSource, network: NetworkKind): AudioTier => {
            const value = typeof stored === 'object' && stored !== null ? (stored as Partial<Record<StreamingSource, Partial<Record<NetworkKind, unknown>>>>)[source]?.[network] : undefined;
            return OPTIONS[source].some((option) => option.tier === value) ? (value as AudioTier) : DEFAULT_STREAM_QUALITY[source][network];
        };
        return { tidal: { wifi: read('tidal', 'wifi'), mobile: read('tidal', 'mobile') }, youtube: { wifi: read('youtube', 'wifi'), mobile: read('youtube', 'mobile') } };
    } catch {
        return DEFAULT_STREAM_QUALITY;
    }
}

export function withTier(quality: StreamQuality, source: StreamingSource, network: NetworkKind, tier: AudioTier): StreamQuality {
    return { ...quality, [source]: { ...quality[source], [network]: tier } };
}

export const CROSSFADE_MAX_SECONDS = 12;

export function clampCrossfade(seconds: number): number {
    return Number.isFinite(seconds) ? Math.min(CROSSFADE_MAX_SECONDS, Math.max(0, Math.round(seconds))) : 0;
}

export function crossfadeLabel(seconds: number): string {
    return seconds <= 0 ? 'Off' : `${seconds} s`;
}
/** The ReplayGain (dB, 0 or below) to apply to a stream: what its source reported for the track or the album, or none when normalisation is off. A player cannot amplify, so a positive gain is not used. */
export function replayGainFor(mode: Normalisation, gains: { gain?: number; albumGain?: number }): number {
    if (mode === 'off') {
        return 0;
    }
    const gain = mode === 'album' ? (gains.albumGain ?? gains.gain) : gains.gain;
    return gain !== undefined && Number.isFinite(gain) && gain < 0 ? gain : 0;
}
