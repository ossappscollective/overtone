export type FormPhase = 'idle' | 'checking' | 'failed';

/** The primary button of the token sheet: Save, Checking… (a second tap does nothing), Try again. */
export function saveButton(phase: FormPhase, canSave: boolean): { text: string; disabled: boolean; busy: boolean } {
    if (phase === 'checking') {
        return { text: 'Checking…', disabled: false, busy: true };
    }
    return { text: phase === 'failed' ? 'Try again' : 'Save', disabled: !canSave, busy: false };
}

/** The line under the field: the format hint, the checking state, or what the source answered. */
export function helperLine(phase: FormPhase, hint: string | undefined, error: string | undefined, sourceName: string): { kind: 'hint' | 'checking' | 'error'; text: string } | undefined {
    if (phase === 'checking') {
        return { kind: 'checking', text: `Checking with ${sourceName}…` };
    }
    if (phase === 'failed' && error) {
        return { kind: 'error', text: error };
    }
    return hint ? { kind: 'hint', text: hint } : undefined;
}
