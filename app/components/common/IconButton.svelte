<script lang="ts">
    import { AccessibilityRole } from '@nativescript/core';
    import Icon from './Icon.svelte';

    interface Props {
        /** The `ph-name` glyph written as a literal at the call site. */
        icon: string;
        /** Spoken label: an icon alone says nothing to a screen reader. */
        label: string;
        fill?: boolean;
        size?: number;
        tone?: 'plain' | 'filled' | 'tonal';
        /** Colour of the glyph when it is not the default (a selected toggle). */
        color?: string;
        disabled?: boolean;
        onTap?: () => void;
        [key: string]: any;
    }
    const { color = undefined, disabled = false, fill = false, icon, label, onTap = undefined, size = 24, tone = 'plain', ...rest }: Props = $props();
    const toneClass = $derived(tone === 'filled' ? 'mpIconButton mpIconButtonFilled' : tone === 'tonal' ? 'mpIconButton mpIconButtonTonal' : 'mpIconButton');
    const glyphColor = $derived(color ? { color } : {});
</script>

<gridlayout class={disabled ? `${toneClass} mpBtnOff` : toneClass} accessibilityLabel={label} accessibilityRole={AccessibilityRole.Button} accessible={true} isEnabled={!disabled} ontap={() => !disabled && onTap?.()} {...rest}>
    <Icon {fill} horizontalAlignment="center" name={icon} {size} verticalAlignment="middle" {...glyphColor} />
</gridlayout>
