import { ApplicationSettings } from '@nativescript/core';
import { SETTINGS_COLOR_THEME } from '@shared/constants';
import { DEFAULT_COLOR_THEME } from '~/helpers/constants';

// @shared reads the color theme as soon as its theme module loads: seed the default before that (first import of main.ts)
if (!ApplicationSettings.hasKey(SETTINGS_COLOR_THEME)) {
    ApplicationSettings.setString(SETTINGS_COLOR_THEME, DEFAULT_COLOR_THEME);
}
