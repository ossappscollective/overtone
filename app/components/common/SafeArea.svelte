<script lang="ts">
    import type { Snippet } from 'svelte';
    import { windowInset } from '~/variables';

    // `top` is false for a page whose own bar (uitoolbar, the tab bar) already sits below the status bar
    const { top = true, rows, backgroundColor, children }: { top?: boolean; rows?: string; backgroundColor?: string; children?: Snippet } = $props();
</script>

<gridlayout {backgroundColor} paddingLeft={$windowInset.left} paddingRight={$windowInset.right} paddingTop={top ? $windowInset.top : 0} {rows}>
    {@render children?.()}
</gridlayout>
