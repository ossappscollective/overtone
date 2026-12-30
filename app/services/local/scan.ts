import { createOneTimeWorkerHandler } from '@akylas/nativescript-app-utils/worker/BaseWorkerHandler';
import { Status, check, isPermResultAuthorized, request } from '@nativescript-community/perms';
import { ApplicationSettings } from '@nativescript/core';
import { writable } from 'svelte/store';
import { folderLabel, pickMusicFolder } from './LocalDevice';
import type { ScanState } from './scanJob';
import { localStore } from './store';

export type { ScanState };

export type AudioPermission = 'unknown' | 'granted' | 'denied' | 'blocked';

const KEY_FOLDERS = 'local_folders';
const permissionName = __IOS__ ? 'mediaLibrary' : 'audio';

export const scanState = writable<ScanState>({ status: 'idle', visited: 0, added: 0, updated: 0, removed: 0 });
export const audioPermission = writable<AudioPermission>('unknown');
export const localFolders = writable<string[]>(JSON.parse(ApplicationSettings.getString(KEY_FOLDERS, '[]')));
localFolders.subscribe((folders) => ApplicationSettings.setString(KEY_FOLDERS, JSON.stringify(folders)));

export { folderLabel };

function permissionOf(status: Status): AudioPermission {
    if (isPermResultAuthorized(status)) {
        return 'granted';
    }
    return status === Status.NeverAskAgain || status === Status.Restricted ? 'blocked' : status === Status.Denied ? 'denied' : 'unknown';
}

export async function refreshAudioPermission(): Promise<AudioPermission> {
    const permission = permissionOf(await check(permissionName));
    audioPermission.set(permission);
    return permission;
}

export async function requestAudioPermission(): Promise<AudioPermission> {
    const permission = permissionOf(await request(permissionName));
    audioPermission.set(permission);
    return permission;
}

let running: Promise<void> | undefined;
let requests = 0;

// the scan reads tags and extracts covers for thousands of files: it runs in a worker with its own database connection, the progress comes back as events
const worker = createOneTimeWorkerHandler({
    onCreate: () => new Worker('~/services/local/scanWorker'),
    onWorkerEvent: (event: { eventName?: string; state?: ScanState }) => {
        if (event?.eventName === 'scanProgress' && event.state) {
            scanState.set(event.state);
        }
    }
});

/** Scans the device library, then the picked folders. Never throws: the outcome is in `scanState`. A scan started during one that runs joins it. */
export function scanLocalLibrary(): Promise<void> {
    running ??= runScan().finally(() => (running = undefined));
    return running;
}

async function runScan() {
    scanState.set({ status: 'scanning', visited: 0, added: 0, updated: 0, removed: 0 });
    try {
        let folders: string[] = [];
        localFolders.subscribe((value) => (folders = value))();
        const device = (await refreshAudioPermission()) === 'granted';
        const final = await worker.sendMessageToWorker<ScanState | undefined>('scan', { device, folders }, ++requests);
        if (!final) {
            throw new Error('The scan stopped before it finished');
        }
        scanState.set(final);
    } catch (error) {
        scanState.set({ status: 'error', visited: 0, added: 0, updated: 0, removed: 0, error: error instanceof Error ? error.message : String(error) });
    }
}

/** Opens the system folder picker and remembers the choice; returns whether a folder was added. */
export async function addLocalFolder(): Promise<boolean> {
    const folder = await pickMusicFolder();
    if (!folder) {
        return false;
    }
    localFolders.update((folders) => (folders.includes(folder) ? folders : [...folders, folder]));
    return true;
}

export async function removeLocalFolder(folder: string): Promise<void> {
    localFolders.update((folders) => folders.filter((candidate) => candidate !== folder));
    await localStore.removeMissing(new Set(), folder);
}
