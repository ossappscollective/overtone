import { ApplicationSettings } from '@nativescript/core';
import { writable } from 'svelte/store';
import { parseLibraryFilter } from '~/core/library/libraryView';
import type { LibraryFilter } from '~/core/library/query';

const KEY_FILTER = 'library_filter';

/** Sort and filter of the Library, shared by its four lists and kept between launches. */
export const libraryFilter = writable<LibraryFilter>(parseLibraryFilter(ApplicationSettings.getString(KEY_FILTER, '')));
libraryFilter.subscribe((value) => ApplicationSettings.setString(KEY_FILTER, JSON.stringify(value)));
