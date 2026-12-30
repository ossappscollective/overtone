/** `2 h 51 min`, `48 min`: the length of an album or a playlist. Empty when there is none. */
export function longDuration(durationMs: number): string {
    if (durationMs <= 0) {
        return '';
    }
    const minutes = Math.max(1, Math.round(durationMs / 60_000));
    return minutes >= 60 ? `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min` : `${minutes} min`;
}
