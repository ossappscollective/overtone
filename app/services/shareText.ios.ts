import { Utils } from '@nativescript/core';

export function shareText(text: string) {
    const controller = UIActivityViewController.alloc().initWithActivityItemsApplicationActivities(NSArray.arrayWithObject(text), null);
    Utils.ios.getRootViewController()?.presentViewControllerAnimatedCompletion(controller, true, null);
}
