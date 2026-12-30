import { describe, expect, it } from 'vitest';
import { PolyfilledAbortController, installAbortPolyfill } from './abortPolyfill';

describe('abort polyfill', () => {
    it('notifies listeners once and flags the signal', () => {
        const controller = new PolyfilledAbortController();
        let calls = 0;
        controller.signal.addEventListener('abort', () => calls++);
        controller.abort();
        controller.abort();
        expect(controller.signal.aborted).toBe(true);
        expect(calls).toBe(1);
    });

    it('does not call a removed listener', () => {
        const controller = new PolyfilledAbortController();
        let calls = 0;
        const listener = () => calls++;
        controller.signal.addEventListener('abort', listener);
        controller.signal.removeEventListener('abort', listener);
        controller.abort();
        expect(calls).toBe(0);
    });

    it('only installs when the runtime has none', () => {
        const target: Record<string, unknown> = {};
        installAbortPolyfill(target);
        expect(target.AbortController).toBe(PolyfilledAbortController);
        const existing = class {};
        const withNative: Record<string, unknown> = { AbortController: existing };
        installAbortPolyfill(withNative);
        expect(withNative.AbortController).toBe(existing);
    });
});
