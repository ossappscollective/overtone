import type { View } from '@nativescript/core';

/** A list cell clips what falls outside it: the (css) shadow of a control in a cell would be cut at the edge of the cell. */
export function unclip(view: View) {
    const native = view.nativeViewProtected;
    if (!native) {
        return;
    }
    const chain: UIView[] = [];
    let current = native.superview;
    while (current && chain.length < 8) {
        chain.push(current);
        if (current instanceof UICollectionViewCell) {
            chain.forEach((ancestor) => (ancestor.clipsToBounds = false));
            return;
        }
        current = current.superview;
    }
}
