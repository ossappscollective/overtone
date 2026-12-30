/** Holds the links the system hands over before the first page is on screen (a cold start) and replays them once `ready` is called. */
export function createLinkQueue(handle: (url: string) => void) {
    let isReady = false;
    const pending: string[] = [];
    return {
        push(url: string) {
            if (isReady) {
                handle(url);
            } else if (!pending.includes(url)) {
                pending.push(url);
            }
        },
        ready() {
            if (isReady) {
                return;
            }
            isReady = true;
            for (const url of pending.splice(0)) {
                handle(url);
            }
        }
    };
}
