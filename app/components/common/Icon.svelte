<script lang="ts">
    interface Props {
        /** The `ph-name` glyph written as a literal at the call site: replaced at build time by the character of the Phosphor font. */
        name: string;
        fill?: boolean;
        size?: number;
        /** A glyph is decoration: a screen reader skips it. Pass `false` for an icon that is the only content of an element without a label of its own. */
        decorative?: boolean;
        class?: string;
        [key: string]: any;
    }
    const { class: className = '', decorative = true, fill = false, name, size = 24, ...rest }: Props = $props();
</script>

<label class={`mpIcon ${fill ? 'mpIconFill' : ''} ${className}`} accessibilityHidden={decorative} fontSize={size} text={name} {...rest} />
