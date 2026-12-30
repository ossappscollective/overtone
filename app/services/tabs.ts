import { writable } from 'svelte/store';

/** Index of the selected tab of `MainPage`: Home 0, Search 1, Library 2, Settings 3. A screen sets it to jump to another tab. */
export const selectedTab = writable(0);
export const TAB = { home: 0, search: 1, library: 2, settings: 3 } as const;
