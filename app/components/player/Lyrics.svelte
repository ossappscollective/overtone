<script lang="ts">
    import CollectionView from '@nativescript-community/ui-collectionview/svelte5/CollectionView.svelte';
    import { type CollectionView as NativeCollectionView, SnapPosition } from '@nativescript-community/ui-collectionview';
    import type { NativeViewElementNode } from '@nativescript-community/svelte-native/dom';
    import type { Label } from '@nativescript-community/ui-label';
    import { AccessibilityRole, ApplicationSettings, View } from '@nativescript/core';
    import { edgeBlur } from '~/helpers/edgeBlur';
    import { NO_LYRICS, type Lyrics, lyricsFooter } from '~/core/lyrics/types';
    import { lineLook, lineProgress, lineSpans, sungCharacters } from '~/core/lyrics/lineView';
    import { blendHex } from '~/core/ui/color';
    import { tokenColors } from '~/helpers/tokens';
    import { player, playerState } from '~/services/app';
    import { getLyrics, lyricsWordSync } from '~/services/library/lyrics';
    import { shareText } from '~/services/shareText';
    import { isIOS } from '~/utils/platform';
    import GlassButton from '../common/GlassButton.svelte';
    import Icon from '../common/Icon.svelte';
    import { setLineSpans } from './lineText';
    import { stableId } from '../common/listKeys';

    interface Props {
        /** The page is the one shown by the pager: the position is only followed then. */
        active: boolean;
        [key: string]: any;
    }
    const { active, ...rest }: Props = $props();

    const TEXT_SIZES = [23, 27, 31];
    const KEY_SIZE = 'lyrics_text_size';
    /** A word is lit up to this much late, so it stays well under the time a word takes to sing. */
    const POSITION_POLL_MS = 100;
    const EDGE_BLUR = 72;

    const track = $derived($playerState.track);
    let lyrics = $state.raw<Lyrics>(NO_LYRICS);
    let loading = $state(true);
    let attempt = $state(0);
    let position = $state(0);
    let sizeIndex = $state(Math.min(TEXT_SIZES.length - 1, Math.max(0, ApplicationSettings.getNumber(KEY_SIZE, 1))));
    let list = $state.raw<NativeViewElementNode<NativeCollectionView> | undefined>();
    // iOS: room above the first and below the last line, so that every line can be centred
    let listHeight = $state(0);

    $effect(() => {
        if (!active) {
            return;
        }
        position = player.current.positionMs;
        const ticker = setInterval(() => (position = player.current.positionMs), POSITION_POLL_MS);
        return () => clearInterval(ticker);
    });

    $effect(() => {
        const wanted = track;
        void attempt;
        if (!wanted) {
            return;
        }
        const controller = new AbortController();
        loading = true;
        getLyrics(wanted, controller.signal)
            .then((found) => !controller.signal.aborted && ((lyrics = found), (loading = false)))
            .catch(() => !controller.signal.aborted && ((lyrics = { ...NO_LYRICS, failed: true }), (loading = false)));
        return () => controller.abort();
    });

    const trackId = $derived(track?.refs.map((ref) => `${ref.source}/${ref.id}`).join('|') ?? '');
    const synced = $derived(lyrics.state === 'synced');
    const index = $derived(synced ? lineProgress(lyrics.lines, position).index : -1);
    const sung = $derived($lyricsWordSync && index >= 0 ? sungCharacters(lyrics.lines[index], position) : 0);
    const textSize = $derived(TEXT_SIZES[sizeIndex]);
    const items = $derived(
        lyrics.lines.map((line, lineIndex) => {
            const look = lineLook(synced ? lineIndex - index : undefined);
            return { key: `lyric:${trackId}:${lineIndex}`, text: line.text || '♪', timeMs: line.timeMs, opacity: look.opacity, blurClass: look.blur > 0 ? `mpLyricBlur${Math.ceil(look.blur / 1.5)}` : '', current: synced && lineIndex === index, sung: lineIndex === index ? sung : 0 };
        })
    );
    const dim = $derived(blendHex($tokenColors.ink, $tokenColors.background, 0.45));
    const footer = $derived(lyricsFooter(lyrics));

    $effect(() => {
        if (active && index >= 0) {
            if (isIOS) {
                list?.nativeView?.scrollToIndex(index, true, SnapPosition.CENTER);
            } else {
                list?.nativeView?.scrollToIndex(Math.max(0, index - 1), true);
            }
        }
    });

    interface LineTextParams {
        text: string;
        sung: number;
        ink: string;
        dim: string;
    }
    // the text goes in as a native attributed string: a <formattedstring> child breaks when the collection view recycles the cell
    function lineText(node: NativeViewElementNode<Label>, params: LineTextParams) {
        const apply = (next: LineTextParams) => {
            const label = node.nativeView;
            if (label.nativeTextViewProtected) {
                setLineSpans(label, lineSpans(next.text, next.sung, next.ink, next.dim));
            } else {
                label.once('loaded', () => setLineSpans(label, lineSpans(next.text, next.sung, next.ink, next.dim)));
            }
        };
        apply(params);
        return { update: apply };
    }

    function cycleSize() {
        sizeIndex = (sizeIndex + 1) % TEXT_SIZES.length;
        ApplicationSettings.setNumber(KEY_SIZE, sizeIndex);
    }
    const share = () => shareText(lyrics.lines.map((line) => line.text).join('\n'), track?.title);
