<script lang="ts">
    import { goBack } from '@shared/utils/svelte/ui';
    import { lastSubmissionText, pendingText } from '~/core/scrobble/view';
    import { connectListenBrainz, disconnectListenBrainz, hasListenBrainzToken, listenBrainzEnabled, listenBrainzUser, scrobbleStatus, submitPendingScrobbles } from '~/services/scrobble';
    import AppScreen from '../common/AppScreen.svelte';
    import Button from '../common/Button.svelte';
    import ListRow from '../common/ListRow.svelte';
    import SectionHeader from '../common/SectionHeader.svelte';
    import SwitchRow from '../common/SwitchRow.svelte';
    import { showToast } from '../common/toast';

    let draft = $state('');
    let busy = $state(false);
    let problem = $state('');
    let connected = $state(hasListenBrainzToken());

    async function validate() {
        if (!draft.trim() || busy) {
            return;
        }
        busy = true;
        problem = '';
        const check = await connectListenBrainz(draft);
        busy = false;
        if (check.kind === 'valid') {
            draft = '';
            connected = true;
            void showToast(`Connected as ${check.userName}`);
        } else {
            problem = check.kind === 'invalid' ? 'ListenBrainz does not know this token' : `Could not reach ListenBrainz: ${check.message}`;
        }
    }
    function disconnect() {
        disconnectListenBrainz();
        connected = false;
        problem = '';
        void showToast('ListenBrainz token removed');
    }
    async function submitPending() {
        if (!busy) {
            busy = true;
            const message = await submitPendingScrobbles();
            busy = false;
            void showToast(message);
        }
    }
</script>

<AppScreen large={true} onBack={() => goBack()} title="Scrobbling">
    <scrollview>
        <stacklayout paddingBottom={24}>
            <SectionHeader title="ListenBrainz" variant="label" />
            {#if connected}
                <ListRow icon="ph-user" onTap={undefined} segment="only" subtitle="The token is kept encrypted on this device" title={$listenBrainzUser ? `Connected as ${$listenBrainzUser}` : 'Token saved'}>
                    {#snippet trailing()}
                        <Button compact={true} onTap={disconnect} text="Remove" variant="outlined" />
                    {/snippet}
                </ListRow>
            {:else}
                <gridlayout class="mpCard" rows="auto">
                    <uitextfield autocapitalizationType="none" autocorrect={false} class="mpMono" hint="User token" secure={true} text={draft} ontextChange={(event) => (draft = event.value ?? '')} />
                </gridlayout>
                {#if problem}
                    <label class="mpNote mpDanger" text={problem} textWrap={true} />
                {/if}
                <gridlayout margin="12 16 0">
                    <Button disabled={busy || !draft.trim()} onTap={validate} text={busy ? 'Checking…' : 'Validate and save'} />
                </gridlayout>
                <label class="mpNote" text="Copy your user token from listenbrainz.org/settings. Every song you play, from any source, is submitted once you have heard half of it (at most four minutes); songs under 30 seconds are never submitted." textWrap={true} />
            {/if}

            {#if connected}
                <SectionHeader title="Submissions" variant="label" />
                <SwitchRow checked={$listenBrainzEnabled} icon="ph-broadcast" onChange={(value) => listenBrainzEnabled.set(value)} segment="first" subtitle="Playing now and every listen, whichever source played it" title="Scrobble to ListenBrainz" />
                <ListRow icon="ph-clock-counter-clockwise" segment="middle" subtitle={lastSubmissionText($scrobbleStatus, Date.now())} title="Last submission" />
                <ListRow disabled={busy || $scrobbleStatus.pending === 0 || !$listenBrainzEnabled} icon="ph-paper-plane-tilt" onTap={submitPending} segment="last" subtitle={pendingText($scrobbleStatus.pending)} title="Submit pending" />
                <label class="mpNote" text="Listens that could not be sent, because you were offline for example, wait here and go out with the next ones. Your play history on this device does not depend on this." textWrap={true} />
            {/if}
        </stacklayout>
    </scrollview>
</AppScreen>
