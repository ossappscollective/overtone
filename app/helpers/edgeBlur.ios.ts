import type { View } from '@nativescript/core';

const EDGE_TOP = 1;
const EDGE_BOTTOM = 4;

interface EdgeInteraction {
    scrollView: UIScrollView;
    edge: number;
}
interface EdgeInteractionClass {
    new (): EdgeInteraction;
}

/**
 * iOS 26: the blur the system draws where a scroll view slides under a bar (the status bar of Home), here under a view of ours. `container` covers the edge of `list` that blurs, `scrollView` is the list.
 * The lines of the lyrics blur toward the top and the bottom, as in the design. Does nothing before iOS 26.
 */
export function edgeBlur(container: View, scrollView: View, edge: 'top' | 'bottom') {
    const host = container.nativeViewProtected;
    const scroll = scrollView.nativeViewProtected;
    const Interaction: EdgeInteractionClass | undefined = Reflect.get(global, 'UIScrollEdgeElementContainerInteraction');
    if (!Interaction || !host || !(scroll instanceof UIScrollView) || host.interactions.count > 0) {
        return;
    }
    const interaction = new Interaction();
    interaction.scrollView = scroll;
    interaction.edge = edge === 'top' ? EDGE_TOP : EDGE_BOTTOM;
    host.addInteraction(interaction as unknown as UIInteraction);
}
