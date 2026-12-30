import { Application, Utils } from '@nativescript/core';

/** Opens the system share sheet with `text` (a title and a link). */
export async function share(text: string): Promise<void> {
    if (__ANDROID__) {
        const intent = new android.content.Intent(android.content.Intent.ACTION_SEND);
        intent.setType('text/plain');
        intent.putExtra(android.content.Intent.EXTRA_TEXT, text);
        const chooser = android.content.Intent.createChooser(intent, null);
        chooser.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
        Utils.android.getApplicationContext().startActivity(chooser);
    } else {
        const controller = UIActivityViewController.alloc().initWithActivityItemsApplicationActivities([text], null);
        Utils.ios.getVisibleViewController(Application.ios.rootController).presentViewControllerAnimatedCompletion(controller, true, null);
    }
}
