<script lang="ts">
    import { closeBottomSheet } from '@nativescript-community/ui-bottomsheet/svelte5';
    import { Utils } from '@nativescript/core';
    import { untrack } from 'svelte';
    import { isAndroid, isIOS } from '~/utils/platform';
    import { windowInset } from '~/variables';
    import Button from '../common/Button.svelte';
    import Chip from '../common/Chip.svelte';
    import InputField from '../common/InputField.svelte';
    import { type PlaylistDraft, playlistForm } from './playlistForm';

    // New playlist and Edit playlist: two fields, so a sheet rather than the one-field prompt (docs/design/SCREENS.md, "Text input in Settings").
    interface Props {
        initial?: PlaylistDraft;
        chooseDestination?: boolean;
    }
    const { chooseDestination = false, initial = undefined }: Props = $props();

    let title = $state(untrack(() => initial?.title ?? ''));
    let description = $state(untrack(() => initial?.description ?? ''));
    let onTidal = $state(false);
    const form = $derived(playlistForm(initial, { title, description }));

    function save() {
        if (form.canSave) {
            Utils.dismissSoftInput();
            closeBottomSheet({ ...form.result, onTidal });
        }
    }
</script>

<!-- a bottom sheet is not inside a page: taps need a gesture root -->
<gesturerootview>
    <scrollview>
        <stacklayout class={isAndroid ? 'mpSheet' : ''} padding={`8 20 ${$windowInset.bottom + 16}`}>
            <gridlayout columns="*,auto" marginBottom={16} marginTop={isIOS ? 8 : 12} rows="auto">
                <label class="mpTokenTitle" lineBreak="end" maxLines={1} text={initial ? 'Edit playlist' : 'New playlist'} verticalAlignment="middle" />
                <label class="mpTokenCancel" accessibilityLabel="Cancel" col={1} ontap={() => closeBottomSheet(undefined)} text="Cancel" verticalAlignment="middle" />
            </gridlayout>
            <InputField autoFocus={!initial} icon="ph-playlist" label="Title" onChange={(value) => (title = value)} onSubmit={save} placeholder="Playlist name" value={title} />
            <InputField icon="ph-text-align-left" label="Description" marginTop={16} onChange={(value) => (description = value)} onSubmit={save} placeholder="Optional" value={description} />
            {#if chooseDestination}
                <label class="mpSectionLabel" margin="20 0 0" text="Where" />
                <stacklayout orientation="horizontal">
                    <Chip onTap={() => (onTidal = false)} selected={!onTidal} text="On this device" />
                    <Chip onTap={() => (onTidal = true)} selected={onTidal} text="On Tidal" />
                </stacklayout>
            {/if}
            <Button disabled={!form.canSave} marginTop={22} onTap={save} text={initial ? 'Save' : 'Create'} />
        </stacklayout>
    </scrollview>
</gesturerootview>
