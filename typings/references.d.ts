/// <reference path="../node_modules/@nativescript/types-ios/lib/ios/objc-x86_64/objc!LinkPresentation.d.ts" />
/// <reference path="../node_modules/@nativescript/types-ios/lib/ios/objc-x86_64/objc!MediaPlayer.d.ts" />
/// <reference path="../node_modules/@nativescript/types-ios/lib/ios/objc-x86_64/objc!Security.d.ts" />
/// <reference path="../node_modules/@nativescript-community/ui-bottomsheet/bottomsheet.d.ts" />
/// <reference path="../node_modules/@nativescript-community/https/typings/okhttp3.d.ts" />
/// <reference path="../node_modules/@nativescript/types-ios/lib/ios/objc-x86_64/objc!AVFoundation.d.ts" />
/// <reference path="../node_modules/@nativescript/types-ios/lib/ios/objc-x86_64/objc!CoreMedia.d.ts" />
/// <reference path="../node_modules/@nativescript/types-ios/lib/ios/objc-x86_64/objc!AVKit.d.ts" />
/// <reference path="../node_modules/@nativescript/types-ios/lib/ios/objc-x86_64/objc!QuartzCore.d.ts" />

declare const ATMO_DEFAULT_KEY: string;
declare const OWM_DEFAULT_KEY: string;
declare const MF_DEFAULT_KEY: string;
declare const ACCUWEATHER_DEFAULT_KEY: string;
declare const MF_API_KEY: string;
// font family -> glyph -> name of the icon fonts, only with --env.agentBridge
declare const __AGENT_BRIDGE_ICONS__: Record<string, Record<string, string>> | undefined;
declare const DEFAULT_LOCATION: string;
declare const DEFAULT_PROVIDER: string;
declare const DEFAULT_PROVIDER_AQI: string;
declare const WIDGETS: boolean;
declare const ICON_FONT_FAMILIES: { app: string; icons: string; iconsFill: string };
declare const __CATALYST__: boolean;

interface LatLonKeys {
    lat: number;
    lon: number;
    altitude?: number;
}

declare namespace svelteNative.JSX {
    interface AWebViewAttributes {
        'on:position'?: (args) => void;
    }
}

declare const TIDAL_DEFAULT_QUALITY: string;
/** Secret of Tidal's device-code client, from `TIDAL_DEVICE_CLIENT_SECRET` in the build env (never committed); empty when absent. */
declare const TIDAL_DEVICE_CLIENT_SECRET: string;
declare const APP_DEFAULT_COLOR_THEME: string;
