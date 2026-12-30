// The one place that reads the platform. Components take a value from here instead of branching on __IOS__ / __ANDROID__ themselves.
export const isIOS = __IOS__;
export const isAndroid = __ANDROID__;

export const pick = <Value>(ios: Value, android: Value): Value => (isIOS ? ios : android);

// Corner radius as a fraction of the artwork side (docs/design/SCREENS.md, "Shapes"): Android is rounder
export const ARTWORK_RADIUS = {
    track: pick(0.2, 0.26),
    card: pick(0.13, 0.17),
    cover: pick(0.1, 0.13),
    nowPlaying: pick(0.08, 0.104)
};
