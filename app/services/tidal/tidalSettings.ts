import { ApplicationSettings } from '@nativescript/core';
import { get, writable, type Writable } from 'svelte/store';
import { type BlockedEntry, type ContentRules, addBlocked, artistEntry, removeBlocked, trackEntry } from '~/core/content/content';
import type { ArtistLite, AudioTier, Track } from '~/core/model/types';
import { capTier } from '~/core/tidal/account';

/** A setting kept in `ApplicationSettings` under `key`: every change is written, the first read falls back to `fallback`. */
function storedBoolean(key: string, fallback: boolean): Writable<boolean> {
    const store = writable(ApplicationSettings.getBoolean(key, fallback));
    store.subscribe((value) => ApplicationSettings.setBoolean(key, value));
    return store;
}

function storedNumber(key: string, fallback: number): Writable<number> {
    const store = writable(ApplicationSettings.getNumber(key, fallback));
    store.subscribe((value) => ApplicationSettings.setNumber(key, value));
    return store;
}

/** `parse` turns what was stored (or nothing) into a valid value. */
function storedString<Value extends string>(key: string, parse: (raw: string) => Value): Writable<Value> {
    const store = writable(parse(ApplicationSettings.getString(key, '')));
    store.subscribe((value) => ApplicationSettings.setString(key, value));
    return store;
}

/** Content: "Allow explicit content" (TidalSwift `allowExplicitContent`). Off: explicit tracks are not played, offered in a search or put in a radio. */
export const allowExplicit = storedBoolean('tidal_allow_explicit', true);
/** Quality: "Prefer Dolby Atmos for streaming / for downloads" and "Always play downloaded Atmos files". */
export const preferAtmosStream = storedBoolean('tidal_atmos_stream', false);
export const preferAtmosDownload = storedBoolean('tidal_atmos_download', false);
export const alwaysPlayOfflineAtmos = storedBoolean('tidal_atmos_offline_always', false);
/** Quality: lets the pickers offer every tier, whatever the subscription reports. */
export const ignoreSubscriptionLimits = storedBoolean('tidal_ignore_limits', false);
/** Playback: keep playing similar tracks when the queue ends. */
export const autoplay = storedBoolean('player_autoplay', true);
/** Playback: tracks prepared ahead of the one playing (0 off, 1 the next one). */
export const prefetchTracks = storedNumber('player_prefetch', 1);
/** Playback: size of the shared disk cache in MB, applied when the app starts. */
export const cacheSizeMb = storedNumber('http_cache_mb', 64);
/** Display. */
export const showAudioMetadata = storedBoolean('display_audio_metadata', true);
export const alphanumericKeys = storedBoolean('display_alphanumeric_keys', true);
export type PlayerBackground = 'color' | 'blur';
export const playerBackground = storedString<PlayerBackground>('display_player_background', (raw) => (raw === 'blur' ? 'blur' : 'color'));
/** General: download the favourite tracks of the Tidal account. */
export const saveFavouritesOffline = storedBoolean('tidal_save_favourites_offline', false);
/** General: Tidal links (tidal.com, listen.tidal.com, tidal://) open in this app. */
export const handleTidalLinks = storedBoolean('tidal_handle_links', true);

/** What the account says about itself, remembered so the page opens with it: the name, the plan, the best tier the plan allows. */
export const tidalName = storedString('tidal_account_name', (raw) => raw);
export const tidalPlan = storedString('tidal_account_plan', (raw) => raw);
const TIERS: readonly AudioTier[] = ['low', 'medium', 'high', 'max'];
export const tidalHighestTier = storedString<AudioTier | ''>('tidal_account_highest_tier', (raw) => TIERS.find((tier) => tier === raw) ?? '');

function parseBlocked(): BlockedEntry[] {
    try {
        const parsed: unknown = JSON.parse(ApplicationSettings.getString('blocked_content', '[]'));
        return Array.isArray(parsed) ? parsed.filter((entry): entry is BlockedEntry => !!entry && Array.isArray(entry.keys) && typeof entry.name === 'string' && (entry.kind === 'artist' || entry.kind === 'track')) : [];
    } catch {
        return [];
    }
}

/** Artists and tracks the player skips and search and radios leave out. Kept on this device, whatever the source. */
export const blockedContent = writable<BlockedEntry[]>(parseBlocked());
blockedContent.subscribe((value) => ApplicationSettings.setString('blocked_content', JSON.stringify(value)));

export const blockArtist = (artist: ArtistLite) => blockedContent.update((list) => addBlocked(list, artistEntry(artist)));
export const blockTrack = (track: Track) => blockedContent.update((list) => addBlocked(list, trackEntry(track)));
export const unblock = (entry: BlockedEntry) => blockedContent.update((list) => removeBlocked(list, entry));
export const unblockArtist = (artist: ArtistLite) => unblock(artistEntry(artist));
export const unblockTrack = (track: Track) => unblock(trackEntry(track));

export const currentContentRules = (): ContentRules => ({ allowExplicit: get(allowExplicit), blocked: get(blockedContent) });

/** The best tier of the subscription, unless the user ignores it. Undefined: nothing to cap. */
export const subscriptionCap = (): AudioTier | undefined => (get(ignoreSubscriptionLimits) ? undefined : get(tidalHighestTier) || undefined);

export const cappedTier = (tier: AudioTier): AudioTier => capTier(tier, subscriptionCap());
