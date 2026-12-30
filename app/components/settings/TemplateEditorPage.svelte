<script lang="ts">
    import { goBack } from '@shared/utils/svelte/ui';
    import { untrack } from 'svelte';
    import { DEFAULT_NAMING, NAMING_KINDS, NAMING_LAYOUTS, type NamingKind, type NamingLayout, TEMPLATE_PRESETS, insertToken, previewOf, problemText, withTemplate } from '~/core/download/naming';
    import { TEMPLATE_TOKENS, templateProblem } from '~/core/download/template';
    import { downloadNaming } from '~/services/download/downloadSettings';
    import AppScreen from '../common/AppScreen.svelte';
    import Button from '../common/Button.svelte';
    import Chip from '../common/Chip.svelte';
    import ListRow from '../common/ListRow.svelte';
    import SectionHeader from '../common/SectionHeader.svelte';
    import { segmentOf } from '../common/segment';

    const { kind, layout }: { kind: NamingKind; layout: NamingLayout } = $props();
    // the page is pushed for one template: its props do not change
    const saved = untrack(() => $downloadNaming.templates[layout][kind]);
    const fallback = untrack(() => DEFAULT_NAMING.templates[layout][kind]);
    let draft = $state(saved);

    const problem = $derived(problemText(templateProblem(draft)));
    const preview = $derived(previewOf(draft, 'flac'));
    const title = $derived(`${NAMING_KINDS.find((entry) => entry.id === kind)?.label ?? ''} · ${NAMING_LAYOUTS.find((entry) => entry.value === layout)?.label ?? ''}`);

    function save() {
        if (!problem) {
            downloadNaming.update((current) => withTemplate(current, layout, kind, draft.trim()));
            goBack();
        }
    }
</script>

<AppScreen large={true} onBack={() => goBack()} {title}>
    <scrollview>
        <stacklayout paddingBottom={24}>
            <SectionHeader title="Template" variant="label" />
            <gridlayout class="mpCard" rows="auto">
                <uitextfield autocapitalizationType="none" autocorrect={false} class="mpMono" hint={fallback} text={draft} ontextChange={(event) => (draft = event.value ?? '')} />
            </gridlayout>
            {#if problem}
                <label class="mpNote mpDanger" text={problem} textWrap={true} />
            {:else}
                <stacklayout class="mpCard mpCardTonal" accessibilityLabel={`Preview: ${preview}`} accessible={true}>
                    <label class="mpRowSubtitle" text="Preview" />
                    <label class="mpMono" text={preview ?? ''} textWrap={true} />
                </stacklayout>
            {/if}

            <SectionHeader title="Insert" variant="label" />
            <scrollview orientation="horizontal" scrollBarIndicatorVisible={false}>
                <stacklayout orientation="horizontal" padding="0 16">
                    {#each TEMPLATE_TOKENS as token (token.name)}
                        <Chip marginRight={8} onTap={() => (draft = insertToken(draft, token.name))} text={`{${token.name}}`} />
                    {/each}
                </stacklayout>
            </scrollview>
            <label class="mpNote" text={'/ starts a folder. {track:3} pads to three digits. A token with nothing to say, like an unknown year, leaves its brackets out.'} textWrap={true} />

            <SectionHeader title="Start from" variant="label" />
            {#each TEMPLATE_PRESETS as preset, index (preset.template)}
                <ListRow divider={index > 0} onTap={() => (draft = preset.template)} segment={segmentOf(index, TEMPLATE_PRESETS.length)} subtitle={preset.template} title={preset.label} />
            {/each}

            <gridlayout columns="*,*" margin="16 16 0">
                <Button onTap={() => (draft = fallback)} text="Reset" variant="outlined" />
                <Button col={1} disabled={!!problem || draft.trim() === saved} marginLeft={12} onTap={save} text="Save" />
            </gridlayout>
        </stacklayout>
    </scrollview>
</AppScreen>
