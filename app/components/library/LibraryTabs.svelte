<script lang="ts">
    import { AccessibilityRole, AccessibilityState } from '@nativescript/core';
    import type { LibraryCategory } from '~/core/library/libraryView';
    import { LIBRARY_CATEGORIES } from '~/core/library/libraryView';
    import { isIOS } from '~/utils/platform';
    import SegmentedControl from '../common/SegmentedControl.svelte';

    interface Props {
        value: LibraryCategory;
        onSelect: (value: LibraryCategory) => void;
        [key: string]: any;
    }
    const { onSelect, value, ...rest }: Props = $props();
</script>

{#if isIOS}
    <SegmentedControl onSelect={(id) => onSelect(id as LibraryCategory)} options={LIBRARY_CATEGORIES.map((category) => ({ value: category.id, label: category.label }))} {value} {...rest} />
{:else}
    <!-- Android: text tabs, a 3 high primary line under the selected one over a hairline -->
    <gridlayout rows="auto" class="mpLibraryTabs" columns={LIBRARY_CATEGORIES.map(() => 'auto').join(',')} {...rest}>
        {#each LIBRARY_CATEGORIES as category, index (category.id)}
            {@const selected = category.id === value}
            <stacklayout accessibilityLabel={category.label} accessibilityRole={AccessibilityRole.Button} accessibilityState={selected ? AccessibilityState.Selected : undefined} accessible={true} col={index} ontap={() => onSelect(category.id)}>
                <label class={selected ? 'mpLibraryTab mpLibraryTabSelected' : 'mpLibraryTab'} text={category.label} />
                <stacklayout class={selected ? 'mpLibraryTabLine mpLibraryTabLineSelected' : 'mpLibraryTabLine'} />
            </stacklayout>
        {/each}
    </gridlayout>
{/if}
