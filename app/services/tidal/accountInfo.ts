import { writable } from 'svelte/store';
import { tidalAuth, tidalClient } from '~/services/app';
import { type AccountInfo, loadAccountInfo } from '~/sources/tidal/accountInfo';
import { tidalHighestTier, tidalName, tidalPlan } from './tidalSettings';

export const accountInfo = writable<AccountInfo | undefined>(undefined);
export const accountInfoError = writable<string | undefined>(undefined);
export const accountInfoBusy = writable(false);

/** Reads the profile and the subscription for the Account page, and keeps the name, plan and best quality the other pages show (and the tier limits of `subscriptionCap`) in step. */
export async function refreshAccountInfo(): Promise<void> {
    const { userId } = tidalAuth.session;
    if (!tidalAuth.isLoggedIn || !userId) {
        accountInfo.set(undefined);
        return;
    }
    accountInfoBusy.set(true);
    try {
        const info = await loadAccountInfo(tidalClient, userId);
        accountInfo.set(info);
        accountInfoError.set(undefined);
        tidalName.set(info.name);
        if (info.plan) {
            tidalPlan.set(info.plan);
        }
        if (info.highestTier) {
            tidalHighestTier.set(info.highestTier);
        }
    } catch (error) {
        accountInfoError.set(error instanceof Error ? error.message : String(error));
    } finally {
        accountInfoBusy.set(false);
    }
}
