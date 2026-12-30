import { createNativeAttributedString } from '@nativescript-community/text';
import type { Label } from '@nativescript-community/ui-label';
import { Color } from '@nativescript/core';
import type { LineSpan } from '~/core/lyrics/lineView';

export function setLineSpans(label: Label, spans: LineSpan[]) {
    const textView = label.nativeTextViewProtected;
    if (!textView) {
        return;
    }
    textView.attributedText = createNativeAttributedString({ spans: spans.map((span) => ({ text: span.text, color: new Color(span.color) })) }, undefined, label);
}
