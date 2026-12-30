<script lang="ts">
    import { goBack } from '@shared/utils/svelte/ui';
    import { onMount } from 'svelte';
    import { countText } from '~/core/library/libraryView';
    import { audioPermission, refreshAudioPermission, requestAudioPermission, scanLocalLibrary, scanState } from '~/services/local/scan';
    import { localStore } from '~/services/local/store';
    import { onboarded } from '~/services/settings';
    import { loginWithFeedback, tidalLoginBusy, tidalSession } from '~/services/tidal/TidalLoginService';
    import { windowInset } from '~/variables';
    import Button from './common/Button.svelte';
    import Icon from './common/Icon.svelte';
    import SafeArea from './common/SafeArea.svelte';
    import SourceBadge from './common/SourceBadge.svelte';

    let localSongs = $state(0);

    // Local needs nothing but the permission: it is asked as soon as the card shows, then the library is scanned
    onMount(async () => {
        const current = await refreshAudioPermission();
        const permission = current === 'granted' ? current : await requestAudioPermission();
        if (permission === 'granted' && $scanState.status !== 'scanning') {
            void scanLocalLibrary();
        }
    });
    $effect(() => {
        void [$scanState.status, $scanState.added, $audioPermission];
        void localStore.count().then((count) => (localSongs = count));
    });

    const scanning = $derived($scanState.status === 'scanning');
    const localReady = $derived($audioPermission === 'granted');
    const footnote = $derived(
        [localReady ? 'Local files are connected' : undefined, $tidalSession.loggedIn ? 'Tidal is connected' : undefined]
            .filter(Boolean)
            .join('. ')
            .concat(localReady || $tidalSession.loggedIn ? '. ' : '')
            .concat('Add Tidal or YouTube Music now, or later in Settings.')
    );

    function finish() {
        onboarded.set(true);
        goBack();
    }
</script>

<page class="mpScreen" actionBarHidden={true}>
    <SafeArea rows="auto,*,auto">
        <label class="mpWelcomeSkip" horizontalAlignment="right" margin="12 24 0 0" ontap={finish} text="Skip" />
        <scrollview row={1}>
            <stacklayout padding="0 20 16">
                <label class="mpWelcomeTitle" text="Your music, in one place." textWrap={true} />
                <label class="mpWelcomeLead" text="Connect what you have. Add or change sources any time in Settings." textWrap={true} />

                <gridlayout class="mpWelcomeCard" columns="auto,*" rows="auto,auto,auto">
                    <SourceBadge active={true} marginRight={14} size={44} source="local" verticalAlignment="top" />
                    <stacklayout col={1}>
                        <label class="mpWelcomeCardTitle" text="Local files" />
                        <label class="mpRowSubtitle" text="Songs on this device. Nothing leaves your phone." textWrap={true} />
                    </stacklayout>
                    <stacklayout col={1} marginTop={12} orientation="horizontal" row={1}>
                        {#if localReady}
                            <Icon class="mpWelcomeCheck" marginRight={8} name="ph-check" size={18} verticalAlignment="middle" />
                            <label class="mpWelcomeStatus" text={scanning ? 'Scanning…' : `${localSongs.toLocaleString('en-US')} ${localSongs === 1 ? 'song' : 'songs'} found`} verticalAlignment="middle" />
                        {:else}
                            <label class="mpWelcomeStatus" text={$audioPermission === 'blocked' ? 'Access is blocked: allow it in the system settings' : 'Allow access to find the music on this device'} textWrap={true} />
                        {/if}
                    </stacklayout>
                </gridlayout>

                <gridlayout class="mpWelcomeCard" columns="auto,*" rows="auto,auto">
                    <SourceBadge active={true} marginRight={14} size={44} source="tidal" verticalAlignment="top" />
                    <stacklayout col={1}>
                        <label class="mpWelcomeCardTitle" text="Tidal" />
                        <label class="mpRowSubtitle" text="Lossless streaming, your playlists and favourites." textWrap={true} />
                    </stacklayout>
                    <stacklayout col={1} marginTop={12} row={1}>
                        {#if $tidalSession.loggedIn}
                            <stacklayout orientation="horizontal">
                                <Icon class="mpWelcomeCheck" marginRight={8} name="ph-check" size={18} verticalAlignment="middle" />
                                <label class="mpWelcomeStatus" text={`Signed in${$tidalSession.countryCode ? ` · ${$tidalSession.countryCode}` : ''}`} verticalAlignment="middle" />
                            </stacklayout>
                        {:else}
                            <Button disabled={$tidalLoginBusy} onTap={() => loginWithFeedback()} text="Sign in to Tidal" />
                        {/if}
                    </stacklayout>
                </gridlayout>

                <gridlayout rows="auto" class="mpWelcomeCard" columns="auto,*">
                    <SourceBadge active={true} marginRight={14} size={44} source="youtube" verticalAlignment="top" />
                    <stacklayout col={1}>
                        <label class="mpWelcomeCardTitle" text="YouTube Music" />
                        <label class="mpRowSubtitle" text="Works without an account. Signing in to bring your library is not available yet." textWrap={true} />
                    </stacklayout>
                </gridlayout>
            </stacklayout>
        </scrollview>
        <stacklayout paddingBottom={$windowInset.bottom + 8} row={2}>
            <Button margin="0 20" onTap={finish} text="Continue" />
            <label class="mpWelcomeFoot" text={footnote} textWrap={true} />
        </stacklayout>
    </SafeArea>
</page>
