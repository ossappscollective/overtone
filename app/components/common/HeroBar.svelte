<script lang="ts">
    import { type MenuItem, showMenu } from '@nativescript-community/ui-menu';
    import { AccessibilityRole, type View } from '@nativescript/core';
    import { isIOS, pick } from '~/utils/platform';
    import { windowInset } from '~/variables';
    import { barProgress } from './heroOffset';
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
    const top = $derived(pick(60, $windowInset.top + 12));
    const progress = $derived(barProgress(scrollOffset, heroHeight - (top + 48)));
    const flat = $derived(progress > 0.5);
    const buttonClass = $derived(flat ? 'mpHeroButton mpHeroButtonFlat' : 'mpHeroButton');
</script>

<gridlayout height={top + 48} verticalAlignment="top" {...rest}>
    <gridlayout class="mpHeroFill" opacity={progress} />
    <gridlayout columns="auto,*,auto">
        <gridlayout class={buttonClass} accessibilityLabel="Back" accessibilityRole={AccessibilityRole.Button} accessible={true} marginLeft={16} marginTop={top + 2} ontap={onBack} verticalAlignment="top">
            <Icon horizontalAlignment="center" name="ph-arrow-left" size={22} verticalAlignment="middle" />
        </gridlayout>
        <label class="mpHeroTitle" col={1} lineBreak="end" marginTop={top} maxLines={1} opacity={progress} text={title} textAlignment="center" verticalAlignment="top" />
        {#if menu}
            <gridlayout class={buttonClass} accessibilityLabel="More" accessibilityRole={AccessibilityRole.Button} accessible={true} col={2} marginRight={16} marginTop={top + 2} ontap={(event) => void showMenu({ anchor: event.object as View, items: menu() })} verticalAlignment="top">
                <Icon horizontalAlignment="center" name="ph-dots-three" size={22} verticalAlignment="middle" />
            </gridlayout>
        {/if}
    </gridlayout>
</gridlayout>
