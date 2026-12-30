import '@nativescript/core/globals';
import { BaseWorker, type WorkerEvent } from '@akylas/nativescript-app-utils/worker/BaseWorker';
import { type ScanJob, runScanJob } from './scanJob';

const context: Worker = self as any;

/** Reads the device library and the picked folders off the UI thread: tag reading and cover extraction are what stutter a big library. */
class ScanWorker extends BaseWorker {
    async receivedMessage(event: WorkerEvent) {
        const { id, messageData, type } = event.data;
        try {
            if (type === 'scan') {
                const job: ScanJob = typeof messageData === 'string' ? JSON.parse(messageData) : messageData;
                const state = await runScanJob(job, (progress) => this.notify({ eventName: 'scanProgress', state: progress }));
                (global as any).postMessage({ id, type, messageData: JSON.stringify(state) });
            }
        } catch (error) {
            (global as any).postMessage({ id, type, error: JSON.stringify({ message: error.toString(), stack: error.stack }) });
        }
    }
}
const worker = new ScanWorker(context);
