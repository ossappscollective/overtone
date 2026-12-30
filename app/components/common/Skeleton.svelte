<script lang="ts">
    import { ARTWORK_RADIUS } from '~/utils/platform';

    interface Props {
        /** Rows of a track list. */
        rows?: number;
        [key: string]: any;
    }
    const { rows = 4, ...rest }: Props = $props();
</script>

<stacklayout accessibilityLabel="Loading" accessible={true} {...rest}>
    {#each Array.from({ length: rows }, (_, index) => index) as index (index)}
        <gridlayout class="mpTrackRow" columns="auto,*" opacity={1 - index * 0.15} rows="*">
            <stacklayout class="mpSkeletonArt" borderRadius={48 * ARTWORK_RADIUS.track} />
            <stacklayout col={1} marginLeft={12} verticalAlignment="middle">
                <stacklayout class="mpSkeleton" horizontalAlignment="left" width={160 - (index % 3) * 24} />
                <stacklayout class="mpSkeleton" horizontalAlignment="left" marginTop={8} width={100} />
            </stacklayout>
        </gridlayout>
    {/each}
</stacklayout>
