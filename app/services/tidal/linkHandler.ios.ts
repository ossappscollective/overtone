import { Application, Utils } from '@nativescript/core';

/** iOS has no per-app switch for a url scheme: the `tidal` scheme stays registered and `handleTidalLinks` only decides what the app does with a link it receives. */
export function setLinkHandlerEnabled(_enabled: boolean) {}

let listening = false;

function urlsOf(contexts: NSSet<UIOpenURLContext> | undefined): string[] {
    return contexts ? Utils.ios.collections.nsArrayToJSArray(contexts.allObjects).map((context) => context.URL.absoluteString) : [];
}

/**
 * Every url the system hands the app. A cold start gives it in the connection options of the first scene (`scene:openURLContexts:` is not called then),
 * later ones through `scene:openURLContexts:`, which the core `SceneDelegate` does not implement and whose class only exists once the first scene connects.
 */
export function listenForLinks(onUrl: (url: string) => void) {
    if (listening) {
        return;
    }
    listening = true;
    // the core does not export its `SceneEvents` constants
    Application.ios.on('sceneWillConnect', (args: { scene?: UIScene; connectionOptions?: UISceneConnectionOptions }) => {
        const delegate = args.scene?.delegate;
        const prototype = delegate ? Object.getPrototypeOf(delegate) : undefined;
        if (prototype && !prototype.sceneOpenURLContexts) {
            prototype.sceneOpenURLContexts = (_scene: UIScene, contexts: NSSet<UIOpenURLContext>) => urlsOf(contexts).forEach(onUrl);
        }
        urlsOf(args.connectionOptions?.URLContexts).forEach(onUrl);
    });
}
