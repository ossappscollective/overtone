import { ApplicationSettings } from '@nativescript/core';
import { writable } from 'svelte/store';
import { type VideoQuality, parseVideoQuality } from '~/core/video/quality';

const KEY_VIDEO_QUALITY = 'tidal_video_quality';

/** The `videoquality` asked of Tidal for the next video, and the next switch of a playing one. */
export const videoQuality = writable<VideoQuality>(parseVideoQuality(ApplicationSettings.getString(KEY_VIDEO_QUALITY, '')));
videoQuality.subscribe((value) => ApplicationSettings.setString(KEY_VIDEO_QUALITY, value));
