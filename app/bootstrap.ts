import { installAbortPolyfill } from '~/core/http/abortPolyfill';
import { installFaceFonts } from '~/helpers/faceFonts';

installAbortPolyfill();
installFaceFonts();
// the default color theme must be stored before the shared theme module reads it
import '~/helpers/defaultColorTheme';
import { install as installGestures } from '@nativescript-community/gesturehandler';
import { svelteNative, svelteNativeNoFrame } from '@nativescript-community/svelte-native';
import { FrameElement, PageElement, registerElement, registerNativeViewElement } from '@nativescript-community/svelte-native/dom';
import { installMixins as installUIMixins } from '@nativescript-community/systemui';
import { overrideSpanAndFormattedString } from '@nativescript-community/text';
import CollectionViewElement from '@nativescript-community/ui-collectionview/svelte5';
import { register as registerGestureRootView } from '@nativescript-community/gesturehandler/svelte5';
import { ActivityIndicator } from '@nativescript-community/ui-activityindicator';
import { register as registerAppBar } from '@nativescript-community/ui-appbar/svelte5';
import { BottomAccessory, BottomNavigation, BottomSearchContent } from '@nativescript-community/ui-bottom-navigation';
import { install as installBottomSheets } from '@nativescript-community/ui-bottomsheet';
import { Button } from '@nativescript-community/ui-button';
import { TabContentItem, TabStrip, TabStripItem } from '@nativescript-community/ui-core-tabs';
import { Tabs } from '@nativescript-community/ui-tabs';
import { installMixins } from '@nativescript-community/ui-core';
import { register as registerCanvas } from '@nativescript-community/ui-canvas/svelte5';
import { initialize } from '@nativescript-community/ui-image';
import { register as registerImage } from '@nativescript-community/ui-image/svelte5';
import { register as registerLabel } from '@nativescript-community/ui-label/svelte5';
import { SearchBar } from '@nativescript-community/ui-searchbar';
import { SegmentedBar, SegmentedBarItem } from '@nativescript-community/ui-segmentedbar';
import { Slider } from '@nativescript-community/ui-slider';
import { Surface } from '@nativescript-community/ui-surface';
import { Switch } from '@nativescript-community/ui-switch';
import { RefreshLayout } from '@nativescript-community/ui-refreshlayout';
import { TextField } from '@nativescript-community/ui-textfield';
import { Toolbar } from '@nativescript-community/ui-toolbar';
import { Application } from '@nativescript/core';
import { setupHttpCache, sharedOkHttpClient } from '~/services/http';
import { restoreTidalSession } from '~/services/tidal/TidalLoginService';
import { startTidalSync } from '~/services/library/tidalSync';
import { startOfflinePlaylists } from '~/services/download/offlinePlaylists';
import { startFavouritesOffline } from '~/services/tidal/favouritesOffline';
import { startQueuePersistence } from '~/services/player/queuePersistence';
import { startTidalLinks } from '~/services/tidal/tidalLinks';
import { init as sharedInit } from '@shared/index';
import { start as startThemeHelper } from '~/helpers/theme';
import IosRoot from '~/components/IosRoot.svelte';
import MainPage from '~/components/MainPage.svelte';

try {
    installGestures(true);
    overrideSpanAndFormattedString();
    installMixins();
    installUIMixins();
    installBottomSheets();
    setupHttpCache();
    // Glide (Android) and SDWebImage (iOS) keep their own disk cache; on Android Glide downloads through the https plugin's client
    initialize({ useOkhttp: sharedOkHttpClient() ?? true, memoryCacheScreens: 3 });

    registerElement('Frame', () => new FrameElement());
    registerElement('Page', () => new PageElement());
    registerNativeViewElement('AbsoluteLayout', () => require('@nativescript/core').AbsoluteLayout);
    registerNativeViewElement('webview', () => require('@nativescript/core').WebView);
    registerNativeViewElement('scrollview', () => require('@nativescript/core').ScrollView);
    registerNativeViewElement('GridLayout', () => require('@nativescript/core').GridLayout);
    registerNativeViewElement('StackLayout', () => require('@nativescript/core').StackLayout);
    registerNativeViewElement('WrapLayout', () => require('@nativescript/core').WrapLayout);
    registerGestureRootView();
    registerCanvas();
    registerImage();
    registerLabel();
    // every pushed screen is an <appPage> with an <appBar> (components/common/AppScreen.svelte); the tab page of MainPage stays a core <page>
    registerAppBar();
    CollectionViewElement.register();

    // `ui-native-components`: native on both platforms, Material 3 on Android and UIKit with Liquid Glass on iOS
    registerNativeViewElement('uiactivityindicator', () => ActivityIndicator);
    registerNativeViewElement('uibottomnavigation', () => BottomNavigation);
    registerNativeViewElement('uibottomaccessory', () => BottomAccessory);
    registerNativeViewElement('uibottomsearchcontent', () => BottomSearchContent);
    registerNativeViewElement('uibutton', () => Button);
    registerNativeViewElement('uirefreshlayout', () => RefreshLayout);
    registerNativeViewElement('uisearchbar', () => SearchBar);
    registerNativeViewElement('uitextfield', () => TextField);
    registerNativeViewElement('uisegmentedbar', () => SegmentedBar);
    registerNativeViewElement('uisegmentedbaritem', () => SegmentedBarItem as never);
    registerNativeViewElement('uislider', () => Slider);
    registerNativeViewElement('uisurface', () => Surface);
    registerNativeViewElement('uiswitch', () => Switch);
    registerNativeViewElement('uitabs', () => Tabs);
    registerNativeViewElement('uitabstrip', () => TabStrip);
    registerNativeViewElement('uitabstripitem', () => TabStripItem);
    registerNativeViewElement('uitabcontentitem', () => TabContentItem);
    registerNativeViewElement('uitoolbar', () => Toolbar);

    Application.on(Application.launchEvent, () => {
        startThemeHelper();
    });

    sharedInit();
    restoreTidalSession().catch((error) => console.error('tidal session restore failed', error));
    startTidalSync();
    startFavouritesOffline();
    startOfflinePlaylists();
    startTidalLinks();
    startQueuePersistence().catch((error) => console.error('queue persistence failed', error));
    if (__IOS__) {
        svelteNativeNoFrame(IosRoot, {});
    } else {
        svelteNative(MainPage, {});
    }
} catch (error) {
    console.error(error, error.stack);
}
