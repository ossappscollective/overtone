<script lang="ts">
    import { AccessibilityRole } from '@nativescript/core';
    import { isAndroid } from '~/utils/platform';
    import Icon from './Icon.svelte';

    interface Props {
        title: string;
        /** Opens the full list. iOS: the whole header is tappable and shows a chevron. Android: a trailing "Show all" button. */
        onTap?: () => void;
        /** `label`: the small uppercase label that titles a group of settings. */
        variant?: 'title' | 'label';
        /** Text of the Android button. */
        actionText?: string;
        [key: string]: any;
    }
    const { actionText = 'Show all', onTap = undefined, title, variant = 'title', ...rest }: Props = $props();
</script>

{#if variant === 'label'}
    <label class="mpSectionLabel" accessibilityRole={AccessibilityRole.Header} text={title} {...rest} />
{:else}
    <gridlayout class="mpSectionHead" accessibilityRole={AccessibilityRole.Header} columns="auto,*,auto" ontap={isAndroid ? undefined : onTap} {...rest}>
        <label class="mpSectionTitle" lineBreak="end" maxLines={1} text={title} verticalAlignment="middle" />
        {#if onTap && !isAndroid}
            <Icon class="mpSectionChevron" col={1} horizontalAlignment="left" name="ph-caret-right" size={18} verticalAlignment="middle" />
        {:else if onTap}
            <label class="mpSectionAction" accessibilityLabel={`${actionText}: ${title}`} col={2} ontap={onTap} text={actionText} verticalAlignment="middle" />
        {/if}
    </gridlayout>
{/if}
