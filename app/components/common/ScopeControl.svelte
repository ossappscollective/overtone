<script lang="ts">
    import { AccessibilityRole, AccessibilityState } from '@nativescript/core';
    import type { BrowseMode, SourceId } from '~/core/model/types';
    import { browseMode } from '~/services/settings';
    import { isIOS } from '~/utils/platform';
    import { tokenColors } from '~/helpers/tokens';
    import Icon from './Icon.svelte';
    import SegmentedControl from './SegmentedControl.svelte';

    interface Props {
        /** Defaults to the app-wide choice (`browseMode`): All = unified, the others = one source. */
        value?: BrowseMode;
        onSelect?: (value: BrowseMode) => void;
        /** Sources that cannot be chosen (offline mode disables Tidal and YouTube). */
        disabled?: SourceId[];
        [key: string]: any;
    }
    const { disabled = [], onSelect = undefined, value = undefined, ...rest }: Props = $props();

    const OPTIONS: { value: BrowseMode; label: string; dot?: string }[] = [
        { value: 'unified', label: 'All' },
        { value: 'tidal', label: 'Tidal', dot: 'mpSourceTidal' },
        { value: 'youtube', label: 'YouTube', dot: 'mpSourceYouTube' },
        { value: 'local', label: 'Local', dot: 'mpSourceLocal' }
    ];
    const iosOptions = $derived(
        OPTIONS.map((option) => ({
            value: option.value,
            label: option.label,
            dots: option.value === 'unified' ? [$tokenColors.sourceTidal, $tokenColors.sourceYouTube, $tokenColors.sourceLocal] : [option.value === 'tidal' ? $tokenColors.sourceTidal : option.value === 'youtube' ? $tokenColors.sourceYouTube : $tokenColors.sourceLocal]
        }))
    );
    const current = $derived(value ?? $browseMode);
    const isDisabled = (option: BrowseMode) => option !== 'unified' && disabled.includes(option);
    const select = (option: BrowseMode) => {
        if (isDisabled(option)) {
            return;
        }
        if (onSelect) {
            onSelect(option);
        } else {
            browseMode.set(option);
        }
    };
</script>

{#if isIOS}
    <!-- iOS: the system segmented control (Liquid Glass, animated thumb); its segments carry the source dots as drawn images -->
    <SegmentedControl class="mpScope" glass={true} onSelect={(option) => select(option as BrowseMode)} options={iosOptions} value={current} {...rest} />
{:else}
    <scrollview class="mpScope" orientation="horizontal" scrollBarIndicatorVisible={false} {...rest}>
        <stacklayout orientation="horizontal">
            {#each OPTIONS as option (option.value)}
                {@const selected = current === option.value}
                <stacklayout
                    class={selected ? 'mpScopeChip mpScopeChipSelected' : 'mpScopeChip'}
                    accessibilityLabel={option.label}
                    accessibilityRole={AccessibilityRole.Button}
                    accessibilityState={selected ? AccessibilityState.Selected : undefined}
                    accessible={true}
                    opacity={isDisabled(option.value) ? 0.38 : 1}
                    orientation="horizontal"
                    ontap={() => select(option.value)}>
                    {#if selected}
                        <Icon marginRight={6} name="ph-check" size={18} verticalAlignment="middle" />
                    {:else if option.dot}
                        <stacklayout class={`mpSourceDot ${option.dot}`} height={8} marginRight={8} verticalAlignment="middle" width={8} />
                    {:else}
                        <stacklayout marginRight={8} orientation="horizontal" verticalAlignment="middle">
                            <stacklayout class="mpSourceDot mpSourceTidal" height={6} width={6} />
                            <stacklayout class="mpSourceDot mpSourceYouTube" height={6} marginLeft={-2} width={6} />
                            <stacklayout class="mpSourceDot mpSourceLocal" height={6} marginLeft={-2} width={6} />
                        </stacklayout>
                    {/if}
                    <label class="mpScopeChipLabel" text={option.label} verticalAlignment="middle" />
                </stacklayout>
            {/each}
        </stacklayout>
    </scrollview>
{/if}
