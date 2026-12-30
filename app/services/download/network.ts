import { Connectivity } from '@nativescript/core';
import { writable } from 'svelte/store';

export function onWifi(): boolean {
    const type = Connectivity.getConnectionType();
    return type === Connectivity.connectionType.wifi || type === Connectivity.connectionType.ethernet;
}

/** Goes up each time the connection changed: what waited for Wi-Fi subscribes to it. `Connectivity` has one monitor, `createDownloads` owns it. */
export const networkVersion = writable(0);
export const networkChanged = () => networkVersion.update((version) => version + 1);
