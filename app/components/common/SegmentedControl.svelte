<script lang="ts">
    import type { NativeViewElementNode } from '@nativescript-community/svelte-native/dom';
    import { SegmentedBar, SegmentedBarItem } from '@nativescript-community/ui-segmentedbar';
    import { Color, FormattedString, Span } from '@nativescript/core';
    import { MEDIUM, raise, unraise } from '~/helpers/raise';
    import { isIOS } from '~/utils/platform';
    import { tokenColors } from '~/helpers/tokens';

    interface Option {
        value: string;
        label: string;
        /** iOS: the colours of the dots drawn before the label (the source dots of the scope control). */
        dots?: string[];
    }
    interface Props {
        /** Two to five short choices. */
        options: readonly Option[];
        value: string;
        onSelect: (value: string) => void;
        /** iOS (the default there): keep the Liquid Glass of the system control, no fill and no selection tint of our own, and the elevation of the design. */
        glass?: boolean;
        [key: string]: any;
    }
    const { glass = isIOS, onSelect, options, value, ...rest }: Props = $props();

    // The bar takes its items as a property (its children are added one at a time, which its item list does not support). They depend on the
    // labels only, never on `value`: buttons made again on each tap came out in the wrong container colour on Android.
    const labels = $derived(options.map((option) => `${option.label}\u0001${option.dots?.join(',') ?? ''}`).join('\u0000'));
    const items = $derived.by(() => {
        const ink = $tokenColors.ink;
        return labels.split('\u0000').map((entry) => {
            const [label, dots] = entry.split('\u0001');
            const item = new SegmentedBarItem();
            if (__IOS__ && dots) {
                // UISegmentedControl only shows a title or an image: the plugin draws the spans of a formatted title into the image of the segment
                const text = new FormattedString();
                dots.split(',').forEach((color) => {
                    const dot = new Span();
                    dot.text = '\u25CF';
                    dot.color = new Color(color);
                    dot.fontSize = dots.includes(',') ? 9 : 11;
                    text.spans.push(dot);
                });
                const title = new Span();
                title.text = ` ${label}`;
                title.color = new Color(ink);
                title.fontSize = 14;
                text.spans.push(title);
                item.formattedText = text;
            } else {
                item.title = label;
            }
            return item;
        });
    });
    const itemsProps: Record<string, unknown> = $derived({ items });
    const selectedIndex = $derived(Math.max(0, options.findIndex((option) => option.value === value)));

    function onIndexChange(event: { value?: number; newIndex?: number }) {
        glass && bar?.nativeView && raise(bar.nativeView, MEDIUM, { fill: $tokenColors.background, thumb: $tokenColors.chrome });
        const option = options[event.newIndex ?? event.value ?? -1];
        if (option && option.value !== value) {
            onSelect(option.value);
        }
    }

    let bar: NativeViewElementNode<SegmentedBar> | undefined = $state();

    // Android: the toggle group gives the buttons its own container colours while it animates the change: ours are set on the buttons,
    // chosen = tint with onTint text, the others the control fill with ink.
    function colorStates(checkedColor: string, uncheckedColor: string) {
        const states = Array.create('[I', 2);
        const checkedState = Array.create('int', 1);
        // android.R.attr.state_checked: the R classes are not in the metadata of the app
        checkedState[0] = 16842912;
        states[0] = checkedState;
        states[1] = Array.create('int', 0);
        const colorList = Array.create('int', 2);
        colorList[0] = new Color(checkedColor).android;
        colorList[1] = new Color(uncheckedColor).android;
        return new android.content.res.ColorStateList(states, colorList);
    }
    function applyTint(count: number, theme: typeof $tokenColors) {
        const native = bar?.nativeView?.android;
        if (!native) {
            return;
        }
        const background = colorStates(theme.tint, theme.controlFill);
        const text = colorStates(theme.onTint, theme.ink);
        for (let index = 0; index < count; index++) {
            const button = native.getChildAt(index);
            button?.setBackgroundTintList(background);
            button?.setTextColor(text);
        }
    }
    // a bar in a tab that was never shown is created late: the colours are put again once it is loaded
    function onLoaded() {
        if (glass && bar?.nativeView) {
            raise(bar.nativeView, MEDIUM, { fill: $tokenColors.background, thumb: $tokenColors.chrome });
        }
        const [count, theme] = [options.length, $tokenColors];
        [0, 100, 400].forEach((delay) => setTimeout(() => applyTint(count, theme), delay));
    }
    $effect(() => {
        if (!__ANDROID__ || !bar) {
            return;
        }
        const count = options.length;
        const theme = $tokenColors;
        void value;
        void items;
        const timers = [0, 60, 160, 450].map((delay) => setTimeout(() => applyTint(count, theme), delay));
        return () => timers.forEach(clearTimeout);
    });

    // iOS: UISegmentedControl, selected segment tint and its title colour
    $effect(() => {
        const native = bar?.nativeView?.ios;
        if (!__IOS__ || !native) {
            return;
        }
        const theme = $tokenColors;
        void items;
        if (glass) {
            return;
        }
        native.selectedSegmentTintColor = new Color(theme.tint).ios;
        native.backgroundColor = new Color(theme.controlFill).ios;
        const selectedAttributes = NSDictionary.dictionaryWithObjectForKey(new Color(theme.onTint).ios, NSForegroundColorAttributeName);
        const normalAttributes = NSDictionary.dictionaryWithObjectForKey(new Color(theme.ink).ios, NSForegroundColorAttributeName);
        native.setTitleTextAttributesForState(selectedAttributes as never, UIControlState.Selected);
        native.setTitleTextAttributesForState(normalAttributes as never, UIControlState.Normal);
    });
</script>

<uisegmentedbar bind:this={bar} class="mpSegmented" onlayoutChanged={() => glass && bar?.nativeView && raise(bar.nativeView, MEDIUM, { fill: $tokenColors.background, thumb: $tokenColors.chrome })} onunloaded={() => glass && bar?.nativeView && unraise(bar.nativeView)} apportionsSegmentWidthsByContent={false} onloaded={onLoaded} onselectedIndexChange={onIndexChange} {selectedIndex} {...itemsProps} {...rest} />
