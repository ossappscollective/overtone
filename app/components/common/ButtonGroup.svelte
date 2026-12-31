<script lang="ts">
    import { AccessibilityRole } from '@nativescript/core';
    import { isIOS, pick } from '~/utils/platform';
    import GlassButton from './GlassButton.svelte';
    import Icon from './Icon.svelte';

    export interface GroupButton {
        /** The `ph-name` glyph written as a literal at the call site. */
        icon: string;
        /** Spoken label; shown as text next to the glyph of the first (primary) button. */
        label: string;
        onTap: () => void;
        fill?: boolean;
    }
    interface Props {
        /** The first button is the primary one (it takes the free width); the others are round. */
        buttons: GroupButton[];
        [key: string]: any;
    }
    const { buttons, ...rest }: Props = $props();

    const height = pick(52, 56);
    const innerRadius = 8;
    // iOS: a capsule and round buttons. Android: a connected group, outer ends fully round, inner corners 8.
    const corners = (index: number) => {
        if (isIOS) {
            return { borderRadius: height / 2 };
        }
        const [left, right] = [index === 0 ? height / 2 : innerRadius, index === buttons.length - 1 ? height / 2 : innerRadius];
        return { borderTopLeftRadius: left, borderBottomLeftRadius: left, borderTopRightRadius: right, borderBottomRightRadius: right };
    };
</script>

<gridlayout columns={buttons.map((_, index) => (index === 0 ? '*' : 'auto')).join(',')} margin="0 20" rows="auto" {...rest}>
    {#each buttons as button, index (button.label)}
        {#if isIOS && index > 0}
            <GlassButton class="mpGroupButton mpGroupButtonRound" label={button.label} col={index} marginLeft={10} ontap={button.onTap} width={height} {...corners(index)}>
                <Icon fill={button.fill ?? false} horizontalAlignment="center" name={button.icon} size={22} verticalAlignment="middle" />
            </GlassButton>
        {:else}
        <gridlayout
            class={`${index === 0 ? 'mpGroupButton mpGroupButtonPrimary' : isIOS ? 'mpGroupButton mpGroupButtonRound' : 'mpGroupButton'}`}
            accessibilityLabel={button.label}
            accessibilityRole={AccessibilityRole.Button}
            accessible={true}
            col={index}
            marginLeft={index === 0 ? 0 : pick(10, 3)}
            ontap={button.onTap}
            width={index === 0 ? undefined : height}
            {...corners(index)}>
            <stacklayout horizontalAlignment="center" orientation="horizontal" verticalAlignment="middle">
                <Icon fill={button.fill ?? index === 0} marginRight={index === 0 ? 8 : 0} name={button.icon} size={22} verticalAlignment="middle" />
                {#if index === 0}
                    <label class="mpBtnLabel" text={button.label} verticalAlignment="middle" />
                {/if}
            </stacklayout>
        </gridlayout>
        {/if}
    {/each}
</gridlayout>
