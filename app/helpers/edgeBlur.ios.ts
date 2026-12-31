import type { View } from '@nativescript/core';

// not in the typings of the app, the runtime has it
declare function CGPointMake(x: number, y: number): CGPoint;

const BLUR_TAG = 7311;

/**
 * Fills `container` with a blur that is full at its outer edge and fades out toward the other: the lines of the lyrics blur as they go under the header and the title, as in the design. A system blur view
 * takes its mask as a view (its layer mask is ignored). The container must not take touches (`isUserInteractionEnabled` false) so the list under it keeps scrolling. `solid` is the part of the container (0 to 1, from the outer edge) that stays fully blurred before the fade: the header, the title and the buttons are in it. Call it again when the container changes size.
 */
export function edgeBlur(container: View, edge: 'top' | 'bottom', solid = 0) {
    const host = container.nativeViewProtected;
    if (!host) {
        return;
    }
    let blur = host.viewWithTag(BLUR_TAG);
    if (!blur) {
        blur = UIVisualEffectView.alloc().initWithEffect(UIBlurEffect.effectWithStyle(UIBlurEffectStyle.SystemThinMaterial));
        blur.tag = BLUR_TAG;
        blur.userInteractionEnabled = false;
        host.addSubview(blur);
    }
    blur.frame = host.bounds;
    const mask = UIView.alloc().initWithFrame(host.bounds);
    const gradient = CAGradientLayer.layer();
    gradient.frame = host.bounds;
    gradient.colors = NSArray.arrayWithArray([UIColor.blackColor.CGColor, UIColor.blackColor.CGColor, UIColor.clearColor.CGColor]);
    gradient.locations = NSArray.arrayWithArray([NSNumber.numberWithDouble(0), NSNumber.numberWithDouble(solid), NSNumber.numberWithDouble(1)]);
    gradient.startPoint = CGPointMake(0.5, edge === 'top' ? 0 : 1);
    gradient.endPoint = CGPointMake(0.5, edge === 'top' ? 1 : 0);
    mask.layer.addSublayer(gradient);
    blur.maskView = mask;
}
