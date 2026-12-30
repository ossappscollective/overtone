<script lang="ts">
    import { goBack } from '@shared/utils/svelte/ui';
    import { onMount } from 'svelte';
    import { optionOf } from '~/core/settings/audio';
    import { graceText, validUntilText } from '~/core/tidal/accountView';
    import { planLine } from '~/core/tidal/account';
    import { accountInfo, accountInfoBusy, accountInfoError, refreshAccountInfo } from '~/services/tidal/accountInfo';
    import { confirmLogout } from '~/services/tidal/logoutDialog';
    import { loginWithRefreshToken, tidalSession } from '~/services/tidal/TidalLoginService';
    import { tidalName, tidalPlan } from '~/services/tidal/tidalSettings';
    import { pick } from '~/utils/platform';
    import AppScreen from '../common/AppScreen.svelte';
    import Button from '../common/Button.svelte';
    import Icon from '../common/Icon.svelte';
    import ListRow from '../common/ListRow.svelte';
    import SectionHeader from '../common/SectionHeader.svelte';
    import { showToast } from '../common/toast';
    import { openTokenSheet } from './openTokenSheet';

    const signedIn = $derived($tidalSession.loggedIn);
    const info = $derived($accountInfo);
    const name = $derived(info?.name || $tidalName || 'Tidal');
    const country = $derived(info?.countryCode ?? $tidalSession.countryCode);
    const highest = $derived(info?.highestTier ? optionOf('tidal', info.highestTier) : undefined);

    onMount(() => {
        void refreshAccountInfo();
    });

    async function enterToken() {
        const saved = await openTokenSheet({
            title: 'Refresh token',
            icon: 'ph-key',
            description: `Paste a refresh token of the Tidal desktop app. Tidal is asked to accept it before anything is kept; it then replaces the session of this device and stays here, in the ${pick('Keychain', 'Android Keystore')}.`,
            sourceName: 'Tidal',
            fields: [{ key: 'token', label: 'Refresh token', placeholder: 'Paste the token', secret: true, required: true, hint: 'A long text, kept secret.' }],
            validate: (values) => loginWithRefreshToken(values.token ?? '')
        });
        if (saved) {
            void showToast('Signed in to Tidal');
            void refreshAccountInfo();
        }
    }

    async function signOut() {
        if (await confirmLogout()) {
            goBack();
        }
    }
</script>

<AppScreen large={true} onBack={() => goBack()} title="Account">
    <scrollview>
        <stacklayout paddingBottom={24}>
            <gridlayout class="mpCard mpAccountCard" accessibilityLabel={signedIn ? `Tidal, ${name}, connected` : 'Tidal, not signed in'} accessible={true} columns="auto,*,auto" rows="auto">
                <gridlayout class="mpShaped mpShapedStrong mpAvatar" height={56} width={56}>
                    <label class="mpAvatarLetter" horizontalAlignment="center" text={signedIn ? name.slice(0, 1).toUpperCase() : 'T'} verticalAlignment="middle" />
                </gridlayout>
                <stacklayout col={1} marginLeft={16} verticalAlignment="middle">
                    <label class="mpHead mpAccountName" lineBreak="end" maxLines={1} text={signedIn ? name : 'Tidal'} />
                    <label class="mpRowSubtitle" lineBreak="end" maxLines={1} text={signedIn ? planLine(info?.plan ?? ($tidalPlan || undefined), country) : 'Not signed in'} />
                </stacklayout>
                {#if signedIn}
                    <gridlayout class="mpConnectedPill" col={2} columns="auto,auto" verticalAlignment="middle">
                        <Icon class="mpConnectedPillGlyph" name="ph-check-circle" size={14} verticalAlignment="middle" />
                        <label class="mpConnectedPillText" col={1} marginLeft={4} text="Connected" verticalAlignment="middle" />
                    </gridlayout>
                {/if}
            </gridlayout>

            {#if signedIn}
                <SectionHeader title="Profile" variant="label" />
                <ListRow icon="ph-user" segment="first" title="Name" value={name} />
                <ListRow icon="ph-globe" segment={info?.email ? 'middle' : 'last'} title="Country" value={country ?? 'Not reported'} />
                {#if info?.email}
                    <ListRow icon="ph-envelope-simple" segment="last" title="E-mail" value={info.email} />
                {/if}

                <SectionHeader title="Subscription" variant="label" />
                <ListRow icon="ph-crown-simple" segment="first" title="Plan" value={info?.plan ?? ($tidalPlan || 'Not reported')} />
                <ListRow icon="ph-calendar-check" segment="middle" subtitle={validUntilText(info?.validUntil, Date.now())} title="Valid until" />
                <ListRow icon="ph-waveform" segment={graceText(info?.offlineGraceDays) ? 'middle' : 'last'} subtitle={highest ? highest.detail : undefined} title="Highest quality" value={highest ? highest.label : 'Not reported'} />
                {#if graceText(info?.offlineGraceDays)}
                    <ListRow icon="ph-cloud-slash" segment="last" subtitle="How long downloads play without the app reaching Tidal" title="Offline grace period" value={graceText(info?.offlineGraceDays)} />
                {/if}
                {#if $accountInfoError && !info}
                    <label class="mpNote" text={`Tidal did not answer: ${$accountInfoError}`} textWrap={true} />
                {:else}
                    <label class="mpNote" text="The highest quality is also the ceiling of the quality pickers, unless Ignore subscription limits is on in the Tidal settings." textWrap={true} />
                {/if}
                <ListRow disabled={$accountInfoBusy} icon="ph-arrows-clockwise" onTap={() => void refreshAccountInfo()} segment="only" title="Refresh">
                    {#snippet trailing()}
                        <label class="mpRowAction" text={$accountInfoBusy ? '…' : 'Run'} verticalAlignment="middle" />
                    {/snippet}
                </ListRow>
            {/if}

            <SectionHeader title="Sign in" variant="label" />
            <ListRow chevron={true} icon="ph-key" onTap={enterToken} segment="only" subtitle="For a token you took from the Tidal desktop app" title="Sign in with a refresh token" />

            {#if signedIn}
                <gridlayout margin="16 16 0">
                    <Button onTap={signOut} text="Sign out of Tidal" variant="danger" />
                </gridlayout>
            {/if}
        </stacklayout>
    </scrollview>
</AppScreen>
