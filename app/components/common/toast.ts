import { showSnack } from '@nativescript-community/ui-snackbar';

interface ToastOptions {
    /** A single action at the end ("Undo", "View"). */
    action?: string;
    onAction?: () => void;
    /** ms before it hides. */
    duration?: number;
}

/**
 * The one feedback line of the app. Android: a Material snackbar. iOS: the Liquid Glass capsule of ui-snackbar (liquid-toasts).
 * Colours follow the platform theme, never a hex of ours.
 */
export async function showToast(message: string, { action, duration = 3500, onAction }: ToastOptions = {}) {
    try {
        const result = await showSnack({ message, actionText: action, hideDelay: duration });
        if (action && result?.action) {
            onAction?.();
        }
    } catch (error) {
        console.error('toast', error);
    }
}
