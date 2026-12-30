import { type SnackBarOptions, showSnack as showNativeSnack } from '@nativescript-community/ui-snackbar';

export * from '@shared/utils/ui';

export function showSnack(options: SnackBarOptions) {
    return showNativeSnack(options);
}
