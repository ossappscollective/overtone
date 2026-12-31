<script lang="ts">
    import { AccessibilityRole } from '@nativescript/core';
    import { isIOS } from '~/utils/platform';
    import { windowInset } from '~/variables';
    import GlassButton from './GlassButton.svelte';
    import Icon from './Icon.svelte';

    export interface HeaderAction {
        /** The `ph-name` glyph written as a literal at the call site. */
        icon: string;
        /** Spoken label. */
        label: string;
        onTap: () => void;
    }
    interface Props {
        title: string;
        /** Round buttons at the right (glass on iOS, tonal on Android). */
        actions?: HeaderAction[];
        [key: string]: any;
    }
    const { actions = [], title, ...rest }: Props = $props();
</script>

<!-- Top-level large title. Android draws edge to edge, so the status bar inset is added; on iOS UIKit already insets the page (`windowInset.top` is 0). -->
<gridlayout class="mpLargeHeader" columns="*,auto" paddingBottom={isIOS ? 16 : 0} paddingTop={$windowInset.top + 8} rows="auto" {...rest}>
    <label class="mpLargeTitle" accessibilityRole={AccessibilityRole.Header} lineBreak="end" maxLines={1} text={title} verticalAlignment="middle" />
    <stacklayout col={1} orientation="horizontal" verticalAlignment="middle">
        {#each actions as action (action.label)}
            <GlassButton class="mpHeaderButton" label={action.label} ontap={action.onTap}>
                <Icon horizontalAlignment="center" name={action.icon} size={22} verticalAlignment="middle" />
            </GlassButton>
        {/each}
    </stacklayout>
</gridlayout>
