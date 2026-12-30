import { navigate } from '@shared/utils/svelte/ui';
import { get } from 'svelte/store';
import { onboarded } from '~/services/settings';

export async function openWelcome(): Promise<void> {
    const WelcomePage = (await import('../WelcomePage.svelte')).default;
    navigate({ page: WelcomePage });
}

/** First launch: the Welcome page opens over the tabs once the first screen is up. */
export function showWelcomeOnFirstLaunch(): void {
    if (!get(onboarded)) {
        setTimeout(() => void openWelcome(), 800);
    }
}
