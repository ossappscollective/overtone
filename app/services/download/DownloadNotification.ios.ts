import type { DownloadItem } from '~/core/download/DownloadManager';

// iOS: nothing to show while the app runs. A finished-in-background notice needs `UNUserNotificationCenter` and a background URLSession, which `@nativescript-community/https` does not offer yet (docs/ROADMAP.md).
export function showDownloadNotification(_items: readonly DownloadItem[]) {}
