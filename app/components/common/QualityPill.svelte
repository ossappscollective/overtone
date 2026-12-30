<script lang="ts">
    interface Props {
        /** `FLAC 24/96`, `AAC 256`, `Opus 160`, `Atmos`. */
        text: string;
        [key: string]: any;
    }
    const { text, ...rest }: Props = $props();
</script>

<stacklayout class="mpQuality" verticalAlignment="middle" {...rest}>
    <label class="mpQualityText" {text} />
</stacklayout>
