<script lang="ts">
    import { AccessibilityRole, View } from '@nativescript/core';
    import type { Snippet } from 'svelte';
    import { unclip } from '~/helpers/raise';
    import { tokenColors } from '~/helpers/tokens';
    import { isIOS } from '~/utils/platform';

    // A round button of the chrome (header, hero bar, action row). iOS: a Liquid Glass surface (`interactive`: it animates under the finger) in a plain layout that takes the
    // layout, the tap and the accessibility props: a menu is anchored to a plain view (a glass surface refuses subviews). Android: the tonal circle of `class`.
    interface Props {
        label: string;
        /** The css class of the circle on Android (and its size, on both). */
        class?: string;
        /** iOS: a white capsule under the glass (the design chrome); false over artwork, where the glass shows it. */
        solid?: boolean;
        /** iOS: the colour of the glass (the play button is the primary colour); the chrome colour when `solid`. */
        tint?: string;
        /** iOS: the height of the shadow of the glass (dp), see `elevation` of the surface plugin. */
        elevation?: number;
        children: Snippet;
        [key: string]: any;
    }
    const { children, class: className = '', elevation = 5, label, solid = true, tint = undefined, ...rest }: Props = $props();
</script>

{#if isIOS}
    <gridlayout accessibilityLabel={label} accessibilityRole={AccessibilityRole.Button} accessible={true} clipToBounds={false} onlayoutChanged={(event) => event.object instanceof View && unclip(event.object)} {...rest}>
        <uisurface class={className} tint={tint ?? (solid ? `${$tokenColors.chrome}99` : undefined)} {elevation} interactive={true}>
            {@render children()}
        </uisurface>
    </gridlayout>
{:else}
    <gridlayout class={className} accessibilityLabel={label} accessibilityRole={AccessibilityRole.Button} accessible={true} {...rest}>
        {@render children()}
    </gridlayout>
{/if}
