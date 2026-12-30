/** The `videoquality` of Tidal's `videos/{id}/playbackinfo`: the ceiling of the HLS variants in the master playlist. */
export type VideoQuality = 'LOW' | 'MEDIUM' | 'HIGH';

export const DEFAULT_VIDEO_QUALITY: VideoQuality = 'HIGH';

export interface VideoQualityOption {
    value: VideoQuality;
    label: string;
    detail: string;
}

/** Best first. */
export const VIDEO_QUALITIES: readonly VideoQualityOption[] = [
    { value: 'HIGH', label: 'High', detail: 'Sharpest, up to 1080p' },
    { value: 'MEDIUM', label: 'Medium', detail: 'Balanced' },
    { value: 'LOW', label: 'Low', detail: 'Smallest, for a mobile network' }
];

export function parseVideoQuality(raw: string): VideoQuality {
    return VIDEO_QUALITIES.find((option) => option.value === raw)?.value ?? DEFAULT_VIDEO_QUALITY;
}

export function videoQualityLabel(quality: VideoQuality): string {
    return VIDEO_QUALITIES.find((option) => option.value === quality)?.label ?? quality;
}
