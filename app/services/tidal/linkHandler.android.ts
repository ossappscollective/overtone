import { Utils } from '@nativescript/core';

const ALIAS = '.TidalLinks';

export function setLinkHandlerEnabled(enabled: boolean) {
    const context = Utils.android.getApplicationContext();
    const packageManager = context.getPackageManager();
    const component = new android.content.ComponentName(context.getPackageName(), `${context.getPackageName()}${ALIAS}`);
    const state = enabled ? android.content.pm.PackageManager.COMPONENT_ENABLED_STATE_ENABLED : android.content.pm.PackageManager.COMPONENT_ENABLED_STATE_DISABLED;
    if (packageManager.getComponentEnabledSetting(component) !== state) {
        packageManager.setComponentEnabledSetting(component, state, android.content.pm.PackageManager.DONT_KILL_APP);
    }
}

/** iOS only: the activity intents are listened to in `tidalLinks.ts`. */
export function listenForLinks(_onUrl: (url: string) => void) {}
