<script lang="ts">
    import { confirm } from '@nativescript-community/ui-dialogs';
    import { goBack } from '@shared/utils/svelte/ui';
    import { checkedText, lastSubmissionText, maskedToken, pendingText, serverName, settingsUrl } from '~/core/scrobble/view';
    import {
        disconnectListenBrainz,
        hasListenBrainzToken,
        listenBrainzCheckedAt,
        listenBrainzEnabled,
        listenBrainzServer,
        listenBrainzTokenHint,
        listenBrainzUser,
        saveListenBrainzConnection,
        scrobbleStatus,
        submitPendingScrobbles,
        testListenBrainzConnection
    } from '~/services/scrobble';
    import { pick } from '~/utils/platform';
    import AppScreen from '../common/AppScreen.svelte';
    import Button from '../common/Button.svelte';
    import Icon from '../common/Icon.svelte';
    import ListRow from '../common/ListRow.svelte';
    import SectionHeader from '../common/SectionHeader.svelte';
    import SwitchRow from '../common/SwitchRow.svelte';
    import { showToast } from '../common/toast';
    import { openTokenSheet } from './openTokenSheet';

    let busy = $state(false);
    let connected = $state(hasListenBrainzToken());
    const name = $derived(serverName($listenBrainzServer));

    async function editConnection() {
        const saved = await openTokenSheet({
            title: 'ListenBrainz',
            icon: 'ph-broadcast',
            description: `Paste your user token from your ListenBrainz profile settings. It is checked first, then stays on this device, in the ${pick('Keychain', 'Android Keystore')}. Running your own server? Enter its address too.`,
            sourceName: name,
            helpUrl: settingsUrl($listenBrainzServer),
            fields: [
                { key: 'server', label: 'Server', placeholder: 'listenbrainz.org', keyboardType: 'url', hint: 'Leave empty for the official server. Self hosted: https://your-server', initial: name === 'listenbrainz.org' ? '' : $listenBrainzServer },
                { key: 'token', label: 'User token', placeholder: 'Paste your token', secret: true, required: true, hint: 'A 36 character token, shown once you are signed in on the web site.' }
            ],
            validate: (values) => saveListenBrainzConnection({ server: values.server ?? '', token: values.token ?? '' })
        });
        if (saved) {
            connected = true;
            void showToast(`Connected as ${$listenBrainzUser}`);
        }
    }
    async function test() {
        if (busy) {
            return;
        }
        busy = true;
        const message = await testListenBrainzConnection();
        busy = false;
        void showToast(message);
    }
    async function disconnect() {
        const sure = await confirm({ title: 'Disconnect ListenBrainz?', message: 'The token is removed from this device. Listens waiting to be sent stay queued until you connect again.', okButtonText: 'Disconnect', cancelButtonText: 'Cancel' });
        if (sure) {
            disconnectListenBrainz();
            connected = false;
            void showToast('ListenBrainz disconnected');
        }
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

<AppScreen large={true} onBack={() => goBack()} title="ListenBrainz">
    <scrollview>
        <stacklayout paddingBottom={24}>
            <gridlayout class="mpCard mpAccountCard" accessibilityLabel={connected ? `Connected as ${$listenBrainzUser}` : 'Not connected'} accessible={true} columns="auto,*,auto" rows="auto">
                <gridlayout class="mpShaped mpShapedStrong mpAvatar" height={56} width={56}>
                    {#if connected && $listenBrainzUser}
                        <label class="mpAvatarLetter" horizontalAlignment="center" text={$listenBrainzUser.slice(0, 1).toUpperCase()} verticalAlignment="middle" />
                    {:else}
                        <Icon class="mpAvatarGlyph" horizontalAlignment="center" name="ph-broadcast" size={28} verticalAlignment="middle" />
                    {/if}
                </gridlayout>
                <stacklayout col={1} marginLeft={16} verticalAlignment="middle">
                    <label class="mpHead mpAccountName" lineBreak="end" maxLines={1} text={connected ? ($listenBrainzUser || 'Token saved') : 'ListenBrainz'} />
                    <label class="mpRowSubtitle" lineBreak="end" maxLines={1} text={connected ? name : 'Submit what you play'} />
                </stacklayout>
                {#if connected}
                    <gridlayout class="mpConnectedPill" col={2} columns="auto,auto" verticalAlignment="middle">
                        <Icon class="mpConnectedPillGlyph" name="ph-check-circle" size={14} verticalAlignment="middle" />
                        <label class="mpConnectedPillText" col={1} marginLeft={4} text="Connected" verticalAlignment="middle" />
                    </gridlayout>
                {/if}
            </gridlayout>

            {#if connected}
                <SectionHeader title="Scrobbling" variant="label" />
                <SwitchRow checked={$listenBrainzEnabled} icon="ph-broadcast" onChange={(value) => listenBrainzEnabled.set(value)} segment="first" subtitle="Playing now and every listen, whichever source played it" title="Scrobble to ListenBrainz" />
                <ListRow icon="ph-clock-counter-clockwise" segment="middle" subtitle={lastSubmissionText($scrobbleStatus, Date.now())} title="Last submission" />
                <ListRow disabled={busy || $scrobbleStatus.pending === 0 || !$listenBrainzEnabled} icon="ph-paper-plane-tilt" onTap={submitPending} segment="last" subtitle={pendingText($scrobbleStatus.pending)} title="Submit pending" />
            {/if}

            <SectionHeader title="Advanced" variant="label" />
            <ListRow chevron={true} icon="ph-key" onTap={editConnection} segment="first" subtitle={connected ? `${maskedToken($listenBrainzTokenHint)} · ${checkedText($listenBrainzCheckedAt, Date.now())}` : 'Not set'} title="User token" />
            <ListRow chevron={true} icon="ph-globe" onTap={editConnection} segment={connected ? 'middle' : 'last'} title="Server" value={name} />
            {#if connected}
                <ListRow disabled={busy} icon="ph-check-circle" onTap={test} segment="last" title="Test connection">
                    {#snippet trailing()}
                        <label class="mpRowAction" text={busy ? '…' : 'Run'} verticalAlignment="middle" />
                    {/snippet}
                </ListRow>
            {/if}
            <label class="mpNote" text={connected ? 'Listens that could not be sent, because you were offline for example, wait and go out with the next ones. Your play history on this device does not depend on this.' : 'Every song you play, from any source, is submitted once you have heard half of it (at most four minutes); songs under 30 seconds never are.'} textWrap={true} />

            {#if connected}
                <gridlayout margin="16 16 0">
                    <Button onTap={disconnect} text="Disconnect ListenBrainz" variant="danger" />
                </gridlayout>
            {/if}
        </stacklayout>
    </scrollview>
</AppScreen>
