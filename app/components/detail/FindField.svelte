<script lang="ts">
    import { View } from '@nativescript/core';
    import { releaseSearchFocus } from '../search/focus';

    // The filter field of a page of songs. Not kept between visits: the page holds the text.
    interface Props {
        hint: string;
        text: string;
        onChange: (text: string) => void;
    }
    const { hint, onChange, text }: Props = $props();

    // the Android search view takes the focus (and the keyboard) when it is created, and a recycled row creates it again: give it back, a tap brings the keyboard
    function keepOffFind(bar: unknown) {
        if (bar instanceof View) {
            releaseSearchFocus(bar);
            [50, 300].forEach((delay) => setTimeout(() => releaseSearchFocus(bar), delay));
        }
    }
</script>

<uisearchbar class="mpSearchField" {hint} margin="4 16 0" onclear={() => onChange('')} onloaded={(event) => keepOffFind(event.object)} ontextChange={(event) => onChange(event.value ?? '')} {text} />
