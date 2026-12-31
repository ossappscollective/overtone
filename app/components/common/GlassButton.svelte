<script lang="ts">
    import { AccessibilityRole } from '@nativescript/core';
    import type { Snippet } from 'svelte';
    import { isIOS } from '~/utils/platform';

    // A round button of the chrome (header, hero bar, action row). iOS: a Liquid Glass surface that reacts to the touch. Android: the tonal circle of `class`.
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
    <uisurface class={className} accessibilityLabel={label} accessibilityRole={AccessibilityRole.Button} accessible={true} interactive={true} {...rest}>
        {@render children()}
    </uisurface>
{:else}
    <gridlayout class={className} accessibilityLabel={label} accessibilityRole={AccessibilityRole.Button} accessible={true} {...rest}>
        {@render children()}
    </gridlayout>
{/if}
