import { Utils } from '@nativescript/core';

export function readClipboardText(): string | undefined {
    const manager = Utils.android.getApplicationContext().getSystemService(android.content.Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager;
    const text = manager.getPrimaryClip()?.getItemAt(0)?.coerceToText(Utils.android.getApplicationContext());
    return text ? text.toString() : undefined;
}
