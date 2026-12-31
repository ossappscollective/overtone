<script lang="ts">
    import { confirm } from '@nativescript-community/ui-dialogs';
    import { goBack, navigate } from '@shared/utils/svelte/ui';
    import { onMount } from 'svelte';
    import { NORMALISATIONS, type Normalisation, optionOf } from '~/core/settings/audio';
    import { planLine } from '~/core/tidal/account';
    import { CACHE_SIZES_MB, blockedSummary, cacheLabel, clientIdValue, prefetchLabel, secretLine } from '~/core/tidal/view';
    import { syncTidalNow } from '~/services/library';
    import { normalisation, streamQuality } from '~/services/settings';
    import { clearCustomTidalClient, hasCustomTidalClient, tidalClientCheckedAt, tidalClientHint } from '~/services/tidal/customClient';
    import { downloadTidalTier, favouritesWifiOnly } from '~/services/download/downloadSettings';
    import { lyricsUseLrclib, lyricsWordSync } from '~/services/library/lyrics';
    import { confirmLogout } from '~/services/tidal/logoutDialog';
    import { loginWithFeedback, tidalLoginBusy, tidalSession } from '~/services/tidal/TidalLoginService';
    import { refreshTidalAccount, saveTidalClient, testTidalConnection } from '~/services/tidal/tidalAccount';
    import {
        allowExplicit,
        alphanumericKeys,
        alwaysPlayOfflineAtmos,
        autoplay,
        blockedContent,
        cacheSizeMb,
        handleTidalLinks,
        ignoreSubscriptionLimits,
        playerBackground,
        preferAtmosDownload,
        preferAtmosStream,
        prefetchTracks,
        saveFavouritesOffline,
        showAudioMetadata,
        tidalHighestTier,
        tidalName,
        tidalPlan
    } from '~/services/tidal/tidalSettings';
    import { TIDAL } from '~/sources/tidal/config';
    import { pick } from '~/utils/platform';
    import AppScreen from '../common/AppScreen.svelte';
    import Button from '../common/Button.svelte';
    import Icon from '../common/Icon.svelte';
    import ListRow from '../common/ListRow.svelte';
    import SectionHeader from '../common/SectionHeader.svelte';
    import SwitchRow from '../common/SwitchRow.svelte';
    import { showToast } from '../common/toast';
    import { openBlockedSheet } from './openBlockedSheet';
    import { openTokenSheet } from './openTokenSheet';
    import { pickOption } from './pickOption';
    import { pickQuality } from './pickQuality';

    const BUILT_IN_SECRET = TIDAL_DEVICE_CLIENT_SECRET.length > 0;

    let busy = $state(false);
    let customClient = $state(hasCustomTidalClient());
    let now = $state(Date.now());
    const signedIn = $derived($tidalSession.loggedIn);
    const streamingSummary = $derived(`Wi-Fi: ${optionOf('tidal', $streamQuality.tidal.wifi).label} · Mobile: ${optionOf('tidal', $streamQuality.tidal.mobile).label}`);
    const tierName = $derived($tidalHighestTier ? optionOf('tidal', $tidalHighestTier).label : '');
    const planDetail = $derived(!$tidalPlan ? 'Not read yet' : $tidalHighestTier ? `${$tidalPlan} · up to ${tierName}` : $tidalPlan);
    const normalisationLabel = $derived(NORMALISATIONS.find((entry) => entry.id === $normalisation)?.label ?? 'Off');

    onMount(() => {
        void refreshTidalAccount();
    });

    async function openAudio() {
        const AudioSettingsPage = (await import('./AudioSettingsPage.svelte')).default;
        navigate({ page: AudioSettingsPage });
    }
    async function chooseDownloadQuality() {
        const tier = await pickQuality('tidal', 'Download quality', $downloadTidalTier);
        if (tier) {
            downloadTidalTier.set(tier);
        }
    }
    async function chooseNormalisation() {
        const chosen = await pickOption(
            'Normalise volume',
            NORMALISATIONS.map((entry) => ({ value: entry.id, label: entry.label, detail: entry.id === 'off' ? 'Every track plays at its own level' : entry.id === 'track' ? 'Loud tracks play a little quieter, using each track\'s ReplayGain' : 'Keeps the loudness differences inside an album' })),
            $normalisation
        );
        if (chosen) {
            normalisation.set(chosen as Normalisation);
        }
    }
    async function choosePrefetch() {
        const chosen = await pickOption('Prefetch tracks', [
            { value: '0', label: 'Off', detail: 'Each track is prepared when its turn comes' },
            { value: '1', label: 'Next track', detail: 'The next track is prepared while this one plays, so it starts with no gap' },
            ...[2, 3, 5, 10].map((count) => ({ value: String(count), label: prefetchLabel(count), detail: 'The tracks after the next one are resolved ahead and their first seconds fetched into the cache' }))
        ], String($prefetchTracks));
        if (chosen) {
            prefetchTracks.set(Number(chosen));
        }
    }
    async function chooseCache() {
        const chosen = await pickOption(
            'Cache size',
            CACHE_SIZES_MB.map((size) => ({ value: String(size), label: cacheLabel(size) })),
            String($cacheSizeMb)
        );
        if (chosen) {
            cacheSizeMb.set(Number(chosen));
            void showToast('The new size applies when the app starts again');
        }
    }
    async function chooseBackground() {
        const chosen = await pickOption(
            'Player background',
            [
                { value: 'color', label: 'Color', detail: 'The colour of the cover fades in from the top' },
                { value: 'blur', label: 'Blur', detail: 'The cover itself, blurred' }
            ],
            $playerBackground
        );
        if (chosen) {
            playerBackground.set(chosen === 'blur' ? 'blur' : 'color');
        }
    }
    async function editClient() {
        const saved = await openTokenSheet({
            title: 'Tidal client',
            icon: 'ph-identification-card',
            description: `Paste the secret of your own Tidal client. The code sign in, and the refresh of what it signed in, use it instead of the built-in client. The client ID is checked with Tidal first; Tidal cannot tell a wrong secret from a good one until a sign in uses it, so the secret shows as not checked until then. It stays on this device, in the ${pick('Keychain', 'Android Keystore')}. Only a client Tidal allows for sign in with a code works.`,
            sourceName: 'Tidal',
            helpUrl: 'https://developer.tidal.com/dashboard',
            fields: [
                { key: 'secret', label: 'Client secret', placeholder: 'Paste the secret', secret: true, required: true, hint: 'Shown once, in the dashboard of your Tidal client.' },
                { key: 'clientId', label: 'Client ID', placeholder: TIDAL.deviceClientId, hint: 'Leave empty to keep the built-in client ID.' }
            ],
            validate: (values) => saveTidalClient({ clientId: values.clientId ?? '', secret: values.secret ?? '' })
        });
        if (saved) {
            customClient = true;
            now = Date.now();
            void showToast('Tidal accepted the client');
        }
    }
    async function useBuiltIn() {
        if (await confirm({ title: 'Use the built-in client?', message: 'The client secret you entered is removed from this device. You stay signed in.', okButtonText: 'Use built-in', cancelButtonText: 'Cancel' })) {
            clearCustomTidalClient();
            customClient = false;
            void showToast('Using the built-in client');
        }
    }
    async function test() {
        if (busy) {
            return;
        }
        busy = true;
        const message = await testTidalConnection();
        busy = false;
        now = Date.now();
        void showToast(message);
    }
    async function openAccount() {
        const AccountPage = (await import('./AccountPage.svelte')).default;
        navigate({ page: AccountPage });
    }
    const signOut = () => void confirmLogout();
