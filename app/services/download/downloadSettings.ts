import { ApplicationSettings } from '@nativescript/core';
import { writable } from 'svelte/store';
import type { DownloadSettings, ExistingFilePolicy } from '~/core/download/DownloadManager';
import { type NamingSettings, DEFAULT_NAMING, parseNaming } from '~/core/download/naming';
import { DEFAULT_TEMPLATE } from '~/core/download/template';
import type { AudioTier } from '~/core/model/types';
import { currentPriority } from '~/services/settings';

const KEY_TIDAL = 'download_tier_tidal';
const KEY_YOUTUBE = 'download_tier_youtube';
const KEY_WIFI_ONLY = 'download_wifi_only';
const KEY_TEMPLATE = 'download_template';
const KEY_NAMING = 'download_naming';
const KEY_ROOT = 'download_root';
const KEY_ON_EXISTING = 'download_on_existing';
const KEY_WRITE_COVER = 'download_write_cover';
const KEY_SAVE_LYRICS = 'download_save_lyrics';
const KEY_FAVOURITES_WIFI = 'download_favourites_wifi_only';

export const downloadTidalTier = writable<AudioTier>(ApplicationSettings.getString(KEY_TIDAL, 'high') as AudioTier);
export const downloadYoutubeTier = writable<AudioTier>(ApplicationSettings.getString(KEY_YOUTUBE, 'high') as AudioTier);
export const downloadWifiOnly = writable<boolean>(ApplicationSettings.getBoolean(KEY_WIFI_ONLY, true));
export const downloadTemplate = writable<string>(ApplicationSettings.getString(KEY_TEMPLATE, DEFAULT_TEMPLATE));

/** Templates per kind of download and layout. Older versions kept one template: it seeds the library layout until the user saves the new setting. */
export const downloadNaming = writable<NamingSettings>(parseNaming(ApplicationSettings.getString(KEY_NAMING, '') || undefined, ApplicationSettings.getString(KEY_TEMPLATE, '') || undefined));
/** The folder the user picked for downloads (a tree uri on Android, a path on iOS); undefined is the app's own Music folder. */
export const downloadRoot = writable<string | undefined>(ApplicationSettings.getString(KEY_ROOT, '') || undefined);
export const downloadOnExisting = writable<ExistingFilePolicy>(ApplicationSettings.getString(KEY_ON_EXISTING, 'rename') as ExistingFilePolicy);
export const downloadWriteCover = writable<boolean>(ApplicationSettings.getBoolean(KEY_WRITE_COVER, false));
export const downloadSaveLyrics = writable<boolean>(ApplicationSettings.getBoolean(KEY_SAVE_LYRICS, true));
/** "Save favourites offline" starts new downloads on Wi-Fi only; files already there are never touched by it. */
export const favouritesWifiOnly = writable<boolean>(ApplicationSettings.getBoolean(KEY_FAVOURITES_WIFI, true));
favouritesWifiOnly.subscribe((value) => ApplicationSettings.setBoolean(KEY_FAVOURITES_WIFI, value));

downloadNaming.subscribe((value) => ApplicationSettings.setString(KEY_NAMING, JSON.stringify(value)));
downloadRoot.subscribe((value) => (value ? ApplicationSettings.setString(KEY_ROOT, value) : ApplicationSettings.remove(KEY_ROOT)));
downloadOnExisting.subscribe((value) => ApplicationSettings.setString(KEY_ON_EXISTING, value));
downloadWriteCover.subscribe((value) => ApplicationSettings.setBoolean(KEY_WRITE_COVER, value));
downloadSaveLyrics.subscribe((value) => ApplicationSettings.setBoolean(KEY_SAVE_LYRICS, value));
downloadTidalTier.subscribe((value) => ApplicationSettings.setString(KEY_TIDAL, value));
downloadYoutubeTier.subscribe((value) => ApplicationSettings.setString(KEY_YOUTUBE, value));
downloadWifiOnly.subscribe((value) => ApplicationSettings.setBoolean(KEY_WIFI_ONLY, value));
downloadTemplate.subscribe((value) => ApplicationSettings.setString(KEY_TEMPLATE, value));

/** "Pause all": the queue holds, what already runs finishes. */
export const downloadsPaused = writable(false);

let current: DownloadSettings = { template: DEFAULT_TEMPLATE, maxTier: { tidal: 'high', youtube: 'high' }, sourceOrder: currentPriority().order };
let wifiOnly = true;
let paused = false;
let template = DEFAULT_TEMPLATE;
let naming: NamingSettings = DEFAULT_NAMING;
let onExisting: ExistingFilePolicy = 'rename';
let writeCover = false;
let saveLyrics = true;
let tidalTier: AudioTier = 'high';
let youtubeTier: AudioTier = 'high';
downloadTidalTier.subscribe((value) => (tidalTier = value));
downloadYoutubeTier.subscribe((value) => (youtubeTier = value));
downloadWifiOnly.subscribe((value) => (wifiOnly = value));
downloadsPaused.subscribe((value) => (paused = value));
downloadTemplate.subscribe((value) => (template = value));
downloadNaming.subscribe((value) => (naming = value));
downloadOnExisting.subscribe((value) => (onExisting = value));
downloadWriteCover.subscribe((value) => (writeCover = value));
downloadSaveLyrics.subscribe((value) => (saveLyrics = value));

export function currentDownloadSettings(): DownloadSettings {
    current = { template, naming, onExisting, writeCover, saveLyrics, maxTier: { tidal: tidalTier, youtube: youtubeTier }, sourceOrder: currentPriority().order };
    return current;
}

export function downloadsHeld(): boolean {
    return paused;
}

export function wifiOnlyEnabled(): boolean {
    return wifiOnly;
}
