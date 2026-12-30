<script lang="ts">
    import Button from './Button.svelte';
    import Icon from './Icon.svelte';

    interface Props {
        /** The `ph-name` glyph written as a literal at the call site. */
        icon: string;
        title: string;
        text?: string;
        action?: string;
        onAction?: () => void;
        [key: string]: any;
    }
    const { action = undefined, icon, onAction = undefined, text = undefined, title, ...rest }: Props = $props();
</script>

<stacklayout horizontalAlignment="center" padding="32" verticalAlignment="middle" {...rest}>
    <Icon class="mpEmptyIcon" horizontalAlignment="center" name={icon} size={56} />
    <label class="mpHead" horizontalAlignment="center" marginTop={12} text={title} textAlignment="center" textWrap={true} />
    {#if text}
        <label class="mpBody mpMuted" horizontalAlignment="center" marginTop={4} {text} textAlignment="center" textWrap={true} />
    {/if}
    {#if action}
        <Button horizontalAlignment="center" marginTop={16} onTap={onAction} text={action} variant="tonal" />
    {/if}
</stacklayout>
