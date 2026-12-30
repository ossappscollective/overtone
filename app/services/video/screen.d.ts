/** The window around the video screen: system bars, orientation, picture in picture. Android only does anything; iOS follows the device rotation and keeps its bars (unverified). */
export declare function hideSystemBars(hidden: boolean): void;
/** Forces the two landscape orientations, or gives the rotation back to the sensor. */
export declare function lockLandscape(locked: boolean): void;
export declare function isInPictureInPicture(): boolean;
/** Shrinks the app into the PiP window. False when the platform cannot or refuses. */
export declare function enterPictureInPicture(): boolean;
/** While `armed` the system enters PiP by itself when the user leaves the app (Android 12+). */
export declare function armAutoPictureInPicture(armed: boolean): void;
