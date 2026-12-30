export function readClipboardText(): string | undefined {
    return UIPasteboard.generalPasteboard.string || undefined;
}
