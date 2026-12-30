import { DEVICE_LIBRARY_LABEL, type EnumerateOptions, type EnumerateResult, artworkDirectory, enumerateDeviceAudio, enumerateFolder, folderLabel } from './LocalDevice';
import { localStore } from './store';

export interface ScanState {
    status: 'idle' | 'scanning' | 'done' | 'error';
    /** What is being scanned right now. */
    label?: string;
    visited: number;
    added: number;
    updated: number;
    removed: number;
    error?: string;
}

export interface ScanJob {
    /** The audio permission is granted: scan what the system indexes. */
    device: boolean;
    folders: string[];
}

/** Scans the device library, then the picked folders, saving each batch as it comes. Runs in the scan worker; never throws, the outcome is in the returned state. */
export async function runScanJob(job: ScanJob, publish: (state: ScanState) => void): Promise<ScanState> {
    const state: ScanState = { status: 'scanning', visited: 0, added: 0, updated: 0, removed: 0 };
    const emitState = () => publish({ ...state });
    try {
        const sources: { label: string; run: (options: EnumerateOptions) => Promise<EnumerateResult>; knownPrefix: string }[] = [];
        if (job.device) {
            sources.push({ label: DEVICE_LIBRARY_LABEL, run: enumerateDeviceAudio, knownPrefix: '' });
        }
        for (const folder of job.folders) {
            sources.push({ label: folderLabel(folder), run: (options) => enumerateFolder(folder, options), knownPrefix: folder });
        }
        if (!sources.length) {
            throw new Error('Allow access to your music or pick a folder first');
        }
        const directory = artworkDirectory();
        for (const source of sources) {
            state.label = source.label;
            emitState();
            const base = state.visited;
            // device scans are told apart from folders by the prefix their result carries; this lookup is only an optimisation, so all rows are offered
            const known = await localStore.fingerprints(source.knownPrefix);
            const result = await source.run({
                known,
                artworkDirectory: directory,
                emit: async (files) => {
                    const saved = await localStore.upsertScan(files);
                    state.added += saved.added;
                    state.updated += saved.updated;
                    emitState();
                },
                report: (visited) => {
                    state.visited = base + visited;
                    emitState();
                }
            });
            state.removed += await localStore.removeMissing(result.seen, result.prefix);
        }
        state.status = 'done';
        state.label = undefined;
    } catch (error) {
        state.status = 'error';
        state.error = error instanceof Error ? error.message : String(error);
    }
    return { ...state };
}
