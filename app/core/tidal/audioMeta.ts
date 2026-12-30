import type { AudioMeta } from '../model/types';

const MAJOR: Record<string, string> = { C: '8B', G: '9B', D: '10B', A: '11B', E: '12B', B: '1B', 'F#': '2B', 'C#': '3B', 'G#': '4B', 'D#': '5B', 'A#': '6B', F: '7B' };
const MINOR: Record<string, string> = { A: '8A', E: '9A', B: '10A', 'F#': '11A', 'C#': '12A', 'G#': '1A', 'D#': '2A', 'A#': '3A', F: '4A', C: '5A', G: '6A', D: '7A' };
const SHARP_OF_FLAT: Record<string, string> = { DB: 'C#', EB: 'D#', GB: 'F#', AB: 'G#', BB: 'A#', CB: 'B', FB: 'E' };

const normalize = (key: string) => {
    const upper = key.trim().toUpperCase();
    return SHARP_OF_FLAT[upper] ?? upper;
};

/** The key on the Camelot wheel (`8A`), or `-` when Tidal does not say. */
export function camelotKey(key: string | undefined, scale: string | undefined): string {
    if (!key) {
        return '-';
    }
    const table = scale?.toUpperCase() === 'MAJOR' ? MAJOR : scale?.toUpperCase() === 'MINOR' ? MINOR : undefined;
    return table?.[normalize(key)] ?? '-';
}

/** The key as the Display setting wants it: Camelot (`8A`) or the musical name (`Am`, `F♯`). */
export function keyLabel(key: string | undefined, scale: string | undefined, alphanumeric: boolean): string {
    if (alphanumeric || !key?.trim()) {
        return camelotKey(key, scale);
    }
    const trimmed = key.trim();
    const name = trimmed.slice(0, 1).toUpperCase() + trimmed.slice(1).replace('#', '♯').replace(/^(.)b$/i, '$1♭').replace(/b$/, '♭');
    return scale?.toUpperCase() === 'MINOR' ? `${name}m` : name;
}

/** The "124 BPM · 8A" fragment of a track line; empty when Tidal knows nothing. */
export function audioMetaLine(meta: AudioMeta | undefined, alphanumeric: boolean): string {
    if (!meta) {
        return '';
    }
    const key = meta.key ? keyLabel(meta.key, meta.keyScale, alphanumeric) : '';
    return [meta.bpm ? `${meta.bpm} BPM` : '', key === '-' ? '' : key].filter(Boolean).join(' · ');
}
