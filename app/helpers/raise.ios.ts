import type { View } from '@nativescript/core';

const SHADOW_LAYER = 'overtone.shadow';

/**
 * The elevation of the design (`0 10 30` at .28) for a view that draws its own translucent shape natively (a glass surface, the system segmented control). A css shadow does not know that shape and draws a rectangle;
 * a layer shadow of the view itself shows through the glass as a grey fill. The shadow here is a layer of its own under the view, cut by a mask so that only what is outside the capsule is drawn, as css does.
 * Call it again when the size changes.
 */
export interface Elevation {
    offset: number;
    radius: number;
    opacity: number;
}

/** The shadow of the design, and a short one for what sits right above another control (a header button over the scope control). */
export const DESIGN: Elevation = { offset: 10, radius: 15, opacity: 0.28 };
export const SHORT: Elevation = { offset: 3, radius: 5, opacity: 0.22 };

export function raise(view: View, elevation: Elevation = DESIGN) {
    const native = view.nativeViewProtected;
    const host = native?.superview?.layer;
    if (!host) {
        return;
    }
    const { width, height } = native.bounds.size;
    let shadow = host.sublayers ? findShadow(host, native) : undefined;
    if (!shadow) {
        shadow = CALayer.layer();
        shadow.name = `${SHADOW_LAYER}.${native.hash}`;
        host.insertSublayerBelow(shadow, native.layer);
    }
    shadow.frame = native.frame;
    shadow.shadowColor = UIColor.blackColor.CGColor;
    shadow.shadowOpacity = elevation.opacity;
    shadow.shadowOffset = CGSizeMake(0, elevation.offset);
    shadow.shadowRadius = elevation.radius;
    const capsule = UIBezierPath.bezierPathWithRoundedRectCornerRadius(CGRectMake(0, 0, width, height), height / 2);
    shadow.shadowPath = capsule.CGPath;
    // everything but the capsule: the big rectangle and the capsule, filled with the even-odd rule
    const outside = UIBezierPath.bezierPathWithRect(CGRectMake(-40, -40, width + 80, height + 80));
    outside.appendPath(capsule);
    const mask = CAShapeLayer.layer();
    mask.path = outside.CGPath;
    mask.fillRule = 'even-odd';
    mask.frame = CGRectMake(0, 0, width, height);
    shadow.mask = mask;
}

/** Takes the shadow layer of a view away (its host layer keeps it when the view goes). */
export function unraise(view: View) {
    const native = view.nativeViewProtected;
    const host = native?.superview?.layer;
    const shadow = host && findShadow(host, native);
    shadow?.removeFromSuperlayer();
}

function findShadow(host: CALayer, native: UIView): CALayer | undefined {
    const name = `${SHADOW_LAYER}.${native.hash}`;
    const layers = host.sublayers;
    for (let index = 0; index < (layers?.count ?? 0); index++) {
        const layer = layers.objectAtIndex(index);
        if (layer.name === name) {
            return layer;
        }
    }
    return undefined;
}
