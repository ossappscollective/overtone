import { prompt } from '@nativescript-community/ui-dialogs';

export interface TextPromptOptions {
    title: string;
    /** The floating label of the field (Android) and its hint. */
    label: string;
    /** One line under the title (the iOS alert shows it, the Android dialog too). */
    message?: string;
    /** The field is pre-filled with it; leaving it unchanged is the same as cancelling. */
    initial?: string;
    /** The confirm button: "Rename", "Create". */
    action: string;
}

/** A short single value (rename or new playlist): the native alert (iOS) or Material dialog (Android) with one field. Resolves to the new text, or undefined when cancelled, empty or unchanged. */
export async function textPrompt({ action, initial = '', label, message, title }: TextPromptOptions): Promise<string | undefined> {
    const answer = await prompt({
        title,
        message,
        hintText: label,
        defaultText: initial,
        okButtonText: action,
        cancelButtonText: 'Cancel',
        autoFocus: true,
        textFieldProperties: { autocapitalizationType: 'words', autocorrect: false }
    });
    const text = answer.text?.trim();
    return answer.result && text && text !== initial.trim() ? text : undefined;
}
