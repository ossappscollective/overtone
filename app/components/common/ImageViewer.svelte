<script lang="ts">
    import { goBack } from '@shared/utils/svelte/ui';
    import type { Artwork } from '~/core/model/types';
    import { artworkUrl } from '~/core/model/artwork';
    import { windowInset } from '~/variables';
    import Icon from './Icon.svelte';

    // A cover or a picture on black, as large as the screen allows. A tap anywhere closes it.
    const { artwork, title }: { artwork: Artwork; title: string } = $props();
</script>

<appPage actionBarHidden={true} class="mpImageViewer" iosOverflowSafeArea={true}>
    <gridlayout accessibilityLabel={`${title}, tap to close`} accessible={true} ontap={() => goBack()}>
        <image decodeWidth={1600} fadeDuration={150} src={artworkUrl(artwork, 1280)} stretch="aspectFit" />
        <Icon accessibilityLabel="Close" class="mpImageViewerClose" decorative={false} horizontalAlignment="left" margin={`${$windowInset.top + 12} 0 0 16`} name="ph-x" ontap={() => goBack()} size={28} verticalAlignment="top" />
    </gridlayout>
</appPage>
