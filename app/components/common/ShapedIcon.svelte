<script lang="ts">
    import Icon from './Icon.svelte';

    interface Props {
        /** The `ph-name` glyph written as a literal at the call site. */
        icon: string;
        /** Side of the shape: 36 in settings, 48 for the Library shortcuts. The glyph is about half of it. */
        size?: number;
        /** `strong`: the primary fill with the on-primary glyph. `soft`: the tint fill. */
        tone?: 'strong' | 'soft';
        fill?: boolean;
        [key: string]: any;
    }
    const { fill = false, icon, size = 36, tone = 'soft', ...rest }: Props = $props();
</script>

<!-- Android: a 9 lobe cookie (a clip-path polygon, see .mpShaped in _android.scss). iOS: a circle. The account avatar and Liked songs use tone strong. -->
<gridlayout class={tone === 'strong' ? 'mpShaped mpShapedStrong' : 'mpShaped'} accessibilityHidden={true} height={size} width={size} {...rest}>
    <Icon class="mpShapedGlyph" {fill} horizontalAlignment="center" name={icon} size={Math.round(size * 0.52)} verticalAlignment="middle" />
</gridlayout>
