import type { QualityInfo } from '~/core/model/types';

const CODEC_NAMES: Record<string, string> = { flac: 'FLAC', alac: 'ALAC', aac: 'AAC', mp3: 'MP3', opus: 'Opus', vorbis: 'Vorbis', wav: 'WAV' };

function kilohertz(hertz: number) {
    return String(Math.round(hertz / 100) / 10).replace(/\.0$/, '');
}

/** `FLAC 24/96`, `AAC 256`, `Opus 160`, `Atmos`: the text of the quality pill, or nothing when the source says nothing. */
export function qualityLabel(quality?: QualityInfo) {
    if (!quality) {
        return undefined;
    }
    if (quality.tier === 'atmos') {
        return 'Atmos';
    }
    const codec = quality.codec ? (CODEC_NAMES[quality.codec.toLowerCase()] ?? quality.codec.toUpperCase()) : undefined;
    if (codec && quality.bitDepth && quality.sampleRateHz) {
        return `${codec} ${quality.bitDepth}/${kilohertz(quality.sampleRateHz)}`;
    }
    if (codec && quality.bitrateKbps) {
        return `${codec} ${quality.bitrateKbps}`;
    }
    return quality.tier ? quality.tier.charAt(0).toUpperCase() + quality.tier.slice(1) : codec;
}

export function formatDuration(durationMs: number) {
    const totalSeconds = Math.max(0, Math.floor(durationMs / 1000));
    const [hours, minutes, seconds] = [Math.floor(totalSeconds / 3600), Math.floor((totalSeconds % 3600) / 60), totalSeconds % 60];
    const pair = (value: number) => String(value).padStart(2, '0');
    return hours ? `${hours}:${pair(minutes)}:${pair(seconds)}` : `${minutes}:${pair(seconds)}`;
}
