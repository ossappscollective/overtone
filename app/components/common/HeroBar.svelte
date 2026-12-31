<script lang="ts">
    import { type MenuItem, showMenu } from '@nativescript-community/ui-menu';
    import type { View } from '@nativescript/core';
    import { isIOS } from '~/utils/platform';
    import { windowInset } from '~/variables';
    import { barProgress } from './heroOffset';
    import GlassButton from './GlassButton.svelte';
    import Icon from './Icon.svelte';

    // The bar of a page with a hero: transparent over the art with round back and "..." buttons, it fills with the page colour and shows the title once the content scrolled under it (`barProgress`, see heroOffset.ts).
    interface Props {
        title: string;
        /** Scroll offset (dp) of the list, and the height of the hero it scrolls under the bar. */
        scrollOffset: number;
        heroHeight: number;
        onBack: () => void;
        /** Items of the "..." menu; no button without it. */
        menu?: () => MenuItem[];
        [key: string]: any;
    }
    const { heroHeight, menu = undefined, onBack, scrollOffset, title, ...rest }: Props = $props();
    // iOS: UIKit insets the page by the status bar (`windowInset.top` is 0), the buttons only need their own gap
    const top = $derived($windowInset.top + 12);
    // the title is a line box taller than its glyphs: iOS lifts it to the centre of the buttons
    const titleTop = $derived(isIOS ? top - 7 : top);
    const progress = $derived(barProgress(scrollOffset, heroHeight - (top + 48)));
    const flat = $derived(progress > 0.5);
    const buttonClass = $derived(flat ? 'mpHeroButton mpHeroButtonFlat' : 'mpHeroButton');
</script>

<gridlayout height={top + 48} verticalAlignment="top" {...rest}>
    {#if isIOS}
        <!-- a glass bar: the list blurs under it, as under the status bar of Home -->
        <uisurface class="mpHeroGlass" interactive={false} opacity={progress} />
    {:else}
        <gridlayout class="mpHeroFill" opacity={progress} />
    {/if}
    <gridlayout columns="auto,*,auto">
        <GlassButton class={buttonClass} label="Back" solid={false} marginLeft={16} marginTop={top + 2} ontap={onBack} verticalAlignment="top">
            <Icon horizontalAlignment="center" name="ph-arrow-left" size={22} verticalAlignment="middle" />
        </GlassButton>
        <label class="mpHeroTitle" col={1} lineBreak="end" marginTop={titleTop} maxLines={1} opacity={progress} text={title} textAlignment="center" verticalAlignment="top" />
        {#if menu}
            <GlassButton class={buttonClass} label="More" solid={false} col={2} marginRight={16} marginTop={top + 2} ontap={(event) => void showMenu({ anchor: event.object as View, items: menu() })} verticalAlignment="top">
                <Icon horizontalAlignment="center" name="ph-dots-three" size={22} verticalAlignment="middle" />
            </GlassButton>
        {/if}
    </gridlayout>
</gridlayout>
