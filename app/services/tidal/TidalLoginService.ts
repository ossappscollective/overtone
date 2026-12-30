import { InAppBrowser } from '@akylas/nativescript-inappbrowser';
import { AndroidApplication, type AndroidActivityNewIntentEventData, Application, Utils } from '@nativescript/core';
import { writable } from 'svelte/store';
import { tidalAuth } from '~/services/app';
import { TIDAL } from '~/sources/tidal/config';
import { TidalLoginError } from '~/sources/tidal/auth';
import type { DeviceCodeGrant } from '~/sources/tidal/deviceLogin';
import { showSnack } from '~/utils/ui';
import { LoginAttempt } from './loginAttempt';

export interface TidalSessionState {
    loggedIn: boolean;
    countryCode?: string;
    userId?: number;
}

const LOGIN_TIMEOUT_MS = 5 * 60_000;

export const tidalSession = writable<TidalSessionState>({ loggedIn: false });
export const tidalLoginBusy = writable(false);

let attempt: LoginAttempt | undefined;
let running: Promise<void> | undefined;
let handlersInstalled = false;

/** The code is a one-time secret: log the route and the error Tidal sent, never the query as a whole. */
export function describeCallback(url: string) {
    const [route, query = ''] = url.split('?');
    const error = /(?:^|&)error(?:_description)?=[^&]*/g;
    return [route, ...(query.match(error) ?? [])].join(' ');
}

function publish() {
    tidalSession.set({ loggedIn: tidalAuth.isLoggedIn, ...tidalAuth.session });
}

/** Feeds a `tidal://login/auth` url to the pending login; anything else, or no pending login, is ignored. */
export function handleLoginCallback(url: string): boolean {
    DEV_LOG && console.log('tidal login callback', describeCallback(url));
    return attempt?.receive(url) ?? false;
}

function installDeepLinkHandlers() {
    if (handlersInstalled) {
        return;
    }
    handlersInstalled = true;
    if (__ANDROID__) {
        // the singleTask activity gets the redirect in onNewIntent, the core activity callbacks turn it into this event
        Application.android?.on(AndroidApplication.activityNewIntentEvent, (args: AndroidActivityNewIntentEventData) => {
            const data = args.intent?.getData();
            if (data) {
                handleLoginCallback(data.toString());
            }
        });
    } else {
        // the core SceneDelegate does not forward opened urls; its class is only registered natively when the first scene connects
        const sceneDelegate: { prototype: Record<string, unknown> } | undefined = Reflect.get(global, 'SceneDelegate');
        if (sceneDelegate) {
            sceneDelegate.prototype.sceneOpenURLContexts = (_scene: UIScene, contexts: NSSet<UIOpenURLContext>) => {
                for (const context of contexts.allObjects) {
                    const url = context.URL.absoluteString;
                    // not the login redirect: a Tidal link to open (imported late, the page it opens imports this service)
                    if (!handleLoginCallback(url)) {
                        void import('./tidalLinks').then((links) => links.handleIncomingUrl(url));
                    }
                }
            };
        }
    }
}

export type DeviceLoginState =
    | { phase: 'idle' }
    | { phase: 'requesting' }
    | { phase: 'waiting'; grant: DeviceCodeGrant }
    | { phase: 'done' }
    | { phase: 'failed'; message: string };

/** The code login shown by `TidalDeviceLoginPage`: no WebView and no redirect, the system browser only shows the verification page. */
export const deviceLogin = writable<DeviceLoginState>({ phase: 'idle' });

let deviceAbort: AbortController | undefined;

export function cancelDeviceLogin() {
    deviceAbort?.abort();
    deviceAbort = undefined;
    deviceLogin.set({ phase: 'idle' });
}

export async function startDeviceLogin() {
    deviceAbort?.abort();
    if (!tidalAuth.deviceLoginAvailable) {
        deviceLogin.set({ phase: 'failed', message: 'This build has no Tidal client secret, so the code sign in cannot finish. Use the browser instead.' });
        return;
    }
    const abort = new AbortController();
    deviceAbort = abort;
    deviceLogin.set({ phase: 'requesting' });
    try {
        const grant = await tidalAuth.requestDeviceCode(abort.signal);
        deviceLogin.set({ phase: 'waiting', grant });
        await tidalAuth.completeDeviceLogin(grant, abort.signal);
        publish();
        deviceLogin.set({ phase: 'done' });
    } catch (error) {
        if (abort.signal.aborted) {
            return;
        }
        console.error('tidal device login failed', error, error instanceof Error ? error.stack : '');
        deviceLogin.set({ phase: 'failed', message: readable(messageOf(error)) ?? 'Sign in failed' });
    } finally {
        if (deviceAbort === abort) {
            deviceAbort = undefined;
        }
    }
}

/** The system browser, not a WebView: it only has to show the page, the app learns the result by polling. */
export function openVerificationPage(grant: DeviceCodeGrant) {
    Utils.openUrl(grant.verificationUrl);
}

