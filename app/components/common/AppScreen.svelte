<script lang="ts">
    import type { MenuItem } from '@nativescript-community/ui-menu';
    import type { Snippet } from 'svelte';
    import { playerState } from '~/services/app';
    import { isIOS } from '~/utils/platform';
    import { windowInset } from '~/variables';
    import MiniPlayer from '../player/MiniPlayer.svelte';
    import HeroBar from './HeroBar.svelte';
    import PageHeader from './PageHeader.svelte';

    // A pushed screen: the native `<appPage>` with its `<appBar>` and the content in one grid. The bar owns the top inset (the status bar), the grid keeps the sides and the bottom
    // (`windowInset` is zero on iOS). `rows` is the grid of the content, `*` by default; `bottom` false lets a list draw under the gesture area (see safeArea.ts).
    // What else is given (onnavigatedTo, backgroundColor...) goes to the page.
    interface Props {
        title: string;
        onBack: () => void;
        subtitle?: string;
        backgroundColor?: string;
        rows?: string;
        bottom?: boolean;
        modal?: boolean;
        large?: boolean;
        /** A page with a hero: no native bar, a transparent `HeroBar` over the content that fills with the page colour and shows `title` once `scrollOffset` (dp of the list) has scrolled `heroHeight` under the bar. */
        hero?: boolean;
        scrollOffset?: number;
        heroHeight?: number;
        /** Pins the mini player to the bottom of the page. A large bar makes the content taller than the screen while it is expanded, so a row of the content would be off screen: it goes in the page overlay. */
        miniPlayer?: boolean;
        /** The "..." menu of the hero bar. */
        menu?: () => MenuItem[];
        /** `<appBarItem>`s at the end of the bar. */
        actions?: Snippet;
        children: Snippet;
        [key: string]: any;
    }
    const { actions, backgroundColor, bottom = true, children, hero = false, heroHeight = 200, large = false, menu = undefined, miniPlayer = false, modal = false, onBack, rows = '*', scrollOffset = 0, subtitle, title, ...page }: Props = $props();
    // the mini player pill (64) and its bottom margin (8)
    const contentBottom = $derived((bottom ? $windowInset.bottom : 0) + (miniPlayer && !isIOS && $playerState.track ? 72 : 0));
</script>

<appPage actionBarHidden={hero ? true : undefined} class="mpScreen" {backgroundColor} iosOverflowSafeArea={hero ? true : undefined} {...page}>
    {#if hero}
        <gridlayout iosOverflowSafeArea={true}>
            <gridlayout iosOverflowSafeArea={true} paddingBottom={bottom ? $windowInset.bottom : 0} paddingLeft={$windowInset.left} paddingRight={$windowInset.right} {rows}>
                {@render children()}
            </gridlayout>
            <HeroBar {heroHeight} {menu} {onBack} {scrollOffset} {title} />
        </gridlayout>
    {:else}
        <PageHeader {actions} {backgroundColor} {large} {modal} {onBack} {subtitle} {title} />
        <gridlayout paddingBottom={contentBottom} paddingLeft={$windowInset.left} paddingRight={$windowInset.right} {rows}>
            {@render children()}
        </gridlayout>
        {#if miniPlayer && !isIOS}
            <appPageOverlay>
                <gridlayout paddingBottom={$windowInset.bottom} verticalAlignment="bottom"><MiniPlayer /></gridlayout>
            </appPageOverlay>
        {/if}
    {/if}
</appPage>
