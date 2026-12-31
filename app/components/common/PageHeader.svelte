<script lang="ts">
    import type { Snippet } from 'svelte';
    import { isIOS } from '~/utils/platform';
    // The native app bar of every pushed screen (ui-appbar: MaterialToolbar on Android, the navigation bar on iOS). It must be a child of the `<appPage>` (AppScreen.svelte places it).
    interface Props {
        title: string;
        onBack: () => void;
        subtitle?: string;
        backgroundColor?: string;
        /** A page shown as a modal: a close x that cancels, instead of the back arrow. */
        modal?: boolean;
        /** The large app bar (a large title that collapses), for a top-level pushed screen. */
        large?: boolean;
        /** `<appBarItem>`s at the end of the bar (a "..." menu). */
        actions?: Snippet;
    }
    const { actions = undefined, backgroundColor = undefined, large = false, modal = false, onBack, subtitle = undefined, title }: Props = $props();
</script>

<appBar class="mpAppBar" {backgroundColor} scrollBehavior="lift" size={large ? 'large' : 'small'} {subtitle} subtitleFontFamily="Figtree-Regular" subtitleFontSize={13} titleFontFamily="Figtree-Bold" titleFontSize={22} {title}>
    <navigationButton class="mpBarIcon" icon={modal ? 'font://ph-x' : 'font://ph-arrow-left'} ontap={onBack} text={modal ? 'Cancel' : isIOS ? '' : 'Back'} />
    {@render actions?.()}
</appBar>
