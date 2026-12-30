<script lang="ts">
    import type { Snippet } from 'svelte';
    import Icon from './Icon.svelte';
    import { type Segment, segmentClass } from './segment';
    import ShapedIcon from './ShapedIcon.svelte';

    interface Props {
        title: string;
        subtitle?: string;
        /** The `ph-name` glyph in a shaped icon in front of the title. */
        icon?: string;
        /** The current value, at the end of the row. */
        value?: string;
        /** Shows the chevron of a row that opens a page. */
        chevron?: boolean;
        /** A line over the row: every row of a group but the first. */
        divider?: boolean;
        /** Position in its group (Android draws a group as tonal segments). */
        segment?: Segment;
        danger?: boolean;
        disabled?: boolean;
        onTap?: () => void;
        onLongPress?: () => void;
        /** Replaces the shaped icon (an avatar). */
        leading?: Snippet;
        /** Controls at the end of the row (a switch, buttons). */
        trailing?: Snippet;
        [key: string]: any;
    }
    const { chevron = false, danger = false, disabled = false, divider = false, icon = undefined, leading = undefined, onLongPress = undefined, onTap = undefined, segment = undefined, subtitle = undefined, title, trailing = undefined, value = undefined, ...rest }: Props = $props();
    const label = $derived([title, subtitle, value].filter(Boolean).join('. '));
    const dim = $derived(disabled ? 'mpDim' : '');
</script>

<gridlayout
    class={`${divider && !segment ? 'mpRow mpRowDivider' : 'mpRow'} ${segmentClass(segment)}`}
    accessibilityLabel={label}
    accessible={onTap !== undefined}
    columns="auto,*,auto,auto"
    isEnabled={!disabled}
    onlongPress={onLongPress}
    ontap={disabled ? undefined : onTap}
    rows="auto"
    {...rest}>
    {#if leading}
        <stacklayout col={0} marginRight={16} verticalAlignment="middle">{@render leading()}</stacklayout>
    {:else if icon}
        <ShapedIcon class={dim} col={0} {icon} marginRight={16} verticalAlignment="middle" />
    {/if}
    <stacklayout class="mpRowText" col={1}>
        <label class={`${danger ? 'mpRowTitle mpDanger' : 'mpRowTitle'} ${dim}`} text={title} textWrap={true} />
        {#if subtitle}
            <label class="mpRowSubtitle" text={subtitle} textWrap={true} />
        {/if}
    </stacklayout>
    {#if trailing}
        <stacklayout col={2} orientation="horizontal" verticalAlignment="middle">{@render trailing()}</stacklayout>
    {:else if value}
        <label class="mpRowValue" col={2} text={value} />
    {/if}
    {#if chevron}
        <Icon class="mpRowChevron" col={3} name="ph-caret-right" size={20} />
    {/if}
</gridlayout>
