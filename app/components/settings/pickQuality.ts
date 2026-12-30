import { showBottomSheet } from '@nativescript-community/ui-bottomsheet/svelte5';
import { get } from 'svelte/store';
import type { AudioTier } from '~/core/model/types';
import { tierAllowed } from '~/core/tidal/account';
import { ignoreSubscriptionLimits, tidalHighestTier } from '~/services/tidal/tidalSettings';
import { type StreamingSource, SOURCE_NAMES, optionOf, qualityOptions } from '~/core/settings/audio';

/** The picker of a quality ceiling; resolves to the chosen tier, or undefined when the sheet is dismissed. */
export async function pickQuality(source: StreamingSource, title: string, current: AudioTier): Promise<AudioTier | undefined> {
    const OptionSheet = (await import('./OptionSheet.svelte')).default;
    // Tidal: a tier above the subscription is not offered, unless "Ignore subscription limits" is on
    const tiers = qualityOptions(source).filter((option) => source !== 'tidal' || tierAllowed(option.tier, get(tidalHighestTier) || undefined, get(ignoreSubscriptionLimits)));
    const chosen = await showBottomSheet<string | undefined>({
        view: OptionSheet,
        props: { title: `${SOURCE_NAMES[source]} · ${title}`, options: tiers.map((option) => ({ value: option.tier, label: option.label, detail: option.detail })), selected: optionOf(source, current).tier },
        detents: [{ fraction: 0.46 }],
        dismissOnDraggingDownSheet: true
    });
    return tiers.find((option) => option.tier === chosen)?.tier;
}
