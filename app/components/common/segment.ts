/** Where a row sits in its group: Android draws a group as tonal segments (outer corners 24, inner 8), iOS draws flat rows. */
export type Segment = 'first' | 'middle' | 'last' | 'only';

export function segmentOf(index: number, count: number): Segment {
    if (count <= 1) {
        return 'only';
    }
    return index === 0 ? 'first' : index === count - 1 ? 'last' : 'middle';
}

const SEGMENT_CLASS: Record<Segment, string> = { first: 'mpSegmentFirst', middle: 'mpSegmentMiddle', last: 'mpSegmentLast', only: 'mpSegmentOnly' };

/** Css classes of a row inside a group; empty when the row stands alone. */
export function segmentClass(segment?: Segment) {
    return segment ? `mpSegment ${SEGMENT_CLASS[segment]}` : '';
}
