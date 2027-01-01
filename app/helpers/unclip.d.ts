import type { View } from '@nativescript/core';

/** iOS: a list cell does not clip what falls outside it. Android: nothing. */
export function unclip(view: View): void;
