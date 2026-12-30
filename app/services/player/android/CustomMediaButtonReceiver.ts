import { getRemoteHandler, runAction } from './MediaSessionService';

const KEYCODE_MEDIA_PLAY_PAUSE = 85;
const KEYCODE_HEADSETHOOK = 79;
const KEYCODE_MEDIA_NEXT = 87;
const KEYCODE_MEDIA_PREVIOUS = 88;
const KEYCODE_MEDIA_STOP = 86;
const KEYCODE_MEDIA_PLAY = 126;
const KEYCODE_MEDIA_PAUSE = 127;
const KEYCODE_MEDIA_REWIND = 89;
const KEYCODE_MEDIA_FAST_FORWARD = 90;
const SEEK_STEP_MS = 30_000;
const ACTION_UP = 1;

/** Headset, Bluetooth and notification buttons. Notification buttons arrive as `MEDIA_CUSTOM_BUTTON` broadcasts carrying the action in the intent type. */
@NativeClass
@JavaProxy('__PACKAGE__.CustomMediaButtonReceiver')
export class CustomMediaButtonReceiver extends androidx.media.session.MediaButtonReceiver {
    onReceive(context: android.content.Context, intent: android.content.Intent) {
        try {
            switch (intent.getAction()) {
                case 'android.intent.action.MEDIA_CUSTOM_BUTTON':
                    runAction(intent.getType());
                    break;
                case 'android.intent.action.MEDIA_BUTTON':
                    this.handleKey(intent);
                    break;
            }
        } catch (error) {
            console.error('CustomMediaButtonReceiver', error, error.stack);
        }
    }

    private handleKey(intent: android.content.Intent) {
        const event = intent.getParcelableExtra(android.content.Intent.EXTRA_KEY_EVENT) as android.view.KeyEvent;
        if (!event || event.getAction() !== ACTION_UP) {
            return;
        }
        const handler = getRemoteHandler();
        switch (event.getKeyCode()) {
            case KEYCODE_MEDIA_PLAY_PAUSE:
            case KEYCODE_HEADSETHOOK:
                handler?.toggle();
                break;
            case KEYCODE_MEDIA_PLAY:
                handler?.play();
                break;
            case KEYCODE_MEDIA_PAUSE:
                handler?.pause();
                break;
            case KEYCODE_MEDIA_NEXT:
                handler?.next();
                break;
            case KEYCODE_MEDIA_PREVIOUS:
                handler?.previous();
                break;
            case KEYCODE_MEDIA_FAST_FORWARD:
                handler?.seekBy(SEEK_STEP_MS);
                break;
            case KEYCODE_MEDIA_REWIND:
                handler?.seekBy(-SEEK_STEP_MS);
                break;
            case KEYCODE_MEDIA_STOP:
                handler?.stop();
                break;
        }
    }
}
