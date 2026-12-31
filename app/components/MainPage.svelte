<script lang="ts">
    import { Color } from '@nativescript/core';
    import type { Component } from 'svelte';
    import { tokenColors } from '~/helpers/tokens';
    import { selectedTab } from '~/services/tabs';
    import { windowInset } from '~/variables';
    import HomePage from './HomePage.svelte';
    import LibraryPage from './LibraryPage.svelte';
    import MiniPlayer from './player/MiniPlayer.svelte';
    import SearchPage from './SearchPage.svelte';
    import SettingsPage from './SettingsPage.svelte';
    import { showWelcomeOnFirstLaunch } from './settings/welcome';

    const selected = $derived($selectedTab);
    showWelcomeOnFirstLaunch();
    let navigationView = $state.raw<{ nativeView?: { mTabsBar?: { setItemActiveIndicatorColor(colors: android.content.res.ColorStateList): void }; tabStrip?: { items?: unknown[] }; updateItem?(item: unknown): void } }>();

    // The fill and the regular face of a Phosphor glyph share one codepoint, so a tab only changes its css class: the bar draws the icon when its source changes, never for that.
    $effect(() => {
        void selected;
        const bar = __ANDROID__ ? navigationView?.nativeView : undefined;
        bar?.tabStrip?.items?.forEach((item) => bar.updateItem?.(item));
    });

    // The pill behind the selected icon takes the activity theme colour, read when the bar is created: it stays stale after a light/dark switch, so it is set from the tokens.
    // The tab items are restyled (and their views rebuilt) a little after the theme changed, a switch under an open sheet even later: it is set again then.
    $effect(() => {
        const color = new Color($tokenColors.tint).android;
        const apply = () => {
            const bar = __ANDROID__ ? navigationView?.nativeView?.mTabsBar : undefined;
            bar?.setItemActiveIndicatorColor(android.content.res.ColorStateList.valueOf(color));
        };
        apply();
        const timers = [300, 1000].map((delay) => setTimeout(apply, delay));
        return () => timers.forEach(clearTimeout);
    });
    DEV_LOG && windowInset.subscribe((inset) => console.log('windowInset', JSON.stringify(inset)));
</script>

<!-- title / iconSource are props because the tab strip only reads the core Label and Image as children, not ui-label and ui-image.
     Android icons are Phosphor glyphs drawn to a bitmap by the tab strip (it cannot decode vector drawables): `.mpTabIcon` sizes it to the 24dp the bar draws, so it is never
     scaled up. The selected tab uses the fill face, the others the regular one.
     The Android bar adds no system bar inset itself: a row of the bar colour under it holds the bottom one, so the bar reads as docked under the gesture area. -->
{#snippet tabBody(Content: Component<Record<string, never>>)}
    <gridlayout rows="*,auto">
        <Content />
        {#if __ANDROID__}
            <gridlayout row={1}><MiniPlayer /></gridlayout>
        {/if}
    </gridlayout>
{/snippet}

{#snippet navigation()}
    <uibottomnavigation bind:this={navigationView} minimizeBehavior="onScrollDown" onselectedIndexChanged={(event) => selectedTab.set(event.newIndex ?? 0)} selectedIndex={selected}>
        <uitabstrip class="mpTabStrip">
            <uitabstripitem iconClass={selected === 0 ? 'mpTabIcon mpTabIconFill' : 'mpTabIcon'} iconSource={__IOS__ ? 'sys://house' : selected === 0 ? 'font://ph-fill-house' : 'font://ph-house'} title="Home" />
            <uitabstripitem iconClass={selected === 1 ? 'mpTabIcon mpTabIconFill' : 'mpTabIcon'} iconSource={__IOS__ ? 'sys://magnifyingglass' : selected === 1 ? 'font://ph-fill-magnifying-glass' : 'font://ph-magnifying-glass'} title="Search" />
            <uitabstripitem iconClass={selected === 2 ? 'mpTabIcon mpTabIconFill' : 'mpTabIcon'} iconSource={__IOS__ ? 'sys://music.note.list' : selected === 2 ? 'font://ph-fill-books' : 'font://ph-books'} title="Library" />
            <uitabstripitem iconClass={selected === 3 ? 'mpTabIcon mpTabIconFill' : 'mpTabIcon'} iconSource={__IOS__ ? 'sys://gearshape' : selected === 3 ? 'font://ph-fill-gear-six' : 'font://ph-gear-six'} title="Settings" />
        </uitabstrip>
        <!-- Android has no bottom accessory: the mini player is the last row of each tab, right above the navigation bar -->
        <uitabcontentitem>{@render tabBody(HomePage)}</uitabcontentitem>
        <uitabcontentitem>{@render tabBody(SearchPage)}</uitabcontentitem>
        <uitabcontentitem>{@render tabBody(LibraryPage)}</uitabcontentitem>
        <uitabcontentitem>{@render tabBody(SettingsPage)}</uitabcontentitem>
        <uibottomaccessory>
            <MiniPlayer />
        </uibottomaccessory>
    </uibottomnavigation>
{/snippet}

<page actionBarHidden={true}>
    {#if __ANDROID__}
        <gridlayout rows="*,auto">
            {@render navigation()}
            <absolutelayout class="mpTabHost" height={$windowInset.bottom} row={1} />
        </gridlayout>
    {:else}
        {@render navigation()}
    {/if}
</page>
