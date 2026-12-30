/** Android: enables or disables the activity alias that carries the Tidal link filters, so the system stops (or starts) offering the app for tidal.com and tidal:// links. */
export function setLinkHandlerEnabled(enabled: boolean): void;

/** iOS: calls `onUrl` for the link a cold start came from and for every one opened later. Android: does nothing, the activity intents are handled in `tidalLinks.ts`. */
export function listenForLinks(onUrl: (url: string) => void): void;
