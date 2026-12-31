<script lang="ts">
    import { AccessibilityRole, View } from '@nativescript/core';
    import type { Snippet } from 'svelte';
    import { SHORT, raise, unraise } from '~/helpers/raise';
    import { isIOS } from '~/utils/platform';

    // A round button of the chrome (header, hero bar, action row). iOS: a Liquid Glass surface (not `interactive`: that glass takes the touch and the tap never arrives). Android: the tonal circle of `class`.
    interface Props {
        label: string;
        /** The css class of the circle on Android (and its size, on both). */
        class?: string;
        children: Snippet;
        [key: string]: any;
    }
    const { children, class: className = '', label, ...rest }: Props = $props();
</script>

{#if isIOS}
    <uisurface class={className} onlayoutChanged={(event) => event.object instanceof View && raise(event.object, SHORT)} onunloaded={(event) => event.object instanceof View && unraise(event.object)} accessibilityLabel={label} accessibilityRole={AccessibilityRole.Button} accessible={true} interactive={false} {...rest}>
        {@render children()}
    </uisurface>
{:else}
    <gridlayout class={className} accessibilityLabel={label} accessibilityRole={AccessibilityRole.Button} accessible={true} {...rest}>
        {@render children()}
    </gridlayout>
{/if}
