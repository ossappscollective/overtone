import { ApplicationSettings } from '@nativescript/core';
import { type ViewedEntity, parseViewHistory, recordView } from '~/core/library/viewHistory';

const KEY_VIEW_HISTORY = 'viewHistory';

/** Remembers an artist, album or playlist page the user opened (the last 50, newest first). Never throws: a history that cannot be saved is not worth a failed navigation. */
export function recordViewed(entity: ViewedEntity): void {
    try {
        ApplicationSettings.setString(KEY_VIEW_HISTORY, JSON.stringify(recordView(viewedEntities(), entity)));
    } catch (error) {
        console.error('view history', error);
    }
}

export function viewedEntities(): ViewedEntity[] {
    return parseViewHistory(ApplicationSettings.getString(KEY_VIEW_HISTORY, ''));
}