</script>

<gridlayout class="mpLyrics" rows="*,auto" {...rest}>
    {#if lyrics.lines.length}
        <CollectionView bind:element={list} {items} itemIdGenerator={(item) => stableId(item.key)} onlayoutChanged={(event) => event.object instanceof View && (listHeight = event.object.getActualSize().height)} paddingBottom={isIOS ? listHeight / 2 : 0} paddingTop={isIOS ? listHeight / 2 : 0} row={0}>
            {#snippet children({ item })}
                <label class={`mpLyricLine ${item.blurClass}`} fontSize={textSize} lineHeight={textSize * 1.18} accessibilityLabel={item.text} ontap={() => synced && item.timeMs !== undefined && player.seek(item.timeMs)} opacity={item.opacity} textWrap={true} use:lineText={{ text: item.text, sung: item.sung, ink: $tokenColors.ink, dim }} />
            {/snippet}
        </CollectionView>
        <!-- iOS: the lines blur toward the top and the bottom edge, as in the design -->
        {#if isIOS && list?.nativeView}
            <gridlayout height={EDGE_BLUR} isUserInteractionEnabled={false} onloaded={(event) => event.object instanceof View && list?.nativeView && edgeBlur(event.object, list.nativeView, 'top')} row={0} verticalAlignment="top" />
            <gridlayout height={EDGE_BLUR} isUserInteractionEnabled={false} onloaded={(event) => event.object instanceof View && list?.nativeView && edgeBlur(event.object, list.nativeView, 'bottom')} row={0} verticalAlignment="bottom" />
        {/if}
    {:else}
        <stacklayout margin="0 32" row={0} verticalAlignment="middle">
            {#if loading}
                <label class="mpLyricMessage" text="Loading lyrics" />
            {:else if lyrics.failed}
                <label class="mpLyricMessage" text="Could not load the lyrics" />
                <label class="mpQueueDone" horizontalAlignment="center" marginTop={12} ontap={() => attempt++} text="Retry" />
            {:else}
                <label class="mpLyricMessage" text="No lyrics for this song" />
            {/if}
        </stacklayout>
    {/if}

    <gridlayout columns="auto,*,auto,auto" margin="4 24 20" row={1}>
        <Icon marginRight={8} name="ph-quotes" size={16} verticalAlignment="middle" />
        <label class="mpLyricFooter" col={1} lineBreak="end" maxLines={1} text={footer ?? ''} verticalAlignment="middle" />
        <GlassButton class="mpHeaderButton" label="Share lyrics" col={2} isEnabled={lyrics.lines.length > 0} ontap={share}>
            <Icon horizontalAlignment="center" name="ph-export" size={20} verticalAlignment="middle" />
        </GlassButton>
        <GlassButton class="mpHeaderButton" label="Text size" col={3} ontap={cycleSize}>
            <Icon horizontalAlignment="center" name="ph-text-aa" size={20} verticalAlignment="middle" />
        </GlassButton>
    </gridlayout>
</gridlayout>
