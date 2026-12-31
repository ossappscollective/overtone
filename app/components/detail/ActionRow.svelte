<script lang="ts">
    import type { Snippet } from 'svelte';
    import { AccessibilityRole } from '@nativescript/core';
    import { MEDIUM } from '~/helpers/raise';
    import { tokenColors } from '~/helpers/tokens';
    import { isAndroid, isIOS, pick } from '~/utils/platform';
    import GlassButton from '../common/GlassButton.svelte';
    import Icon from '../common/Icon.svelte';

    export interface RoundAction {
        /** The `ph-name` glyph written as a literal at the call site. */
        icon: string;
        label: string;
        onTap: (event: { object: unknown }) => void;
        /** The filled glyph in `primary`: a heart that is on. */
        active?: boolean;
        /** The glyph when active, written as a literal too (`ph-fill-heart`). */
        activeIcon?: string;
    }
    interface Props {
        /** The round buttons at the left (heart, download, "..."). */
        actions: RoundAction[];
        onShuffle: () => void;
        onPlay: () => void;
        disabled?: boolean;
        /** Before the round buttons: the "Add songs" pill of a playlist. */
        lead?: Snippet;
        [key: string]: any;
    }
    const { actions, disabled = false, lead = undefined, onPlay, onShuffle, ...rest }: Props = $props();
    const round = pick(46, 48);
    const play = pick(52, 68);
</script>

<!-- the room under the buttons is for their shadow, a list cell clips it -->
<gridlayout columns="auto,*,auto,auto" margin="16 20 0" opacity={disabled ? 0.38 : 1} paddingBottom={isIOS ? 18 : 0} {...rest}>
    <stacklayout orientation="horizontal" verticalAlignment="middle">
        {@render lead?.()}
        {#each actions as action (action.label)}
            <GlassButton class="mpActionRound" label={action.label} height={round} marginRight={10} ontap={action.onTap} width={round}>
                <Icon color={action.active ? $tokenColors.primary : undefined} fill={action.active} horizontalAlignment="center" name={action.active && action.activeIcon ? action.activeIcon : action.icon} size={22} verticalAlignment="middle" />
            </GlassButton>
        {/each}
    </stacklayout>
    <GlassButton class="mpActionRound" label="Shuffle" col={2} height={52} ontap={() => !disabled && onShuffle()} verticalAlignment="middle" width={52}>
        <Icon horizontalAlignment="center" name="ph-shuffle" size={22} verticalAlignment="middle" />
    </GlassButton>
    {#if isIOS}
        <GlassButton class="mpActionPlay" elevation={MEDIUM} label="Play" col={3} height={play} marginLeft={10} ontap={() => !disabled && onPlay()} tint={$tokenColors.primary} verticalAlignment="middle" width={play}>
            <Icon fill={true} horizontalAlignment="center" name="ph-fill-play" size={28} verticalAlignment="middle" />
        </GlassButton>
    {:else}
        <gridlayout class={isAndroid ? 'mpActionPlay mpCookie8' : 'mpActionPlay'} accessibilityLabel="Play" accessibilityRole={AccessibilityRole.Button} accessible={true} col={3} height={play} marginLeft={10} ontap={() => !disabled && onPlay()} verticalAlignment="middle" width={play}>
            <Icon fill={true} horizontalAlignment="center" name="ph-fill-play" size={isAndroid ? 30 : 28} verticalAlignment="middle" />
        </gridlayout>
    {/if}
</gridlayout>