</script>

<AppScreen large={true} onBack={() => goBack()} title="Tidal">
    <scrollview>
        <stacklayout paddingBottom={24}>
            <gridlayout class="mpCard mpAccountCard" accessibilityLabel={signedIn ? `Tidal, ${$tidalName || 'signed in'}, connected` : 'Tidal, not signed in'} accessible={true} columns="auto,*,auto" rows="auto">
                <gridlayout class="mpShaped mpShapedStrong mpAvatar" height={56} width={56}>
                    <label class="mpAvatarLetter" horizontalAlignment="center" text={signedIn && $tidalName ? $tidalName.slice(0, 1).toUpperCase() : 'T'} verticalAlignment="middle" />
                </gridlayout>
                <stacklayout col={1} marginLeft={16} verticalAlignment="middle">
                    <label class="mpHead mpAccountName" lineBreak="end" maxLines={1} text={signedIn ? ($tidalName || 'Tidal') : 'Tidal'} />
                    <label class="mpRowSubtitle" lineBreak="end" maxLines={1} text={signedIn ? planLine($tidalPlan || undefined, $tidalSession.countryCode) : 'Not signed in'} />
                </stacklayout>
                {#if signedIn}
                    <gridlayout class="mpConnectedPill" col={2} columns="auto,auto" verticalAlignment="middle">
                        <Icon class="mpConnectedPillGlyph" name="ph-check-circle" size={14} verticalAlignment="middle" />
                        <label class="mpConnectedPillText" col={1} marginLeft={4} text="Connected" verticalAlignment="middle" />
                    </gridlayout>
                {/if}
            </gridlayout>

            {#if !signedIn}
                <gridlayout margin="16 16 0" rows="auto,auto">
                    <Button disabled={$tidalLoginBusy} onTap={() => void loginWithFeedback()} text="Sign in to Tidal" />
                    <Button disabled={$tidalLoginBusy} marginTop={8} onTap={() => void loginWithFeedback('browser')} row={1} text="Sign in with the browser" variant="outlined" />
                </gridlayout>
            {/if}

            <SectionHeader title="Account" variant="label" />
            {#if signedIn}
                <ListRow chevron={true} icon="ph-crown-simple" onTap={openAccount} segment="first" subtitle={planDetail} title="Your plan" />
            {/if}
            <ListRow chevron={true} icon="ph-waveform" onTap={openAudio} segment={signedIn ? 'middle' : 'first'} subtitle={streamingSummary} title="Streaming quality" />
            <ListRow chevron={true} icon="ph-download-simple" onTap={chooseDownloadQuality} segment="middle" title="Download quality" value={optionOf('tidal', $downloadTidalTier).label} />
            <SwitchRow checked={$preferAtmosStream} icon="ph-headphones" onChange={(value) => preferAtmosStream.set(value)} segment="middle" subtitle="Plays the Atmos version of a track that has one. Only from High quality up" title="Prefer Dolby Atmos for streaming" />
            <SwitchRow checked={$preferAtmosDownload} icon="ph-headphones" onChange={(value) => preferAtmosDownload.set(value)} segment="middle" subtitle="Saves the Atmos version of a track that has one. Only from High quality up" title="Prefer Dolby Atmos for downloads" />
            <SwitchRow checked={$alwaysPlayOfflineAtmos} icon="ph-headphones" onChange={(value) => alwaysPlayOfflineAtmos.set(value)} segment="middle" subtitle="Plays a downloaded Atmos file even below High quality. Off, it streams instead" title="Always play downloaded Atmos files" />
            <SwitchRow checked={$ignoreSubscriptionLimits} icon="ph-lock-open" onChange={(value) => ignoreSubscriptionLimits.set(value)} segment="last" subtitle="Offer every quality tier, whatever your plan reports. Tidal may refuse one" title="Ignore subscription limits" />

            <SectionHeader title="Content" variant="label" />
            <SwitchRow checked={$allowExplicit} icon="ph-prohibit" onChange={(value) => allowExplicit.set(value)} segment="first" subtitle="Off: tracks with the E badge are skipped, and left out of searches and radios" title="Allow explicit content" />
            <SwitchRow checked={true} disabled={true} icon="ph-robot" segment="middle" subtitle="Tidal does not mark AI music in the data this app receives yet, so it cannot be filtered" title="Allow AI content" />
            <ListRow chevron={true} icon="ph-user-minus" onTap={openBlockedSheet} segment="last" subtitle={blockedSummary($blockedContent)} title="Blocked" />

            <SectionHeader title="Playback" variant="label" />
            <SwitchRow checked={$autoplay} icon="ph-infinity" onChange={(value) => autoplay.set(value)} segment="first" subtitle="Keep playing similar tracks when your queue ends" title="Autoplay" />
            <ListRow chevron={true} icon="ph-speaker-high" onTap={chooseNormalisation} segment="middle" subtitle="Plays loud tracks a little quieter, using the ReplayGain of Tidal" title="Normalise volume" value={normalisationLabel} />
            <ListRow chevron={true} icon="ph-fast-forward" onTap={choosePrefetch} segment="middle" subtitle="Prepares the next tracks while one plays" title="Prefetch tracks" value={prefetchLabel($prefetchTracks)} />
            <ListRow chevron={true} icon="ph-database" onTap={chooseCache} segment="last" subtitle="Disk cache of covers, pages and what the server lets be cached. Applies at the next start" title="Cache size" value={cacheLabel($cacheSizeMb)} />

            <SectionHeader title="Display" variant="label" />
            <ListRow chevron={true} icon="ph-paint-brush" onTap={chooseBackground} segment="first" subtitle="How Now playing is painted" title="Player background" value={$playerBackground === 'blur' ? 'Blur' : 'Color'} />
            <SwitchRow checked={$showAudioMetadata} icon="ph-metronome" onChange={(value) => showAudioMetadata.set(value)} segment="middle" subtitle="Show BPM and key in track lists, when Tidal has them" title="Audio metadata" />
            <SwitchRow checked={$alphanumericKeys} disabled={!$showAudioMetadata} icon="ph-music-notes" onChange={(value) => alphanumericKeys.set(value)} segment="last" subtitle="Keys as 8A rather than Am" title="Alphanumeric keys" />

            <SectionHeader title="General" variant="label" />
            <SwitchRow checked={$saveFavouritesOffline} disabled={!signedIn} icon="ph-heart" onChange={(value) => saveFavouritesOffline.set(value)} segment="first" subtitle="Downloads the tracks you like on Tidal, with the download settings of Settings" title="Save favourites offline" />
            <SwitchRow checked={$favouritesWifiOnly} disabled={!signedIn || !$saveFavouritesOffline} icon="ph-wifi-high" onChange={(value) => favouritesWifiOnly.set(value)} segment="middle" subtitle="New likes wait for Wi-Fi before they are downloaded. Unliking a song removes its download either way" title="Favourites on Wi-Fi only" />
            <ListRow disabled={!signedIn} icon="ph-arrows-clockwise" onTap={() => void syncTidalNow().then((message) => showToast(message))} segment="middle" subtitle="Likes are mirrored to Tidal; this also imports yours" title="Sync favourites now" />
            <SwitchRow checked={$lyricsUseLrclib} icon="ph-quotes" onChange={(value) => lyricsUseLrclib.set(value)} segment="middle" subtitle="Used when Tidal has no timed lyrics, and for the time of each word. Track, artist and album names are sent to lrclib.net" title="Use LRCLIB for lyrics" />
            <SwitchRow checked={$lyricsWordSync} icon="ph-text-aa" onChange={(value) => lyricsWordSync.set(value)} segment="middle" subtitle="Lights each word as it is sung. Off, the whole line being sung is lit" title="Word by word lyrics" />
            <SwitchRow checked={$handleTidalLinks} icon="ph-link" onChange={(value) => handleTidalLinks.set(value)} segment="last" subtitle="tidal.com and tidal:// links open in this app" title="Handle Tidal links" />
            <label class="mpNote" text="The download folder and the file names are in Settings, under Downloads." textWrap={true} />

            <SectionHeader title="Advanced" variant="label" />
            <ListRow chevron={true} icon="ph-key" onTap={editClient} segment="first" subtitle={secretLine(customClient, BUILT_IN_SECRET, $tidalClientHint, $tidalClientCheckedAt, now)} title="Client secret" />
            <ListRow chevron={true} icon="ph-identification-card" onTap={editClient} segment={customClient || signedIn ? 'middle' : 'last'} title="Client ID" value={clientIdValue(customClient)} />
            {#if customClient}
                <ListRow icon="ph-arrow-counter-clockwise" onTap={useBuiltIn} segment={signedIn ? 'middle' : 'last'} title="Use the built-in client" />
            {/if}
            {#if signedIn}
                <ListRow disabled={busy} icon="ph-check-circle" onTap={test} segment="last" title="Test connection">
                    {#snippet trailing()}
                        <label class="mpRowAction" text={busy ? '…' : 'Run'} verticalAlignment="middle" />
                    {/snippet}
                </ListRow>
            {/if}
            <label class="mpNote" text="The built-in client is the one TidalSwift uses. Your own client only changes the sign in with a code and its refresh: everything else keeps the account you signed in with." textWrap={true} />

            {#if signedIn}
                <gridlayout margin="16 16 0">
                    <Button onTap={signOut} text="Sign out of Tidal" variant="danger" />
                </gridlayout>
            {/if}
        </stacklayout>
    </scrollview>
</AppScreen>
