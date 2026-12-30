type Listener = () => void;

/** The part of `AbortSignal` the app uses: `aborted`, `addEventListener('abort')`, `removeEventListener`. The NativeScript runtimes have no `AbortController`. */
export class PolyfilledAbortSignal {
    aborted = false;
    private readonly listeners = new Set<Listener>();

    addEventListener(_type: 'abort', listener: Listener) {
        this.listeners.add(listener);
    }

    removeEventListener(_type: 'abort', listener: Listener) {
        this.listeners.delete(listener);
    }

    fire() {
        this.aborted = true;
        for (const listener of [...this.listeners]) {
            listener();
        }
        this.listeners.clear();
    }
}

export class PolyfilledAbortController {
    readonly signal = new PolyfilledAbortSignal();

    abort() {
        if (!this.signal.aborted) {
            this.signal.fire();
        }
    }
}

export function installAbortPolyfill(target: Record<string, unknown> = globalThis as unknown as Record<string, unknown>) {
    if (typeof target.AbortController === 'undefined') {
        target.AbortController = PolyfilledAbortController;
        target.AbortSignal = PolyfilledAbortSignal;
    }
}
