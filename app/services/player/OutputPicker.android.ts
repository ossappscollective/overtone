import { Utils } from '@nativescript/core';
import { SDK_VERSION } from '@nativescript/core/utils';

const MEDIA_OUTPUT_PANEL = 'com.android.settings.panel.action.MEDIA_OUTPUT';

export function showOutputPicker() {
    const context = Utils.android.getApplicationContext();
    // Android 14+ has the output switcher as an API, before it the Settings panel does the same
    if (SDK_VERSION >= 34 && android.media.MediaRouter2.getInstance(context).showSystemOutputSwitcher()) {
        return;
    }
    const intent = new android.content.Intent(MEDIA_OUTPUT_PANEL);
    intent.putExtra('com.android.settings.panel.extra.PACKAGE_NAME', context.getPackageName());
    intent.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
    context.startActivity(intent);
}
