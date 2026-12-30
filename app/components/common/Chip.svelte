<script lang="ts">
    import { AccessibilityRole, AccessibilityState } from '@nativescript/core';
    import Icon from './Icon.svelte';

    interface Props {
        text: string;
        selected?: boolean;
        /** Glyph in front of the text, written as a literal `ph-name` at the call site. A selected chip shows a check instead. */
        icon?: string;
        onTap?: () => void;
        [key: string]: any;
    }
    const { icon = undefined, onTap = undefined, selected = false, text, ...rest }: Props = $props();
    const glyph = $derived(selected ? 'ph-check' : icon);
</script>

<!-- 36 drawn, 48 for the finger: the outer view is the hit area -->
<gridlayout class="mpChipHit" accessibilityLabel={text} accessibilityRole={AccessibilityRole.Button} accessibilityState={selected ? AccessibilityState.Selected : undefined} accessible={true} columns="auto" ontap={onTap} {...rest}>
    <stacklayout class={selected ? 'mpChip mpChipSelected' : 'mpChip'} orientation="horizontal" verticalAlignment="middle">
        {#if glyph}
            <Icon class="mpChipIcon" marginRight={6} name={glyph} size={18} verticalAlignment="middle" />
        {/if}
        <label class="mpChipLabel" {text} verticalAlignment="middle" />
    </stacklayout>
</gridlayout>
