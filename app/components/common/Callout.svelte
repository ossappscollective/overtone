<script lang="ts">
    import { AccessibilityRole } from '@nativescript/core';
    import Icon from './Icon.svelte';

    interface Props {
        /** The `ph-name` glyph written as a literal at the call site. */
        icon: string;
        text: string;
        /** The one thing the user can do about it ("Retry", "Sign in to Tidal"). */
        action?: string;
        onAction?: () => void;
        [key: string]: any;
    }
    const { action = undefined, icon, onAction = undefined, text, ...rest }: Props = $props();
</script>

<gridlayout class="mpCallout" accessibilityLabel={text} accessible={true} columns="auto,*,auto" rows="auto" {...rest}>
    <Icon class="mpCalloutIcon" col={0} name={icon} size={18} verticalAlignment="middle" />
    <label class="mpCalloutText" col={1} text={text} textWrap={true} verticalAlignment="middle" />
    {#if action}
        <label class="mpCalloutAction" accessibilityLabel={action} accessibilityRole={AccessibilityRole.Button} col={2} ontap={onAction} text={action} verticalAlignment="middle" />
    {/if}
</gridlayout>
