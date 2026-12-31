<script lang="ts">
    import { View } from '@nativescript/core';
    import { DESIGN, raise, unraise } from '~/helpers/raise';
    import { tokenColors } from '~/helpers/tokens';
    import { playerState } from '~/services/app';
    import MiniPlayer from './MiniPlayer.svelte';
    import { miniPlayerHidden, tabsShown } from './miniPlayerState';

    // iOS only: the glass capsule of the design, once for the whole navigation (a page leaves a row of `MiniPlayer` for it). The root layout ends at the safe area: the tab bar is a capsule 62 high,
    // 19 above the screen edge, so the capsule rests 10 above it, 58 above the safe area, on the tabs.
    const TAB_BAR_CLEARANCE = 58;
    const GAP = 8;
    const shown = $derived(!!$playerState.track && !$miniPlayerHidden);
    const bottom = $derived($tabsShown ? TAB_BAR_CLEARANCE : GAP);
</script>

{#if shown}
    <gridlayout height={58} margin={`0 16 ${bottom} 16`} verticalAlignment="bottom">
        <uisurface onlayoutChanged={(event) => event.object instanceof View && raise(event.object, DESIGN)} onunloaded={(event) => event.object instanceof View && unraise(event.object)} interactive={false} tint={$tokenColors.chrome}>
            <MiniPlayer overlay={true} />
        </uisurface>
    </gridlayout>
{/if}
