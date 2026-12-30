import type { Label } from '@nativescript-community/ui-label';
import type { LineSpan } from '~/core/lyrics/lineView';

/** Draws coloured spans in a label as a native attributed string (no FormattedString element: it breaks in recycled collection cells). */
export function setLineSpans(label: Label, spans: LineSpan[]): void;
