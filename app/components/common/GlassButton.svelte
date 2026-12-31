<script lang="ts">
    import { AccessibilityRole, View } from '@nativescript/core';
    import type { Snippet } from 'svelte';
    import { SHORT, raise, unraise } from '~/helpers/raise';
    import { tokenColors } from '~/helpers/tokens';
    import { isIOS } from '~/utils/platform';

    // A round button of the chrome (header, hero bar, action row). iOS: a Liquid Glass surface (not `interactive`: that glass takes the touch and the tap never arrives) in a plain layout that takes the
    // layout, the tap and the accessibility props: a menu is anchored to a plain view (a glass surface refuses subviews). Android: the tonal circle of `class`.
    interface Props {
        label: string;
        /** The css class of the circle on Android (and its size, on both). */
        class?: string;
        /** iOS: a white capsule under the glass (the design chrome); false over artwork, where the glass shows it. */
        solid?: boolean;
        children: Snippet;
        [key: string]: any;
    }
    const { children, class: className = '', label, solid = true, ...rest }: Props = $props();
</script>

{#if isIOS}
    <gridlayout accessibilityLabel={label} accessibilityRole={AccessibilityRole.Button} accessible={true} {...rest}>
        <uisurface class={className} tint={solid ? `${$tokenColors.chrome}99` : undefined} onlayoutChanged={(event) => event.object instanceof View && raise(event.object, SHORT)} onunloaded={(event) => event.object instanceof View && unraise(event.object)} interactive={false}>
            {@render children()}
        </uisurface>
    </gridlayout>
{:else}
    <gridlayout class={className} accessibilityLabel={label} accessibilityRole={AccessibilityRole.Button} accessible={true} {...rest}>
        {@render children()}
    </gridlayout>
{/if}
