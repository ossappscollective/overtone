import { QueueStateStore } from '~/core/queue/QueueStateStore';
import { player } from '../app';
import { libraryPort } from '../library/port';

const store = new QueueStateStore(libraryPort);
const SAVE_DELAY_MS = 1500;
/** While a track plays the state does not change, so the position is written now and then. */
const POSITION_SAVE_MS = 15_000;

/** Brings back the queue of the last session (paused on its track, at its second), then keeps it saved. */
export async function startQueuePersistence(): Promise<void> {
    try {
        const saved = await store.load();
        if (saved && !player.queue.tracks.length) {
            player.restore(saved.snapshot, saved.positionMs, saved.context);
        }
    } catch (error) {
        console.error('queue restore failed', error);
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const save = () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
            const { positionMs, context } = player.current;
            store.save({ snapshot: player.queue.snapshot(), positionMs, context }).catch((error) => console.error('queue save failed', error));
        }, SAVE_DELAY_MS);
    };
    player.subscribe(save);
    player.queue.subscribe(save);
    setInterval(() => player.current.status === 'playing' && save(), POSITION_SAVE_MS);
}
