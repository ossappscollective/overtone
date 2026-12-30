<script lang="ts">
    import type { WebView } from '@nativescript/core';
    import { closeModal } from '@shared/utils/svelte/ui';
    import { interceptLoginCallback } from '~/services/tidal/loginWebViewClient';
    import AppScreen from './common/AppScreen.svelte';

    const { url }: { url: string } = $props();

    function onLoaded(event: { object: WebView }) {
        interceptLoginCallback(event.object, (callbackUrl) => closeModal(callbackUrl));
        // the client is swapped first: the redirect can come back as fast as the page loads
        event.object.src = url;
    }
</script>

<AppScreen modal={true} onBack={() => closeModal(undefined)} title="Sign in to Tidal">
    <webview onloaded={onLoaded} />
</AppScreen>
