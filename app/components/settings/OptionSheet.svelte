<script lang="ts">
    import { closeBottomSheet } from '@nativescript-community/ui-bottomsheet/svelte5';
    import { isAndroid } from '~/utils/platform';
    import { windowInset } from '~/variables';
    import Icon from '../common/Icon.svelte';

    // A choice in a bottom sheet (a quality ceiling): tap an option and the sheet closes with its value.
    interface Option {
        value: string;
        label: string;
        detail?: string;
    }
    interface Props {
        title: string;
        options: readonly Option[];
        selected: string;
    }
    const { options, selected, title }: Props = $props();
</script>

<gesturerootview>
    <stacklayout class={isAndroid ? 'mpSheet' : ''} paddingBottom={$windowInset.bottom + 16}>
        <label class="mpSheetTitle mpSheetTitleRow" text={title} />
        {#each options as option (option.value)}
            {@const active = option.value === selected}
            <gridlayout rows="auto" accessibilityLabel={option.detail ? `${option.label}, ${option.detail}` : option.label} class="mpSheetOption" columns="*,auto" ontap={() => closeBottomSheet(option.value)}>
                <stacklayout verticalAlignment="middle">
                    <label class={active ? 'mpSheetOptionText mpSheetOptionSelected' : 'mpSheetOptionText'} text={option.label} />
                    {#if option.detail}
                        <label class="mpRowSubtitle" text={option.detail} />
                    {/if}
                </stacklayout>
                {#if active}
                    <Icon class="mpSheetOptionSelected" col={1} name="ph-check" size={22} verticalAlignment="middle" />
                {/if}
            </gridlayout>
        {/each}
    </stacklayout>
</gesturerootview>
