<script lang="ts">
    import { Color } from '@nativescript/core';
    import type { Component } from 'svelte';
    import { cssColor, tokenColors } from '~/helpers/tokens';
    import { selectedTab } from '~/services/tabs';
    import { windowInset } from '~/variables';
    import HomePage from './HomePage.svelte';
    import LibraryPage from './LibraryPage.svelte';
    import MiniPlayer from './player/MiniPlayer.svelte';
    import { miniPlayerView, tabsShown } from './player/miniPlayerState';
    import SearchPage from './SearchPage.svelte';
    import SettingsPage from './SettingsPage.svelte';
    import { showWelcomeOnFirstLaunch } from './settings/welcome';

    const selected = $derived($selectedTab);
    showWelcomeOnFirstLaunch();
    let navigationView = $state.raw<{ nativeView?: { mTabsBar?: { setItemActiveIndicatorColor(colors: android.content.res.ColorStateList): void }; tabStrip?: { items?: unknown[] }; updateItem?(item: unknown): void; viewController?: { view?: UIView } } }>();

    // The fill and the regular face of a Phosphor glyph share one codepoint, so a tab only changes its css class: the bar draws the icon when its source changes, never for that.
    $effect(() => {
        void selected;
        const bar = __ANDROID__ ? navigationView?.nativeView : undefined;
        bar?.tabStrip?.items?.forEach((item) => bar.updateItem?.(item));
    });

    // iOS 26 fades the content out under the bars of a scroll view (a blur band as high as the tab bar and the player): the content has to show through the glass instead.
    function showUnderBottomBar(view: UIView) {
        if (view instanceof UIScrollView) {
            const effect = Reflect.get(view, 'bottomEdgeEffect');
            if (effect) {
                Reflect.set(effect, 'hidden', true);
            }
        }
        for (let index = 0; index < view.subviews.count; index++) {
            showUnderBottomBar(view.subviews.objectAtIndex(index));
        }
    }
    $effect(() => {
        void selected;
        if (!__IOS__) {
            return;
        }
        // the pages of a tab are built when it is first shown, and their lists a little later
        const apply = () => {
            const root = navigationView?.nativeView?.viewController?.view;
            if (root) {
                showUnderBottomBar(root);
            }
        };
        const timers = [0, 300, 1000, 3000].map((delay) => setTimeout(apply, delay));
        return () => timers.forEach(clearTimeout);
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
    <gridlayout>
        <Content />
        {#if __ANDROID__}
            <gridlayout verticalAlignment="bottom"><MiniPlayer /></gridlayout>
        {/if}
    </gridlayout>
{/snippet}

{#snippet navigation()}
    <uibottomnavigation bind:this={navigationView} elevation={__IOS__ ? 10 : undefined} floatingElevation={__IOS__ ? 6 : undefined} floatingView={__IOS__ ? $miniPlayerView : undefined} indicatorColor={__IOS__ ? cssColor($tokenColors.navHighlight) : undefined} minimizeBehavior="never" onselectedIndexChanged={(event) => selectedTab.set(event.newIndex ?? 0)} selectedIndex={selected} trackColor={__IOS__ ? $tokenColors.chrome : undefined}>
        <uitabstrip class="mpTabStrip">
            <uitabstripitem class="mpTabItem" iconClass={selected === 0 ? 'mpTabIcon mpTabIconFill' : 'mpTabIcon'} iconSource={__IOS__ ? (selected === 0 ? 'sys://house.fill' : 'sys://house') : selected === 0 ? 'font://ph-fill-house' : 'font://ph-house'} title="Home" />
            <uitabstripitem class="mpTabItem" iconClass={selected === 1 ? 'mpTabIcon mpTabIconFill' : 'mpTabIcon'} iconSource={__IOS__ ? 'sys://magnifyingglass' : selected === 1 ? 'font://ph-fill-magnifying-glass' : 'font://ph-magnifying-glass'} title="Search" />
            <uitabstripitem class="mpTabItem" iconClass={selected === 2 ? 'mpTabIcon mpTabIconFill' : 'mpTabIcon'} iconSource={__IOS__ ? (selected === 2 ? 'sys://books.vertical.fill' : 'sys://books.vertical') : selected === 2 ? 'font://ph-fill-books' : 'font://ph-books'} title="Library" />
            <uitabstripitem class="mpTabItem" iconClass={selected === 3 ? 'mpTabIcon mpTabIconFill' : 'mpTabIcon'} iconSource={__IOS__ ? (selected === 3 ? 'sys://gearshape.fill' : 'sys://gearshape') : selected === 3 ? 'font://ph-fill-gear-six' : 'font://ph-gear-six'} title="Settings" />
        </uitabstrip>
        <!-- Android has no bottom accessory: the mini player is the last row of each tab, right above the navigation bar -->
        <uitabcontentitem>{@render tabBody(HomePage)}</uitabcontentitem>
        <uitabcontentitem>{@render tabBody(SearchPage)}</uitabcontentitem>
        <uitabcontentitem>{@render tabBody(LibraryPage)}</uitabcontentitem>
        <uitabcontentitem>{@render tabBody(SettingsPage)}</uitabcontentitem>
    </uibottomnavigation>
{/snippet}

<page actionBarHidden={true} onnavigatingFrom={() => tabsShown.set(false)} onnavigatingTo={() => tabsShown.set(true)}>
    {#if __ANDROID__}
        <gridlayout rows="*,auto">
            {@render navigation()}
            <absolutelayout class="mpTabHost" height={$windowInset.bottom} row={1} />
        </gridlayout>
    {:else}
        {@render navigation()}
    {/if}
</page>
