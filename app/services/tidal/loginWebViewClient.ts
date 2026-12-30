import type { WebView } from '@nativescript/core';

const CALLBACK_PREFIX = 'tidal://login/auth';

/** Android: keeps the redirect to `tidal://login/auth` inside the WebView, so no app installed on the phone can claim it. */
export function interceptLoginCallback(webview: WebView, onCallback: (url: string) => void) {
    if (!__ANDROID__) {
        return;
    }
    const native = webview.android;
    @NativeClass()
    class LoginClient extends android.webkit.WebViewClient {
        shouldOverrideUrlLoading(_view: android.webkit.WebView, target: android.webkit.WebResourceRequest | string): boolean {
            const url = target instanceof android.webkit.WebResourceRequest ? target.getUrl().toString() : String(target);
            if (url.toLowerCase().startsWith(CALLBACK_PREFIX)) {
                onCallback(url);
                return true;
            }
            return false;
        }
    }
    native.setWebViewClient(new LoginClient());
    const settings = native.getSettings();
    settings.setDomStorageEnabled(true);
    // Tidal's login page refuses the `wv` marker of an embedded WebView
    settings.setUserAgentString(settings.getUserAgentString().replace('; wv', ''));
}
