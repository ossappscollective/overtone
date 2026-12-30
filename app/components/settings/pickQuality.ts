import { showBottomSheet } from '@nativescript-community/ui-bottomsheet/svelte5';
import type { AudioTier } from '~/core/model/types';
import { type StreamingSource, SOURCE_NAMES, optionOf, qualityOptions } from '~/core/settings/audio';

/** The picker of a quality ceiling; resolves to the chosen tier, or undefined when the sheet is dismissed. */
export async function pickQuality(source: StreamingSource, title: string, current: AudioTier): Promise<AudioTier | undefined> {
    const OptionSheet = (await import('./OptionSheet.svelte')).default;
    const tiers = qualityOptions(source);
    const chosen = await showBottomSheet<string | undefined>({
        view: OptionSheet,
        props: { title: `${SOURCE_NAMES[source]} · ${title}`, options: tiers.map((option) => ({ value: option.tier, label: option.label, detail: option.detail })), selected: optionOf(source, current).tier },
        detents: [{ fraction: 0.46 }],
        dismissOnDraggingDownSheet: true
    });
    return tiers.find((option) => option.tier === chosen)?.tier;
}
