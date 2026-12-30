import { Application, Device } from '@nativescript/core';

// No typings for the framework classes in the app (whitelisted in native-api-usage.json)
declare const androidx: any;

const ORIENTATION_USER = 2;
const ORIENTATION_SENSOR_LANDSCAPE = 6;
const BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE = 2;
const SDK_PICTURE_IN_PICTURE = 26;
const SDK_AUTO_PICTURE_IN_PICTURE = 31;
const ASPECT = { width: 16, height: 9 };

const activity = (): android.app.Activity | undefined => Application.android.foregroundActivity ?? Application.android.startActivity;
const sdk = () => Number(Device.sdkVersion);

export function hideSystemBars(hidden: boolean) {
    const current = activity();
    if (!current) {
        return;
    }
    const window = current.getWindow();
    const controller = androidx.core.view.WindowCompat.getInsetsController(window, window.getDecorView());
    const bars = androidx.core.view.WindowInsetsCompat.Type.systemBars();
    if (hidden) {
        controller.setSystemBarsBehavior(BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        controller.hide(bars);
    } else {
        controller.show(bars);
    }
}

export function lockLandscape(locked: boolean) {
    activity()?.setRequestedOrientation(locked ? ORIENTATION_SENSOR_LANDSCAPE : ORIENTATION_USER);
}

export function isInPictureInPicture() {
    const current = activity();
    return !!current && sdk() >= SDK_PICTURE_IN_PICTURE && current.isInPictureInPictureMode();
}

function params(autoEnter: boolean) {
    const builder = new android.app.PictureInPictureParams.Builder().setAspectRatio(new android.util.Rational(ASPECT.width, ASPECT.height));
    if (sdk() >= SDK_AUTO_PICTURE_IN_PICTURE) {
        builder.setAutoEnterEnabled(autoEnter);
    }
    return builder.build();
}

export function enterPictureInPicture() {
    const current = activity();
    if (!current || sdk() < SDK_PICTURE_IN_PICTURE) {
        return false;
    }
    try {
        return current.enterPictureInPictureMode(params(false));
    } catch (error) {
        console.error('enter picture in picture', error);
        return false;
    }
}

export function armAutoPictureInPicture(armed: boolean) {
    const current = activity();
    if (!current || sdk() < SDK_AUTO_PICTURE_IN_PICTURE) {
        return;
    }
    try {
        current.setPictureInPictureParams(params(armed));
    } catch (error) {
        console.error('arm picture in picture', error);
    }
}
