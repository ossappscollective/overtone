import { Color, type View } from '@nativescript/core';

const SHADOW_LAYER = 'overtone.shadow';
const FILL_TAG = 7301;
const THUMB_TAG = 7302;
/** The capsule of the tab bar starts this far in from the bar (see raiseBars). */
const LEFT_OF_CAPSULE = 21;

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
/** For controls in a list: a cell clips what falls outside it, so the shadow stays within the margin around the control. */
export const MEDIUM: Elevation = { offset: 6, radius: 9, opacity: 0.24 };
export const SHORT: Elevation = { offset: 5, radius: 8, opacity: 0.3 };
/** The mini player. */
export const MINI: Elevation = { offset: 4, radius: 12, opacity: 0.26 };

/** The system segmented control draws a grey glass: `fill` (the light grey of the design bar) covers its background and `thumb` (the raised white pill of the design) sits under the lens of the selected segment. */
export interface Fills {
    fill?: string;
    thumb?: string;
}

export function raise(view: View, elevation: Elevation = DESIGN, fills: Fills = {}) {
    const native = view.nativeViewProtected;
    const host = native?.superview?.layer;
    if (!host) {
        return;
    }
    const key = `${native.hash}`;
    drawShadow(host, native.layer, key, native.frame, elevation);
    if (native instanceof UISegmentedControl) {
        paintSegmented(native, fills);
    }
    unclip(view);
}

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
            chain.forEach((view) => (view.clipsToBounds = false));
            return;
        }
        current = current.superview;
    }
}

function paintSegmented(native: UISegmentedControl, { fill, thumb }: Fills) {
    const { width, height } = native.bounds.size;
    const pill = (tag: number, color: string | undefined, index: number) => {
        let layer = native.viewWithTag(tag);
        if (!color) {
            layer?.removeFromSuperview();
            return;
        }
        if (!layer) {
            layer = UIView.new();
            layer.tag = tag;
            layer.userInteractionEnabled = false;
            native.insertSubviewAtIndex(layer, index);
        }
        layer.backgroundColor = new Color(color).ios;
        return layer;
    };
    const base = pill(FILL_TAG, fill, 1);
    if (base) {
        base.frame = native.bounds;
        base.layer.cornerRadius = height / 2;
        base.alpha = 0.85;
    }
    const lens = pill(THUMB_TAG, thumb, 2);
    if (lens && native.numberOfSegments > 0 && native.selectedSegmentIndex >= 0) {
        const segmentWidth = width / native.numberOfSegments;
        const frame = CGRectMake(native.selectedSegmentIndex * segmentWidth + 2, 2, segmentWidth - 4, height - 4);
        lens.layer.cornerRadius = (height - 4) / 2;
        // the selected pill is raised a little (docs/design: 0 1 6 at .18)
        lens.layer.shadowColor = UIColor.blackColor.CGColor;
        lens.layer.shadowOpacity = 0.18;
        lens.layer.shadowOffset = CGSizeMake(0, 1);
        lens.layer.shadowRadius = 3;
        if (lens.frame.size.width > 0) {
            UIView.animateWithDurationAnimations(0.25, () => (lens.frame = frame));
        } else {
            lens.frame = frame;
        }
    }
}

// the tokens write a translucent colour as css does, #RRGGBBAA; Color reads #AARRGGBB
function fromCssHex(hex: string) {
    const digits = hex.replace('#', '');
    if (digits.length !== 8) {
        return new Color(hex);
    }
    const [red, green, blue, alpha] = [0, 2, 4, 6].map((start) => parseInt(digits.slice(start, start + 2), 16));
    return new Color(alpha, red, green, blue);
}

let tabBarInUse: UITabBar | undefined;

/**
 * The mini player floats right over the tab bar: on the tabs its shadow is a layer of the tab bar's own stack, under the bar (so both drop their shadow under, none falls on the other); on a pushed page
 * (no tab bar) it is a layer under the capsule, as for the other controls.
 */
export function raiseMini(view: View, onTabs: boolean) {
    const native = view.nativeViewProtected;
    const tabHost = tabBarInUse?.superview?.layer;
    if (!native?.superview) {
        return;
    }
    if (onTabs && tabBarInUse?.window && tabHost) {
        unraise(view);
        const frame = native.convertRectToView(native.bounds, tabBarInUse.superview);
        const under = findLayer(tabHost, `${SHADOW_LAYER}.tabbar`) ?? tabBarInUse.layer;
        drawShadow(tabHost, under, 'mini', frame, MINI);
    } else {
        if (tabHost) {
            findLayer(tabHost, `${SHADOW_LAYER}.mini`)?.removeFromSuperlayer();
        }
        raise(view, MINI);
    }
}

