<script lang="ts">
    import { navigate } from '@nativescript-community/svelte-native';
    import type { FrameElement } from '@nativescript-community/svelte-native/dom';
    import { onMount } from 'svelte';
    import MainPage from './MainPage.svelte';
    import MiniPlayerOverlay from './player/MiniPlayerOverlay.svelte';

    // iOS root: the navigation frame and, above it, the mini player, so that it stays over the pushed pages (a page of the frame covers the tab bar and its accessory).
    let frame = $state.raw<FrameElement | undefined>();
    onMount(() => {
        if (frame) {
            navigate({ page: MainPage, frame });
        }
    });
</script>

<gridlayout iosOverflowSafeArea={true}>
    <frame bind:this={frame} id="app-root-frame" iosOverflowSafeArea={true} />
    <MiniPlayerOverlay />
</gridlayout>
