<script lang="ts">
    import { AccessibilityRole, AccessibilityState } from '@nativescript/core';
    import { tokenColors } from '~/helpers/tokens';
    import { isIOS } from '~/utils/platform';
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
    // iOS: filled, tonal and danger buttons are Liquid Glass (tinted for filled and danger); outlined and text stay flat
    const glass = $derived(isIOS && (variant === 'filled' || variant === 'tonal' || variant === 'danger'));
    const glassTint = $derived(variant === 'filled' ? $tokenColors.primary : variant === 'danger' ? $tokenColors.danger : undefined);
    const buttonClass = $derived(['mpBtn', VARIANT_CLASS[variant], compact ? 'mpBtnCompact' : '', disabled ? 'mpBtnOff' : ''].filter(Boolean).join(' '));
</script>

{#snippet content()}
    <gridlayout columns={icon ? 'auto,*' : '*'} horizontalAlignment="center" verticalAlignment="middle">
        {#if icon}
            <Icon class="mpBtnGlyph" col={0} name={icon} size={20} verticalAlignment="middle" />
        {/if}
        <label class="mpBtnLabel" col={icon ? 1 : 0} lineBreak="end" maxLines={1} {text} verticalAlignment="middle" />
    </gridlayout>
{/snippet}

<!-- a grid, not the native button: its label colour cannot fall back to a theme default (the black text on dark blue of the old settings) -->
{#if glass}
    <uisurface
        class={buttonClass}
        accessibilityLabel={text}
        accessibilityRole={AccessibilityRole.Button}
        accessibilityState={disabled ? AccessibilityState.Disabled : undefined}
        accessible={true}
        isEnabled={!disabled}
        ontap={() => !disabled && onTap?.()}
        tint={glassTint}
        {...rest}>
        {@render content()}
    </uisurface>
{:else}
    <gridlayout
        class={buttonClass}
        accessibilityLabel={text}
        accessibilityRole={AccessibilityRole.Button}
        accessibilityState={disabled ? AccessibilityState.Disabled : undefined}
        accessible={true}
        isEnabled={!disabled}
        ontap={() => !disabled && onTap?.()}
        {...rest}>
        {@render content()}
    </gridlayout>
{/if}
