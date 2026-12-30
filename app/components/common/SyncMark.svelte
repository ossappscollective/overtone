<script lang="ts">
    import type { LikeState } from '~/core/library/LikeSync';
    import Icon from './Icon.svelte';
    import { showToast } from './toast';

    interface Props {
        /** What `likeStateOf` answered: a mark shows only for a like that is not on Tidal (`local`) or not sent yet (`pending`). */
        state: LikeState | undefined;
        size?: number;
        [key: string]: any;
    }
    const { size = 14, state, ...rest }: Props = $props();
    const explain = (message: string) => void showToast(message);
</script>

{#if state === 'local'}
    <Icon class="mpTrackMore" accessibilityLabel="Not on Tidal, kept on this device" decorative={false} name="ph-cloud-slash" ontap={() => explain('Not on Tidal, kept on this device')} {size} {...rest} />
{:else if state === 'pending'}
    <Icon class="mpTrackMore" accessibilityLabel="Waiting to be sent to Tidal" decorative={false} name="ph-cloud-arrow-up" ontap={() => explain('Waiting to be sent to Tidal')} {size} {...rest} />
{/if}
