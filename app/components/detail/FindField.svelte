<script lang="ts">
    import { AccessibilityRole, View } from '@nativescript/core';
    import { unclip } from '~/helpers/unclip';
    import { isIOS } from '~/utils/platform';
    import Icon from '../common/Icon.svelte';
    import { releaseSearchFocus } from '../search/focus';

    // The text field of a search or a filter. Not kept between visits: the page holds the text.
    interface Props {
        hint: string;
        text: string;
        onChange: (text: string) => void;
        onSubmit?: () => void;
        [key: string]: any;
    }
    const { hint, onChange, onSubmit = undefined, text, ...rest }: Props = $props();

    // the Android search view takes the focus (and the keyboard) when it is created, and a recycled row creates it again: give it back, a tap brings the keyboard
    function keepOffFind(bar: unknown) {
        if (bar instanceof View) {
            releaseSearchFocus(bar);
            [50, 300].forEach((delay) => setTimeout(() => releaseSearchFocus(bar), delay));
        }
    }
</script>

{#if isIOS}
    <!-- iOS: the native search bar is a glass capsule that cannot take the elevation of the other chrome -->
    <gridlayout class="mpSearchField" columns="auto,*,auto" margin="4 16 14" onlayoutChanged={(event) => event.object instanceof View && unclip(event.object)} rows="*" {...rest}>
        <Icon class="mpSearchGlyph" col={0} name="ph-magnifying-glass" size={20} verticalAlignment="middle" />
        <uitextfield class="mpSearchInput" accessibilityLabel={hint} autocapitalizationType="none" autocorrect={false} col={1} floating={false} {hint} onreturnPress={() => onSubmit?.()} ontextChange={(event) => (event.value ?? '') !== text && onChange(event.value ?? '')} returnKeyType="search" {text} variant="none" verticalAlignment="middle" />
        {#if text}
            <Icon accessibilityLabel="Clear" accessibilityRole={AccessibilityRole.Button} class="mpSearchGlyph" col={2} decorative={false} fill={true} name="ph-fill-x-circle" ontap={() => onChange('')} size={22} verticalAlignment="middle" />
        {/if}
    </gridlayout>
{:else}
    <uisearchbar class="mpSearchField" {hint} margin="4 16 0" onclear={() => onChange('')} onloaded={(event) => keepOffFind(event.object)} onsubmit={() => onSubmit?.()} ontextChange={(event) => onChange(event.value ?? '')} {text} {...rest} />
{/if}
