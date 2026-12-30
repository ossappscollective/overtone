/** iOS has no per-app switch for a url scheme: the `tidal` scheme stays registered and `handleTidalLinks` only decides what the app does with a link it receives. */
export function setLinkHandlerEnabled(_enabled: boolean) {}
