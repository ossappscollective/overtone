import { Utils } from '@nativescript/core';

/** AVRoutePickerView is a button that opens the picker: it is put on screen for a moment and tapped from code. */
export function showOutputPicker() {
    const host = Utils.ios.getRootViewController()?.view;
    if (!host) {
        return;
    }
    const picker = AVRoutePickerView.new();
    picker.frame = CGRectMake(0, 0, 1, 1);
    picker.alpha = 0.01;
    host.addSubview(picker);
    for (let index = 0; index < picker.subviews.count; index++) {
        const child = picker.subviews.objectAtIndex(index);
        if (child instanceof UIButton) {
            child.sendActionsForControlEvents(UIControlEvents.TouchUpInside);
        }
    }
    setTimeout(() => picker.removeFromSuperview(), 1000);
}
