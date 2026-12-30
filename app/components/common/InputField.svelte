<script lang="ts">
    import { AccessibilityRole } from '@nativescript/core';
    import { isAndroid, isIOS } from '~/utils/platform';
    import { readClipboardText } from './clipboard';
    import Icon from './Icon.svelte';

    interface Props {
        label: string;
        value: string;
        onChange: (value: string) => void;
        placeholder?: string;
        /** Masked, with the eye toggle, and the Paste pill while empty. */
        secret?: boolean;
        /** The border and the label go `danger`. */
        error?: boolean;
        keyboardType?: 'url' | 'email' | 'number';
        /** `ph-name` glyph written as a literal; shown on iOS only (leading glyph of the filled field). */
        icon?: string;
        autoFocus?: boolean;
        /** The keyboard's action key (Done). */
        onSubmit?: () => void;
        [key: string]: any;
    }
    const { autoFocus = false, error = false, icon = undefined, keyboardType = undefined, label, onChange, onSubmit = undefined, placeholder = '', secret = false, value, ...rest }: Props = $props();

    let focused = $state(false);
    let revealed = $state(false);
    let field = $state.raw<any>();
    const masked = $derived(secret && !revealed);

    function paste() {
        const text = readClipboardText()?.trim();
        if (text) {
            onChange(text);
        }
    }
    function focusField() {
        field?.focus?.();
    }
    $effect(() => {
        if (autoFocus && field) {
            // the sheet is still sliding in: the keyboard needs the field attached to the window
            setTimeout(focusField, 350);
        }
    });

    const boxClass = $derived(['mpField', focused ? 'mpFieldFocused' : '', error ? 'mpFieldError' : ''].filter(Boolean).join(' '));
</script>

<!-- iOS: uppercase label above a filled field. Android: outlined field, the label floats on the border (a notch of the sheet colour). -->
<gridlayout class="mpFieldWrap" rows="auto,auto" {...rest}>
    {#if isIOS}
        <label class={error ? 'mpFieldLabel mpFieldLabelError' : 'mpFieldLabel'} text={label} />
    {/if}
    <gridlayout class={boxClass} columns={isIOS && icon ? 'auto,*,auto,auto' : '*,auto,auto'} row={isIOS ? 1 : 0} rows="*">
        {#if isIOS && icon}
            <Icon class="mpFieldGlyph" col={0} name={icon} size={20} verticalAlignment="middle" />
        {/if}
        <uitextfield
            bind:this={field}
            accessibilityLabel={label}
            autocapitalizationType="none"
            autocorrect={false}
            class={secret && value ? 'mpFieldInput mpFieldInputSecret' : 'mpFieldInput'}
            col={isIOS && icon ? 1 : 0}
            floating={false}
            hint={placeholder}
            keyboardType={keyboardType}
            onblur={() => (focused = false)}
            onfocus={() => (focused = true)}
            onreturnPress={() => onSubmit?.()}
            returnKeyType="done"
            ontextChange={(event) => onChange(event.value ?? '')}
            secure={masked}
            text={value}
            variant="none"
            verticalAlignment="middle" />
        {#if secret && !value}
            <gridlayout class="mpFieldPaste" accessibilityLabel="Paste" accessibilityRole={AccessibilityRole.Button} accessible={true} col={isIOS && icon ? 2 : 1} columns="auto,auto" ontap={paste} verticalAlignment="middle">
                <Icon class="mpFieldPasteGlyph" col={0} name="ph-clipboard-text" size={16} verticalAlignment="middle" />
                <label class="mpFieldPasteText" col={1} text="Paste" verticalAlignment="middle" />
            </gridlayout>
        {:else if value}
            <stacklayout col={isIOS && icon ? 2 : 1} orientation="horizontal" verticalAlignment="middle">
                {#if secret}
                    <Icon class="mpFieldAction" accessibilityLabel={revealed ? 'Hide' : 'Show'} accessibilityRole={AccessibilityRole.Button} decorative={false} name={revealed ? 'ph-eye-slash' : 'ph-eye'} ontap={() => (revealed = !revealed)} size={22} />
                {/if}
                <Icon class="mpFieldAction" accessibilityLabel="Clear" accessibilityRole={AccessibilityRole.Button} decorative={false} name="ph-x" ontap={() => onChange('')} size={20} />
            </stacklayout>
        {/if}
    </gridlayout>
    {#if isAndroid}
        <label class={error ? 'mpFieldFloat mpFieldFloatError' : focused ? 'mpFieldFloat mpFieldFloatFocused' : 'mpFieldFloat'} horizontalAlignment="left" row={0} text={label} verticalAlignment="top" />
    {/if}
</gridlayout>
