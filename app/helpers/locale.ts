import { l, lc, loadLocaleJSON, lt, lu } from '@nativescript-community/l';
import { SETTINGS_LANGUAGE } from '@shared/constants';
import { getActualLanguage } from '@shared/helpers/lang';
import { createGlobalEventListener } from '@shared/utils/svelte/ui';

export { l, lc, lt, lu };

export const onLanguageChanged = createGlobalEventListener(SETTINGS_LANGUAGE);

const lang = getActualLanguage();
loadLocaleJSON(lang, `~/i18n/${lang}.json`, `~/i18n/${FALLBACK_LOCALE}.json`);
