import { Font } from '@nativescript/core/ui/styling/font';

/**
 * The css names a font by its file (`Figtree-Bold`): the core asks UIKit for that family with the weight of the text, which is regular, and gets the regular face. Asking for the face by its name first gives the bold one.
 */
export function installFaceFonts() {
    const original = Font.prototype.getUIFont;
    Font.prototype.getUIFont = function (this: Font, defaultFont: UIFont) {
        const [family] = (this.fontFamily ?? '').split(',').map((name) => name.trim().replace(/['"]+/g, ''));
        const face = family ? UIFont.fontWithNameSize(family, this.fontSize ? this.fontSize * this.fontScale : defaultFont.pointSize) : null;
        return face ?? original.call(this, defaultFont);
    };
}
