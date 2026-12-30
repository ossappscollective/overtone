<script lang="ts">
    import { goBack, navigate } from '@shared/utils/svelte/ui';
    import { NAMING_KINDS, NAMING_LAYOUTS, type NamingKind, type NamingLayout, previewOf } from '~/core/download/naming';
    import { downloadNaming } from '~/services/download/downloadSettings';
    import AppScreen from '../common/AppScreen.svelte';
    import ListRow from '../common/ListRow.svelte';
    import SectionHeader from '../common/SectionHeader.svelte';
    import SegmentedControl from '../common/SegmentedControl.svelte';
    import { segmentOf } from '../common/segment';

    const layout = $derived($downloadNaming.layout);
    const note = $derived(layout === 'library' ? 'Library: one folder per artist and album, and a song gets the same path whatever list it came from.' : 'Flat: files sit together, a playlist gets a folder of its own.');

    async function edit(kind: NamingKind, forLayout: NamingLayout) {
        try {
            const TemplateEditorPage = (await import('./TemplateEditorPage.svelte')).default;
            navigate({ page: TemplateEditorPage, props: { kind, layout: forLayout } });
        } catch (error) {
            console.error('open template editor', error, error?.stack);
        }
    }
</script>

<AppScreen large={true} onBack={() => goBack()} title="File names">
    <scrollview>
        <stacklayout paddingBottom={24}>
            <SectionHeader title="Layout" variant="label" />
            <stacklayout class="mpRow mpSegment mpSegmentFirst mpSegmentLast">
                <SegmentedControl onSelect={(value) => downloadNaming.update((current) => ({ ...current, layout: value as NamingLayout }))} options={NAMING_LAYOUTS.map((entry) => ({ value: entry.value, label: entry.label }))} value={layout} />
            </stacklayout>
            <label class="mpNote" text={note} textWrap={true} />

            <SectionHeader title="Templates" variant="label" />
            {#each NAMING_KINDS as kind, index (kind.id)}
                {@const template = $downloadNaming.templates[layout][kind.id]}
                <ListRow chevron={true} divider={index > 0} icon="ph-text-aa" onTap={() => edit(kind.id, layout)} segment={segmentOf(index, NAMING_KINDS.length)} subtitle={previewOf(template, 'flac') ?? template} title={kind.label} />
            {/each}
            <label class="mpNote" text="Shown for the song Digital Love by Daft Punk. The file extension depends on what the source serves." textWrap={true} />
        </stacklayout>
    </scrollview>
</AppScreen>