async function runCodeLogin() {
    // imported late for the same reason as the WebView page below
    const { showModal } = await import('@shared/utils/svelte/ui');
    const TidalDeviceLoginPage = (await import('~/components/TidalDeviceLoginPage.svelte')).default;
    const choice = await showModal<'browser' | undefined, Record<string, never>>({ page: TidalDeviceLoginPage, props: {}, fullscreen: true });
    if (choice === 'browser') {
        await runLogin('browser');
    }
}

export type LoginMethod = 'code' | 'app' | 'browser';

const BROWSER_CLOSED_GRACE_MS = 1500;

async function openBrowser(url: string, pending: LoginAttempt, method: LoginMethod) {
    try {
        if (__IOS__) {
            // ASWebAuthenticationSession intercepts the custom scheme itself
            const result = await InAppBrowser.openAuth(url, TIDAL.redirectUri);
            if (result.type === 'success') {
                pending.receive(result.url);
            } else {
                pending.cancel();
            }
        } else if (method === 'browser') {
            // the redirect comes back through the `tidal://` intent filter; the tab closing a moment before it does not mean a cancel
            await InAppBrowser.open(url);
            setTimeout(() => pending.cancel(), BROWSER_CLOSED_GRACE_MS);
        } else {
            // a Custom Tab hands the redirect to whichever app claims `tidal://` (the official client), so Android logs in inside the app by default
            // imported late: the shared ui module pulls in the settings page, which imports this service
            const { showModal } = await import('@shared/utils/svelte/ui');
            const TidalLoginPage = (await import('~/components/TidalLoginPage.svelte')).default;
            const callbackUrl = await showModal<string | undefined, { url: string }>({ page: TidalLoginPage, props: { url }, fullscreen: true });
            if (callbackUrl) {
                pending.receive(callbackUrl);
            } else {
                pending.cancel();
            }
        }
    } catch (error) {
        pending.fail(error instanceof Error ? error : new Error(String(error)));
    }
}

function closeBrowser() {
    try {
        if (__IOS__) {
            InAppBrowser.closeAuth();
        }
    } catch (error) {
        console.warn('closing the login browser failed', error);
    }
}

async function runLogin(method: Exclude<LoginMethod, 'code'>) {
    const { verifier, url } = tidalAuth.begin();
    const pending = new LoginAttempt(verifier, LOGIN_TIMEOUT_MS);
    attempt = pending;
    void openBrowser(url, pending, method);
    try {
        const callbackUrl = await pending.result;
        await tidalAuth.complete(callbackUrl, pending.verifier);
        publish();
    } finally {
        attempt = undefined;
        closeBrowser();
    }
}

/** `code` shows the code login page and resolves when it closes; `browser` / `app` resolve once the tokens are stored. A second call joins the running one. */
export function login(method: LoginMethod = 'code'): Promise<void> {
    installDeepLinkHandlers();
    if (!running) {
        tidalLoginBusy.set(true);
        running = (method === 'code' ? runCodeLogin() : runLogin(method)).finally(() => {
            running = undefined;
            tidalLoginBusy.set(false);
        });
    }
    return running;
}

/** What the token sheet calls: Tidal must accept the token (a refresh proves it) before it is kept. The token is never logged and never part of a message. */
export async function loginWithRefreshToken(token: string): Promise<{ ok: true } | { ok: false; message: string }> {
    try {
        await tidalAuth.loginWithRefreshToken(token);
        publish();
        return { ok: true };
    } catch (error) {
        return { ok: false, message: readable(messageOf(error)) ?? 'Tidal did not accept the token' };
    }
}

export async function logout() {
    attempt?.cancel();
    cancelDeviceLogin();
    await tidalAuth.logout();
    publish();
}

/** Loads the stored tokens at startup and starts listening for the login redirect. */
export async function restoreTidalSession() {
    installDeepLinkHandlers();
    await tidalAuth.restore();
    publish();
}

function messageOf(error: unknown): string | undefined {
    if (error instanceof TidalLoginError) {
        return error.code === 'cancelled' ? undefined : error.message;
    }
    return error instanceof Error ? error.message : String(error);
}

/** The runtime's promise polyfill prefixes a rejected error's message once per promise it travels through. */
function readable(message: string | undefined) {
    return message?.replace(/^(\(Unhandled promise rejection\): )+/, '');
}

/** `login()` for a button: failures become a snackbar, a cancelled login stays silent. */
export async function loginWithFeedback(method: LoginMethod = 'code') {
    try {
        await login(method);
    } catch (error) {
        console.error('tidal login failed', error);
        const message = readable(messageOf(error));
        if (message) {
            void showSnack({ message });
        }
    }
}

export async function logoutWithFeedback() {
    try {
        await logout();
    } catch (error) {
        console.error('tidal logout failed', error);
        void showSnack({ message: readable(messageOf(error)) ?? 'Sign out failed' });
    }
}
