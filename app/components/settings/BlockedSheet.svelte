<script lang="ts">
    import { blockedContent, unblock } from '~/services/tidal/tidalSettings';
    import { isAndroid } from '~/utils/platform';
    import { windowInset } from '~/variables';
    import Button from '../common/Button.svelte';
    import Icon from '../common/Icon.svelte';
</script>

<!-- a bottom sheet is not inside a page: taps need a gesture root -->
<gesturerootview>
    <scrollview>
        <stacklayout class={isAndroid ? 'mpSheet' : ''} paddingBottom={$windowInset.bottom + 16}>
            <label class="mpSheetTitle mpSheetTitleRow" text="Blocked" />
            <label class="mpNote" text="The player skips what is blocked here, and searches and radios leave it out, whichever source it comes from." textWrap={true} />
            {#if !$blockedContent.length}
                <label class="mpNote" text="Nothing is blocked. Use Block artist or Block track in the menu of a song or an artist." textWrap={true} />
            {/if}
            {#each $blockedContent as entry (`${entry.kind}:${entry.keys[0]}`)}
                <gridlayout class="mpSheetOption" columns="auto,*,auto" rows="auto">
                    <Icon col={0} marginRight={14} name={entry.kind === 'artist' ? 'ph-user' : 'ph-music-notes-simple'} size={22} verticalAlignment="middle" />
                    <label class="mpSheetOptionText" col={1} lineBreak="end" maxLines={2} text={entry.name} verticalAlignment="middle" />
                    <Button col={2} compact={true} onTap={() => unblock(entry)} text="Unblock" variant="outlined" />
                </gridlayout>
            {/each}
        </stacklayout>
    </scrollview>
</gesturerootview>
