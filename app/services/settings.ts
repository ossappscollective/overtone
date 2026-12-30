import { ApplicationSettings, Connectivity } from '@nativescript/core';
import { writable } from 'svelte/store';
import type { BrowseMode, SourceId } from '~/core/model/types';
import { enabledOrder, normalizeOrder } from '~/core/library/sourceOrder';
import { DEFAULT_PRIORITY, type PriorityConfig } from '~/core/unify/priority';
import { type NetworkKind, type Normalisation, type StreamQuality, clampCrossfade, parseStreamQuality, tierFor } from '~/core/settings/audio';

const KEY_MODE = 'browse_mode';
const KEY_ORDER = 'source_order';
const KEY_DISABLED = 'source_disabled';
const KEY_OFFLINE_FIRST = 'offline_first';
const KEY_QUALITY = 'stream_quality';
const KEY_GAPLESS = 'gapless';
const KEY_CROSSFADE = 'crossfade_seconds';
const KEY_NORMALISATION = 'normalisation';
const KEY_ONBOARDED = 'onboarded';

export const browseMode = writable<BrowseMode>(ApplicationSettings.getString(KEY_MODE, 'unified') as BrowseMode);
export const sourceOrder = writable<SourceId[]>(normalizeOrder(JSON.parse(ApplicationSettings.getString(KEY_ORDER, JSON.stringify(DEFAULT_PRIORITY.order)))));
/** Sources the user switched off: they keep their place in `sourceOrder` but playback, search and downloads skip them. */
export const disabledSources = writable<SourceId[]>(JSON.parse(ApplicationSettings.getString(KEY_DISABLED, '[]')));
export const offlineFirst = writable<boolean>(ApplicationSettings.getBoolean(KEY_OFFLINE_FIRST, true));
/** With offline first on: a scanned file that is the same recording also plays before a stream (downloaded copies always do). */
/** Audio and playback page: quality ceiling per source and network, gapless, crossfade, volume normalisation. */
export const streamQuality = writable<StreamQuality>(parseStreamQuality(ApplicationSettings.getString(KEY_QUALITY, '')));
export const gaplessPlayback = writable<boolean>(ApplicationSettings.getBoolean(KEY_GAPLESS, true));
export const crossfadeSeconds = writable<number>(clampCrossfade(ApplicationSettings.getNumber(KEY_CROSSFADE, 0)));
export const normalisation = writable<Normalisation>(ApplicationSettings.getString(KEY_NORMALISATION, 'track') as Normalisation);
/** The Welcome page was shown once (first launch). */
export const onboarded = writable<boolean>(ApplicationSettings.getBoolean(KEY_ONBOARDED, false));

browseMode.subscribe((value) => ApplicationSettings.setString(KEY_MODE, value));
sourceOrder.subscribe((value) => ApplicationSettings.setString(KEY_ORDER, JSON.stringify(value)));
disabledSources.subscribe((value) => ApplicationSettings.setString(KEY_DISABLED, JSON.stringify(value)));
offlineFirst.subscribe((value) => ApplicationSettings.setBoolean(KEY_OFFLINE_FIRST, value));
streamQuality.subscribe((value) => ApplicationSettings.setString(KEY_QUALITY, JSON.stringify(value)));
gaplessPlayback.subscribe((value) => ApplicationSettings.setBoolean(KEY_GAPLESS, value));
crossfadeSeconds.subscribe((value) => ApplicationSettings.setNumber(KEY_CROSSFADE, value));
normalisation.subscribe((value) => ApplicationSettings.setString(KEY_NORMALISATION, value));
onboarded.subscribe((value) => ApplicationSettings.setBoolean(KEY_ONBOARDED, value));

let currentMode: BrowseMode = 'unified';
let currentOrder: SourceId[] = [...DEFAULT_PRIORITY.order];
let currentDisabled: SourceId[] = [];
let currentOffline = true;
let currentQuality: StreamQuality = parseStreamQuality('');
browseMode.subscribe((value) => (currentMode = value));
sourceOrder.subscribe((value) => (currentOrder = value));
disabledSources.subscribe((value) => (currentDisabled = value));
offlineFirst.subscribe((value) => (currentOffline = value));
streamQuality.subscribe((value) => (currentQuality = value));

export function currentPriority(): PriorityConfig {
    return { order: enabledOrder(currentOrder, currentDisabled), offlineFirst: currentOffline };
}

export function currentSettings() {
    // the hub takes one ceiling for every source: Tidal's choice for the network in use (YouTube only reads it as a bitrate ceiling)
    const maxTier = tierFor(currentQuality, 'tidal', currentNetwork());
    return { mode: currentMode, priority: currentPriority(), streamContext: { maxTier }, searchTimeoutMs: 6000, preferLocalLibrary: currentOffline };
}

/** The network whose stream quality applies to the next track. */
export function currentNetwork(): NetworkKind {
    return Connectivity.getConnectionType() === Connectivity.connectionType.mobile ? 'mobile' : 'wifi';
}
