export interface PlaylistDraft {
    title: string;
    description: string;
}

/** What the playlist sheet may save: a title is needed, and an edit needs a change. `result` is the draft as it is stored (trimmed). */
export function playlistForm(initial: PlaylistDraft | undefined, draft: PlaylistDraft): { canSave: boolean; result: PlaylistDraft } {
    const result = { title: draft.title.trim(), description: draft.description.trim() };
    const changed = !initial || result.title !== initial.title.trim() || result.description !== initial.description.trim();
    return { canSave: !!result.title && changed, result };
}
