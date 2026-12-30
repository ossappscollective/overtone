import { Utils } from '@nativescript/core';

export function shareText(text: string, title = 'Share') {
    const intent = new android.content.Intent(android.content.Intent.ACTION_SEND);
    intent.setType('text/plain');
    intent.putExtra(android.content.Intent.EXTRA_TEXT, text);
    const chooser = android.content.Intent.createChooser(intent, title);
    chooser.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
    Utils.android.getApplicationContext().startActivity(chooser);
}
