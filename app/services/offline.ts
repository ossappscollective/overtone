import { Connectivity } from '@nativescript/core';
import { writable } from 'svelte/store';

const isOffline = () => Connectivity.getConnectionType() === Connectivity.connectionType.none;

/** No connection at all: the scope control disables Tidal and YouTube and the Library shows what is on the device. */
export const offline = writable(isOffline());

/** Call from the connectivity callback. */
export function refreshOffline() {
    offline.set(isOffline());
}
