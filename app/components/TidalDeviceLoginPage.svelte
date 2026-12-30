<script lang="ts">
    import { closeModal } from '@shared/utils/svelte/ui';
    import { onMount } from 'svelte';
    import { cancelDeviceLogin, deviceLogin, openVerificationPage, startDeviceLogin } from '~/services/tidal/TidalLoginService';
    import AppScreen from './common/AppScreen.svelte';
    import Button from './common/Button.svelte';
    import Callout from './common/Callout.svelte';

    const waiting = $derived($deviceLogin.phase === 'waiting' ? $deviceLogin.grant : undefined);

    function close(result?: 'browser') {
        cancelDeviceLogin();
        closeModal(result);
    }

    $effect(() => {
        if ($deviceLogin.phase === 'done') {
            closeModal(undefined);
        }
    });

    onMount(() => {
        void startDeviceLogin();
        return cancelDeviceLogin;
    });
</script>

<AppScreen modal={true} onBack={() => close()} title="Sign in to Tidal">
    <scrollview>
        <stacklayout>
            <label class="mpDeviceStep" text="Open the Tidal page, check that this code is shown, and approve it. This screen finishes the sign in by itself." textWrap={true} />
            <gridlayout class="mpDeviceCodeCard" accessibilityLabel={waiting ? `Sign in code ${waiting.userCode.split('').join(' ')}` : 'Sign in code'} accessible={true} rows="auto">
                <label class="mpDeviceCode" text={waiting?.userCode ?? '· · · · ·'} />
            </gridlayout>
            {#if waiting}
                <Button icon="ph-globe" margin="8 20 0 20" onTap={() => openVerificationPage(waiting)} text="Open the Tidal page" />
                <label class="mpDeviceStep" text="Waiting for approval…" />
            {/if}
            {#if $deviceLogin.phase === 'failed'}
                <Callout action="Try again" icon="ph-warning" onAction={() => void startDeviceLogin()} text={$deviceLogin.message} />
                <Button margin="8 20 0 20" onTap={() => close('browser')} text="Sign in with the browser" variant="outlined" />
            {/if}
        </stacklayout>
    </scrollview>
</AppScreen>