export function unraiseMini(view: View) {
    unraise(view);
    const tabHost = tabBarInUse?.superview?.layer;
    if (tabHost) {
        findLayer(tabHost, `${SHADOW_LAYER}.mini`)?.removeFromSuperlayer();
    }
}

/** The system tab bar is a capsule inside a bar as wide as the screen (21 in from the sides, 62 high, measured on iOS 26): it gets the shadow of the design and a white base. */
export function raiseBars(tabBar: UITabBar, fill: string, indicator: string, selected: number, count: number) {
    tabBarInUse = tabBar;
    const host = tabBar.superview?.layer;
    if (!host) {
        return;
    }
    const { origin, size } = tabBar.frame;
    const capsule = CGRectMake(origin.x + LEFT_OF_CAPSULE, origin.y, size.width - 2 * LEFT_OF_CAPSULE, 62);
    drawShadow(host, tabBar.layer, 'tabbar', capsule, DESIGN);
    // the shadow of the mini player stays under the one of the bar
    const mini = findLayer(host, `${SHADOW_LAYER}.mini`);
    const barShadow = findLayer(host, `${SHADOW_LAYER}.tabbar`);
    if (mini && barShadow) {
        host.insertSublayerBelow(mini, barShadow);
    }
    drawBase(host, tabBar.layer, capsule, fill);
    drawLozenge(host, tabBar.layer, capsule, fromCssHex(indicator), selected, count);
}

// a white capsule right under the glass of the system bar: the glass shows what is behind it, which would otherwise be the page and its pictures
function drawBase(host: CALayer, below: CALayer, frame: CGRect, fill: string) {
    let layer = findLayer(host, `${SHADOW_LAYER}.base`);
    if (!layer) {
        layer = CALayer.layer();
        layer.name = `${SHADOW_LAYER}.base`;
        host.insertSublayerBelow(layer, below);
    }
    layer.frame = frame;
    layer.cornerRadius = frame.size.height / 2;
    layer.backgroundColor = new Color(fill).ios.CGColor;
    layer.opacity = 0.8;
}

// The system draws the lozenge of the selected item as grey glass and has no tint for it: the one of the design is a pill under that glass
function drawLozenge(host: CALayer, below: CALayer, capsule: CGRect, color: Color, selected: number, count: number) {
    const PADDING = 6;
    const ITEM_INSET = 74;
    const LOZENGE_WIDTH = 98;
    let layer = findLayer(host, `${SHADOW_LAYER}.lozenge`);
    if (!layer) {
        layer = CALayer.layer();
        layer.name = `${SHADOW_LAYER}.lozenge`;
        host.insertSublayerBelow(layer, below);
    }
    // measured on iOS 26: the items are centred 74 from the edge of the bar and evenly spaced, the system lozenge is 98 wide
    const barWidth = capsule.size.width + 2 * LEFT_OF_CAPSULE;
    const pitch = (barWidth - 2 * ITEM_INSET) / (count - 1);
    const height = capsule.size.height - 2 * PADDING;
    layer.frame = CGRectMake(ITEM_INSET + selected * pitch - LOZENGE_WIDTH / 2, capsule.origin.y + PADDING, LOZENGE_WIDTH, height);
    layer.cornerRadius = height / 2;
    layer.backgroundColor = color.ios.CGColor;
}

function drawShadow(host: CALayer, below: CALayer, key: string, frame: CGRect, elevation: Elevation) {
    const { width, height } = frame.size;
    let shadow = findLayer(host, `${SHADOW_LAYER}.${key}`);
    if (!shadow) {
        shadow = CALayer.layer();
        shadow.name = `${SHADOW_LAYER}.${key}`;
        host.insertSublayerBelow(shadow, below);
    }
    shadow.frame = frame;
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
    if (host) {
        findLayer(host, `${SHADOW_LAYER}.${native.hash}`)?.removeFromSuperlayer();
    }
}

function findLayer(host: CALayer, name: string): CALayer | undefined {
    const layers = host.sublayers;
    for (let index = 0; index < (layers?.count ?? 0); index++) {
        const layer = layers.objectAtIndex(index);
        if (layer.name === name) {
            return layer;
        }
    }
    return undefined;
}
