<script lang="ts">
    import { goBack } from '@shared/utils/svelte/ui';
    import type { AudioTier } from '~/core/model/types';
    import { type NetworkKind, NORMALISATIONS, type Normalisation, type StreamingSource, SOURCE_NAMES, clampCrossfade, crossfadeLabel, optionOf, withTier } from '~/core/settings/audio';
    import { crossfadeSeconds, gaplessPlayback, normalisation, streamQuality } from '~/services/settings';
    import AppScreen from '../common/AppScreen.svelte';
    import ListRow from '../common/ListRow.svelte';
    import SectionHeader from '../common/SectionHeader.svelte';
    import SegmentedControl from '../common/SegmentedControl.svelte';
    import SourceBadge from '../common/SourceBadge.svelte';
    import SwitchRow from '../common/SwitchRow.svelte';
    import { pickQuality } from './pickQuality';

    const ROWS: { source: StreamingSource; network: NetworkKind; title: string }[] = [
        { source: 'tidal', network: 'wifi', title: 'Wi-Fi' },
        { source: 'tidal', network: 'mobile', title: 'Mobile data' },
        { source: 'youtube', network: 'wifi', title: 'Wi-Fi' },
        { source: 'youtube', network: 'mobile', title: 'Mobile' }
    ];

    async function choose(source: StreamingSource, network: NetworkKind, title: string) {
        const tier: AudioTier | undefined = await pickQuality(source, title, $streamQuality[source][network]);
        if (tier) {
            streamQuality.update((current) => withTier(current, source, network, tier));
        }
    }
    const detailOf = (source: StreamingSource, network: NetworkKind) => {
        const option = optionOf(source, $streamQuality[source][network]);
        return `${option.label} · ${option.detail}`;
    };
</script>

<AppScreen large={true} onBack={() => goBack()} title="Audio and playback">
    <scrollview>
        <stacklayout paddingBottom={24}>
            <SectionHeader title="Streaming quality" variant="label" />
            {#each ROWS as row, index (`${row.source}${row.network}`)}
                <ListRow chevron={true} divider={index > 0} onTap={() => choose(row.source, row.network, row.title)} segment={index === 0 ? 'first' : index === ROWS.length - 1 ? 'last' : 'middle'} subtitle={detailOf(row.source, row.network)} title={`${SOURCE_NAMES[row.source]} · ${row.title}`}>
                    {#snippet leading()}
                        <SourceBadge active={true} size={28} source={row.source} />
                    {/snippet}
                </ListRow>
            {/each}

            <SectionHeader title="Playback" variant="label" />
            <SwitchRow checked={$gaplessPlayback} onChange={(value) => gaplessPlayback.set(value)} segment="first" subtitle="Albums play without a pause" title="Gapless playback" />
            <stacklayout class="mpRow mpSegment mpSegmentMiddle" accessibilityLabel={`Crossfade, ${crossfadeLabel($crossfadeSeconds)}`}>
                <gridlayout rows="auto" columns="*,auto">
                    <label class="mpRowTitle" text="Crossfade" />
                    <label class="mpRowValue mpMono" col={1} text={crossfadeLabel($crossfadeSeconds)} />
                </gridlayout>
                <uislider class="mpSlider" maxValue={12} minValue={0} onvalueChange={(event) => crossfadeSeconds.set(clampCrossfade(event.value ?? 0))} stepSize={1} value={$crossfadeSeconds} />
            </stacklayout>
            <stacklayout class="mpRow mpSegment mpSegmentLast">
                <label class="mpRowTitle" text="Volume normalisation" />
                <SegmentedControl margin="8 0 0" onSelect={(id) => normalisation.set(id as Normalisation)} options={NORMALISATIONS.map((entry) => ({ value: entry.id, label: entry.label }))} value={$normalisation} />
            </stacklayout>
            <label class="mpNote" text="The equaliser is not available yet." textWrap={true} />
        </stacklayout>
    </scrollview>
</AppScreen>
