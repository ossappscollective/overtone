<script lang="ts">
    import { View } from '@nativescript/core';
    import { tokenColors } from '~/helpers/tokens';
    import { type Segment, segmentClass } from './segment';
    import ShapedIcon from './ShapedIcon.svelte';
    import { tintSwitch } from './switchColors';

    interface Props {
        title: string;
        subtitle?: string;
        icon?: string;
        checked: boolean;
        disabled?: boolean;
        divider?: boolean;
        /** Position in its group (Android draws a group as tonal segments). */
        segment?: Segment;
        onChange?: (value: boolean) => void;
        [key: string]: any;
    }
    const { checked, disabled = false, divider = false, icon = undefined, onChange = undefined, segment = undefined, subtitle = undefined, title, ...rest }: Props = $props();
    // the MaterialSwitch takes its colours from the activity theme, which does not follow the app theme: the tokens are applied by hand
    let switchView = $state.raw<View | undefined>();
    $effect(() => tintSwitch(switchView, checked ? { track: $tokenColors.primary, thumb: $tokenColors.onPrimary, ring: $tokenColors.primary } : { track: $tokenColors.surface3, thumb: $tokenColors.ink3, ring: $tokenColors.ink3 }));
</script>

<gridlayout class={`${divider && !segment ? 'mpRow mpRowDivider' : 'mpRow'} ${segmentClass(segment)}`} columns={icon ? 'auto,*,auto' : '*,auto'} rows="auto" {...rest}>
    {#if icon}
        <ShapedIcon class={disabled ? 'mpDim' : ''} col={0} {icon} marginRight={16} verticalAlignment="middle" />
    {/if}
    <stacklayout class={disabled ? 'mpRowText mpDim' : 'mpRowText'} accessibilityHidden={true} col={icon ? 1 : 0} marginRight={16}>
        <label class="mpRowTitle" text={title} textWrap={true} />
        {#if subtitle}
            <label class="mpRowSubtitle" text={subtitle} textWrap={true} />
        {/if}
    </stacklayout>
    <uiswitch class="mpSwitch" onloaded={(event) => event.object instanceof View && (switchView = event.object)} accessibilityHint={subtitle} accessibilityLabel={title} {checked} col={icon ? 2 : 1} isEnabled={!disabled} oncheckedChange={(event) => event.value !== checked && onChange?.(!!event.value)} verticalAlignment="middle" />
</gridlayout>
