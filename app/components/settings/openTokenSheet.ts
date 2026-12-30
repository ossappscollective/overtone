import { showBottomSheet } from '@nativescript-community/ui-bottomsheet/svelte5';

export interface TokenField {
    key: string;
    label: string;
    placeholder?: string;
    /** Masked, with the eye toggle and the Paste pill. */
    secret?: boolean;
    keyboardType?: 'url' | 'email' | 'number';
    /** The format hint under the field. */
    hint?: string;
    /** Saving needs it filled. */
    required?: boolean;
    initial?: string;
}

export interface TokenSheetOptions {
    title: string;
    icon: string;
    description: string;
    sourceName: string;
    helpUrl?: string;
    fields: TokenField[];
    validate: (values: Record<string, string>) => Promise<{ ok: true } | { ok: false; message: string }>;
}

/** The token sheet (docs/design/SCREENS.md, "Text input in Settings"): resolves true once the values were checked and stored, false when the user cancelled. */
export async function openTokenSheet(options: TokenSheetOptions): Promise<boolean> {
    try {
        const view = (await import('./TokenSheet.svelte')).default;
        const saved = await showBottomSheet<boolean | undefined>({ view, props: options, detents: [{ fraction: 0.92 }], dismissOnDraggingDownSheet: true });
        return saved === true;
    } catch (error) {
        console.error('token sheet failed', error?.message ?? error, error?.stack);
        return false;
    }
}
