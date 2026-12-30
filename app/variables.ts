import { initVariables } from '@shared/variables';

export * from '@shared/variables';

initVariables({
    getTheme: (colorTheme) => require(`~/themes/${colorTheme}.json`)
});
