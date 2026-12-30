import { ApplicationSettings } from '@nativescript/core';
import { writable } from 'svelte/store';
import { LyricsService, SqlLyricsCache } from '~/core/lyrics/LyricsService';
import { LrclibProvider, TidalLyricsProvider } from '~/core/lyrics/providers';
import type { Lyrics } from '~/core/lyrics/types';
import type { Track } from '~/core/model/types';
import { TidalClient } from '~/sources/tidal/client';
import { tidalAuth } from '../app';
import { nativeHttp } from '../http';
import { libraryPort } from './port';

const KEY_LRCLIB = 'lyrics_use_lrclib';

/** Off: track, artist and album names are not sent to lrclib.net. */
export const lyricsUseLrclib = writable<boolean>(ApplicationSettings.getBoolean(KEY_LRCLIB, true));
let useLrclib = true;
lyricsUseLrclib.subscribe((value) => {
    useLrclib = value;
    ApplicationSettings.setBoolean(KEY_LRCLIB, value);
});

const tidal = new TidalLyricsProvider(new TidalClient(nativeHttp, tidalAuth));
const lrclib = new LrclibProvider(nativeHttp);
const cache = new SqlLyricsCache(libraryPort);

/** Synced, plain or none (`failed` when a provider could not answer, so the view can offer a retry). Found lyrics are cached. */
export function getLyrics(track: Track, signal?: AbortSignal): Promise<Lyrics> {
    return new LyricsService(useLrclib ? [tidal, lrclib] : [tidal], cache).get(track, signal);
}
