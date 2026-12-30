import { describe, expect, it } from 'vitest';
import { helperLine, saveButton } from './tokenForm';

describe('saveButton', () => {
    it('is disabled while the form cannot be saved', () => {
        expect(saveButton('idle', false)).toEqual({ text: 'Save', disabled: true, busy: false });
    });

    it('is Save once the secret is filled', () => {
        expect(saveButton('idle', true)).toEqual({ text: 'Save', disabled: false, busy: false });
    });

    it('shows Checking while the source answers and ignores a second tap', () => {
        expect(saveButton('checking', true)).toEqual({ text: 'Checking…', disabled: false, busy: true });
    });

    it('offers Try again after a rejection, disabled again when the field was emptied', () => {
        expect(saveButton('failed', true)).toEqual({ text: 'Try again', disabled: false, busy: false });
        expect(saveButton('failed', false)).toEqual({ text: 'Try again', disabled: true, busy: false });
    });
});

describe('helperLine', () => {
    it('shows the format hint when idle', () => {
        expect(helperLine('idle', 'Looks like a 36 character token.', undefined, 'ListenBrainz')).toEqual({ kind: 'hint', text: 'Looks like a 36 character token.' });
    });

    it('names the source while checking', () => {
        expect(helperLine('checking', 'hint', undefined, 'ListenBrainz')).toEqual({ kind: 'checking', text: 'Checking with ListenBrainz…' });
    });

    it('shows what the source answered after a rejection', () => {
        expect(helperLine('failed', 'hint', 'ListenBrainz rejected this token (401).', 'ListenBrainz')).toEqual({ kind: 'error', text: 'ListenBrainz rejected this token (401).' });
    });

    it('shows nothing when idle without a hint', () => {
        expect(helperLine('idle', undefined, undefined, 'ListenBrainz')).toBeUndefined();
    });
});
