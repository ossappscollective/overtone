import { showBottomSheet } from '@nativescript-community/ui-bottomsheet/svelte5';

export interface PickOption<Value extends string> {
    value: Value;
    label: string;
    detail?: string;
}

/** A choice in a bottom sheet; resolves to the chosen value, or undefined when the sheet is dismissed. */
export async function pickOption<Value extends string>(title: string, options: readonly PickOption<Value>[], selected: Value): Promise<Value | undefined> {
    const OptionSheet = (await import('./OptionSheet.svelte')).default;
    const chosen = await showBottomSheet<string | undefined>({ view: OptionSheet, props: { title, options, selected }, detents: [{ fraction: Math.min(0.7, 0.2 + options.length * 0.1) }], dismissOnDraggingDownSheet: true });
    return options.find((option) => option.value === chosen)?.value;
}
