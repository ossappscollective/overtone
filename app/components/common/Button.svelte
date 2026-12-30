<script lang="ts">
    import { AccessibilityRole, AccessibilityState } from '@nativescript/core';
    import Icon from './Icon.svelte';

    export type ButtonVariant = 'filled' | 'tonal' | 'outlined' | 'text' | 'danger';

    interface Props {
        text: string;
        /** The `ph-name` glyph written as a literal at the call site. */
        icon?: string;
        /** Filled: onPrimary on primary. Tonal: onTint on tint. Outlined and text: primary on the page. */
        variant?: ButtonVariant;
        compact?: boolean;
        disabled?: boolean;
        onTap?: () => void;
        [key: string]: any;
    }
    const { compact = false, disabled = false, icon = undefined, onTap = undefined, text, variant = 'filled', ...rest }: Props = $props();

    const VARIANT_CLASS: Record<ButtonVariant, string> = { filled: 'mpBtnFilled', tonal: 'mpBtnTonal', outlined: 'mpBtnOutlined', text: 'mpBtnText', danger: 'mpBtnDanger' };
    const buttonClass = $derived(['mpBtn', VARIANT_CLASS[variant], compact ? 'mpBtnCompact' : '', disabled ? 'mpBtnOff' : ''].filter(Boolean).join(' '));
</script>

<!-- a grid, not the native button: its label colour cannot fall back to a theme default (the black text on dark blue of the old settings) -->
<gridlayout
    class={buttonClass}
    accessibilityLabel={text}
    accessibilityRole={AccessibilityRole.Button}
    accessibilityState={disabled ? AccessibilityState.Disabled : undefined}
    accessible={true}
    isEnabled={!disabled}
    ontap={() => !disabled && onTap?.()}
    {...rest}>
    <gridlayout columns={icon ? 'auto,*' : '*'} horizontalAlignment="center" verticalAlignment="middle">
        {#if icon}
            <Icon class="mpBtnGlyph" col={0} name={icon} size={20} verticalAlignment="middle" />
        {/if}
        <label class="mpBtnLabel" col={icon ? 1 : 0} lineBreak="end" maxLines={1} {text} verticalAlignment="middle" />
    </gridlayout>
</gridlayout>
