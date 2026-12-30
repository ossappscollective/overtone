<script lang="ts">
    import { closeBottomSheet } from '@nativescript-community/ui-bottomsheet/svelte5';
    import { Utils } from '@nativescript/core';
    import { untrack } from 'svelte';
    import { isAndroid, isIOS } from '~/utils/platform';
    import { windowInset } from '~/variables';
    import Button from '../common/Button.svelte';
    import Icon from '../common/Icon.svelte';
    import InputField from '../common/InputField.svelte';
    import ShapedIcon from '../common/ShapedIcon.svelte';
    import { type FormPhase, helperLine, saveButton } from './tokenForm';
    import type { TokenField } from './openTokenSheet';

    interface Props {
        title: string;
        /** `ph-name` glyph written as a literal at the call site (the badge of the source). */
        icon: string;
        /** What the value is for and where it is stored. */
        description: string;
        sourceName: string;
        helpUrl?: string;
        fields: TokenField[];
        /** Checks the values with the source before anything is stored. */
        validate: (values: Record<string, string>) => Promise<{ ok: true } | { ok: false; message: string }>;
    }
    const { description, fields, helpUrl = undefined, icon, sourceName, title, validate }: Props = $props();

    // the fields are fixed for the life of the sheet: only their first value matters
    let values = $state<Record<string, string>>(untrack(() => Object.fromEntries(fields.map((field) => [field.key, field.initial ?? '']))));
    let phase = $state<FormPhase>('idle');
    let failure = $state('');

    const canSave = $derived(fields.every((field) => !field.required || !!values[field.key]?.trim()));
    const button = $derived(saveButton(phase, canSave));
    const status = $derived(helperLine(phase, undefined, failure, sourceName));

    function change(key: string, value: string) {
        values[key] = value;
        if (phase === 'failed') {
            failure = '';
        }
    }
    async function save() {
        if (phase === 'checking' || button.disabled) {
            return;
        }
        phase = 'checking';
        Utils.dismissSoftInput();
        const result = await validate({ ...values });
        if (!('message' in result)) {
            closeBottomSheet(true);
            return;
        }
        failure = result.message;
        phase = 'failed';
    }
</script>

<!-- a bottom sheet is not inside a page: taps need a gesture root -->
<gesturerootview>
    <scrollview>
        <stacklayout class={isAndroid ? 'mpSheet' : ''} padding={`8 20 ${$windowInset.bottom + 16}`}>
            <gridlayout columns="auto,*,auto" marginBottom={12} marginTop={isIOS ? 8 : 12} rows="auto">
                <ShapedIcon {icon} size={28} verticalAlignment="middle" />
                <label class="mpTokenTitle" col={1} lineBreak="end" marginLeft={10} maxLines={1} text={title} verticalAlignment="middle" />
                <label class="mpTokenCancel" accessibilityLabel="Cancel" col={2} ontap={() => closeBottomSheet(false)} text="Cancel" verticalAlignment="middle" />
            </gridlayout>
            <label class="mpTokenText" text={description} textWrap={true} />
            {#if helpUrl}
                <gridlayout class="mpTokenHelp" accessibilityLabel="Where do I find this?" columns="auto,auto" horizontalAlignment="left" ontap={() => Utils.openUrl(helpUrl)} rows="auto">
                    <label class="mpTokenLink" text="Where do I find this?" verticalAlignment="middle" />
                    <Icon class="mpTokenLinkGlyph" col={1} marginLeft={4} name="ph-arrow-up-right" size={14} verticalAlignment="middle" />
                </gridlayout>
            {/if}
            {#each fields as field, index (field.key)}
                <InputField
                    autoFocus={index === 0 && !field.initial}
                    error={phase === 'failed' && field.secret}
                    icon={field.secret ? 'ph-key' : 'ph-globe'}
                    keyboardType={field.keyboardType}
                    label={field.label}
                    marginTop={index ? 16 : 0}
                    onChange={(value) => change(field.key, value)}
                    onSubmit={index === fields.length - 1 ? save : undefined}
                    placeholder={field.placeholder}
                    secret={field.secret}
                    value={values[field.key] ?? ''} />
                {#if field.hint && !(phase !== 'idle' && field.secret)}
                    <label class="mpFieldHelp" text={field.hint} textWrap={true} />
                {/if}
            {/each}
            {#if status}
                <gridlayout class="mpTokenStatus" columns="auto,*" rows="auto">
                    {#if status.kind === 'error'}
                        <Icon class="mpDanger" name="ph-warning" size={16} verticalAlignment="top" />
                    {:else}
                        <activityindicator busy={true} height={16} marginTop={1} verticalAlignment="top" width={16} />
                    {/if}
                    <label class={status.kind === 'error' ? 'mpFieldHelp mpFieldHelpError' : 'mpFieldHelp'} col={1} padding="0 0 0 8" text={status.text} textWrap={true} />
                </gridlayout>
            {/if}
            <Button disabled={button.disabled} marginTop={22} onTap={save} text={button.text} />
        </stacklayout>
    </scrollview>
</gesturerootview>
