import { registerNativeViewElement } from '@nativescript-community/svelte-native/dom';
import { VideoView } from './VideoView';

registerNativeViewElement('uivideo', () => VideoView);
