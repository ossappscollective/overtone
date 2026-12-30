import { VIDEO_QUALITIES, type VideoQuality } from '~/core/video/quality';
import { pickOption } from '../settings/pickOption';

/** The picker of the stream quality of a video; resolves to the chosen quality, or undefined when the sheet is dismissed. */
export const pickVideoQuality = (current: VideoQuality) => pickOption('Video quality', VIDEO_QUALITIES, current);
