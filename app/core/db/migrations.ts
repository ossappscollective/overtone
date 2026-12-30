import { type SqlPort, readSchemaVersion } from './sqlPort';

// Versioned schema of the app database. `PRAGMA user_version` holds the number of the last migration applied. Rules (the tests pin them):
//  - a migration is a list of statements run in ONE transaction together with the version bump: it is applied whole or not at all, and a failure stops the runner at the version before it;
//  - versions are 1, 2, 3... with no gap and never edited once released: a change is a new migration;
//  - nothing drops or deletes data silently: a statement with DROP or DELETE is refused unless its migration says why in `destructive`;
//  - a database newer than this build (the app was downgraded) is left alone and reported, never opened for writing by older code.

export interface Migration {
    version: number;
    name: string;
    statements: readonly string[];
    /** Why this migration may drop or delete data. Absent for every migration that only adds. */
    destructive?: string;
}

export class MigrationError extends Error {
    constructor(
        readonly kind: 'tooNew' | 'invalid' | 'failed',
        readonly version: number,
        options?: { cause?: unknown }
    ) {
        super(`database migration ${kind} at version ${version}`, options);
        this.name = 'MigrationError';
    }
}

const INITIAL: Migration = {
    version: 1,
    name: 'library, links, playlists, downloads, history',
    statements: [
        `CREATE TABLE local_track (
            id TEXT NOT NULL PRIMARY KEY,
            path TEXT NOT NULL UNIQUE,
            title TEXT NOT NULL,
            artist TEXT NOT NULL,
            album_artist TEXT,
            album TEXT,
            track_number INTEGER,
            disc_number INTEGER,
            year INTEGER,
            genre TEXT,
            duration_ms INTEGER NOT NULL,
            isrc TEXT,
            mbid TEXT,
            codec TEXT,
            bitrate_kbps INTEGER,
            sample_rate_hz INTEGER,
            bit_depth INTEGER,
            size_bytes INTEGER NOT NULL,
            mtime_ms INTEGER NOT NULL,
            artwork_path TEXT,
            origin_source TEXT CHECK (origin_source IS NULL OR origin_source IN ('tidal', 'youtube')),
            origin_id TEXT,
            added_at INTEGER NOT NULL
        )`,
        'CREATE INDEX local_track_by_artist ON local_track (artist, album, disc_number, track_number)',
        'CREATE INDEX local_track_by_album ON local_track (album, album_artist)',
        'CREATE INDEX local_track_by_origin ON local_track (origin_source, origin_id)',
        `CREATE TABLE item_cache (
            source TEXT NOT NULL CHECK (source IN ('tidal', 'youtube', 'local')),
            kind TEXT NOT NULL CHECK (kind IN ('track', 'album', 'artist', 'playlist')),
            source_id TEXT NOT NULL,
            json TEXT NOT NULL,
            fetched_at INTEGER NOT NULL,
            PRIMARY KEY (source, kind, source_id)
        )`,
        `CREATE TABLE entity_link (
            a_source TEXT NOT NULL,
            a_id TEXT NOT NULL,
            b_source TEXT NOT NULL,
            b_id TEXT,
            confidence REAL NOT NULL,
            manual INTEGER NOT NULL DEFAULT 0,
            checked_at INTEGER NOT NULL,
            PRIMARY KEY (a_source, a_id, b_source)
        )`,
        'CREATE INDEX entity_link_by_target ON entity_link (b_source, b_id)',
        `CREATE TABLE library_item (
            kind TEXT NOT NULL CHECK (kind IN ('track', 'album', 'artist', 'playlist')),
            source TEXT NOT NULL,
            source_id TEXT NOT NULL,
            unified_key TEXT,
            added_at INTEGER NOT NULL,
            PRIMARY KEY (kind, source, source_id)
        )`,
        'CREATE INDEX library_item_by_key ON library_item (unified_key)',
        `CREATE TABLE playlist (
            id TEXT NOT NULL PRIMARY KEY,
            title TEXT NOT NULL,
            description TEXT,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        )`,
        `CREATE TABLE playlist_item (
            playlist_id TEXT NOT NULL REFERENCES playlist (id) ON DELETE CASCADE,
            position INTEGER NOT NULL,
            track_json TEXT NOT NULL,
            added_at INTEGER NOT NULL,
            PRIMARY KEY (playlist_id, position)
        )`,
        `CREATE TABLE download (
            source TEXT NOT NULL CHECK (source IN ('tidal', 'youtube')),
            source_id TEXT NOT NULL,
            path TEXT NOT NULL,
            codec TEXT,
            tier TEXT,
            bytes INTEGER NOT NULL DEFAULT 0,
            status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'done', 'failed')),
            error TEXT,
            tags_written INTEGER NOT NULL DEFAULT 0,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL,
            PRIMARY KEY (source, source_id)
        )`,
        'CREATE INDEX download_by_status ON download (status)',
        `CREATE TABLE play_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            played_at INTEGER NOT NULL,
            source TEXT NOT NULL,
            source_id TEXT NOT NULL,
            unified_key TEXT,
            title TEXT NOT NULL,
            artist TEXT NOT NULL,
            listened_ms INTEGER NOT NULL,
            scrobbled INTEGER NOT NULL DEFAULT 0
        )`,
        'CREATE INDEX play_history_by_time ON play_history (played_at)',
        `CREATE TABLE queue_state (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            json TEXT NOT NULL,
            position_ms INTEGER NOT NULL DEFAULT 0,
            updated_at INTEGER NOT NULL
        )`
    ]
};

const DOWNLOAD_STATE: Migration = {
    version: 2,
    name: 'download: track snapshot, temp file, resume state',
    statements: [
        'ALTER TABLE download ADD COLUMN track_json TEXT',
        'ALTER TABLE download ADD COLUMN temp_path TEXT',
        'ALTER TABLE download ADD COLUMN resume_json TEXT',
        'ALTER TABLE download ADD COLUMN bytes_total INTEGER NOT NULL DEFAULT 0',
        'ALTER TABLE download ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0',
        'ALTER TABLE download ADD COLUMN local_track_id TEXT'
    ]
};

const LIBRARY_DATA: Migration = {
    version: 3,
    name: 'library data: playlist owner, favourite identity, play history snapshot, recent searches, lyrics cache',
    statements: [
        'ALTER TABLE playlist ADD COLUMN owner TEXT',
        // a favourite keeps the entity JSON and the identity columns `core/library/identity.ts` matches on: one row per source ref, rows of one like share `unified_key`
        'ALTER TABLE library_item ADD COLUMN entity_json TEXT',
        'ALTER TABLE library_item ADD COLUMN code TEXT',
        'ALTER TABLE library_item ADD COLUMN mbid TEXT',
        'ALTER TABLE library_item ADD COLUMN fp TEXT',
        'ALTER TABLE library_item ADD COLUMN measure INTEGER NOT NULL DEFAULT 0',
        'ALTER TABLE play_history ADD COLUMN track_json TEXT',
        'ALTER TABLE play_history ADD COLUMN fp TEXT',
        'ALTER TABLE play_history ADD COLUMN album_key TEXT',
        'ALTER TABLE play_history ADD COLUMN artist_key TEXT',
        'CREATE INDEX play_history_by_fp ON play_history (fp)',
        'CREATE INDEX play_history_by_album ON play_history (album_key)',
        'CREATE INDEX play_history_by_artist ON play_history (artist_key)',
        `CREATE TABLE recent_search (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            dedupe_key TEXT NOT NULL UNIQUE,
            kind TEXT NOT NULL CHECK (kind IN ('query', 'track', 'album', 'artist', 'playlist')),
            query TEXT NOT NULL,
            entity_json TEXT,
            searched_at INTEGER NOT NULL
        )`,
        'CREATE INDEX recent_search_by_time ON recent_search (searched_at)',
        `CREATE TABLE lyrics_cache (
            track_key TEXT NOT NULL PRIMARY KEY,
            state TEXT NOT NULL CHECK (state IN ('synced', 'plain')),
            provider TEXT,
            lines_json TEXT NOT NULL,
            fetched_at INTEGER NOT NULL
        )`
    ]
};

const LIKE_OUTBOX: Migration = {
    version: 4,
    name: 'like outbox: favourites changes waiting to be mirrored to the account of their source',
    statements: [
        // one pending intent per entity: a repeated or reversed like replaces the row (see `LikeOutbox.enqueue`)
        `CREATE TABLE like_outbox (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            source TEXT NOT NULL,
            kind TEXT NOT NULL CHECK (kind IN ('track', 'album', 'artist')),
            source_id TEXT NOT NULL,
            liked INTEGER NOT NULL,
            entity_json TEXT NOT NULL,
            created_at INTEGER NOT NULL,
            attempts INTEGER NOT NULL DEFAULT 0,
            retry_at INTEGER NOT NULL DEFAULT 0,
            last_error TEXT,
            UNIQUE (source, kind, source_id)
        )`
    ]
};

const PLAYLIST_LINK: Migration = {
    version: 6,
    name: 'playlist link: which source playlist mirrors a local one',
    statements: [
        // a local playlist is the truth; this row says where its mirror lives (`etag`: the revision last seen there, when the source tells)
        `CREATE TABLE playlist_link (
            playlist_id TEXT NOT NULL,
            source TEXT NOT NULL,
            remote_id TEXT NOT NULL,
            last_synced_at INTEGER,
            etag TEXT,
            PRIMARY KEY (playlist_id, source)
        )`
    ]
};

export const SCROBBLE_OUTBOX: Migration = {
    version: 7,
    name: 'scrobble outbox: listens waiting to be submitted to ListenBrainz',
    statements: [
        // `listen_key` de-dups: the same track started in the same second is one listen
        `CREATE TABLE scrobble_outbox (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            listen_key TEXT NOT NULL UNIQUE,
            listened_at INTEGER NOT NULL,
            listen_json TEXT NOT NULL,
            created_at INTEGER NOT NULL,
            attempts INTEGER NOT NULL DEFAULT 0,
            retry_at INTEGER NOT NULL DEFAULT 0,
            last_error TEXT
        )`
    ]
};

const REMOTE_FAVOURITES: Migration = {
    version: 5,
    name: 'remote favourites: what each account listed at the last complete pull, and the mirrors a source was refused',
    statements: [
        // the set a unlike is detected against: an id that was here and is gone from the next complete fetch was removed at the source
        `CREATE TABLE remote_favourites (
            source TEXT NOT NULL,
            kind TEXT NOT NULL CHECK (kind IN ('track', 'album', 'artist')),
            id TEXT NOT NULL,
            seen_at INTEGER NOT NULL,
            PRIMARY KEY (source, kind, id)
        )`,
        // the user removed the item at `source` while it stays liked through another ref: that ref must not push it back there
        `CREATE TABLE like_declined (
            source TEXT NOT NULL,
            kind TEXT NOT NULL CHECK (kind IN ('track', 'album', 'artist')),
            ref_source TEXT NOT NULL,
            ref_id TEXT NOT NULL,
            declined_at INTEGER NOT NULL,
            PRIMARY KEY (source, kind, ref_source, ref_id)
        )`
    ]
};

export const COLLECTION_FOLLOW: Migration = {
    version: 8,
    name: 'collection follow: the source playlists and mixes the user follows, with whether the account has them',
    statements: [
        // `followed` is what the user wants, `synced` whether the account says the same; a row that is both unfollowed and synced is deleted
        `CREATE TABLE collection_follow (
            source TEXT NOT NULL,
            kind TEXT NOT NULL CHECK (kind IN ('playlist', 'mix')),
            source_id TEXT NOT NULL,
            followed INTEGER NOT NULL,
            synced INTEGER NOT NULL,
            entity_json TEXT NOT NULL,
            added_at INTEGER NOT NULL,
            attempts INTEGER NOT NULL DEFAULT 0,
            retry_at INTEGER NOT NULL DEFAULT 0,
            last_error TEXT,
            PRIMARY KEY (source, kind, source_id)
        )`
    ]
};

export const DOWNLOAD_REASONS: Migration = {
    version: 9,
    name: 'download: why a file is kept, the ceiling it was made under; playlists kept offline',
    statements: [
        // JSON array of reasons (`core/download/reasons.ts`); NULL is a row from before, read as asked for by the user
        'ALTER TABLE download ADD COLUMN reasons TEXT',
        'ALTER TABLE download ADD COLUMN ceiling TEXT',
        `CREATE TABLE offline_playlist (
            key TEXT PRIMARY KEY,
            source TEXT NOT NULL,
            remote_id TEXT NOT NULL,
            title TEXT NOT NULL,
            revision TEXT,
            synced_at INTEGER NOT NULL,
            created_at INTEGER NOT NULL
        )`
    ]
};

export const MIGRATIONS: readonly Migration[] = [INITIAL, DOWNLOAD_STATE, LIBRARY_DATA, LIKE_OUTBOX, REMOTE_FAVOURITES, PLAYLIST_LINK, SCROBBLE_OUTBOX, COLLECTION_FOLLOW, DOWNLOAD_REASONS];

const DESTRUCTIVE = /\bDROP\b|\bDELETE\s+FROM\b/i;

/** Throws a `MigrationError('invalid')` for a list that is not 1..n, or for a silent drop or delete. Nothing runs before the whole list is checked. */
export function validateMigrations(migrations: readonly Migration[]): void {
    migrations.forEach((migration, index) => {
        if (migration.version !== index + 1 || migration.statements.length === 0) {
            throw new MigrationError('invalid', migration.version);
        }
        if (!migration.destructive && migration.statements.some((statement) => DESTRUCTIVE.test(statement))) {
            throw new MigrationError('invalid', migration.version);
        }
    });
}

/** Applies the migrations the database has not seen, one transaction each. Resolves with the version before and after. */
export async function migrate(port: SqlPort, migrations: readonly Migration[] = MIGRATIONS): Promise<{ from: number; to: number }> {
    validateMigrations(migrations);
    const from = await readSchemaVersion(port);
    const latest = migrations.length;
    if (from > latest) {
        throw new MigrationError('tooNew', from);
    }
    let version = from;
    for (const migration of migrations.slice(from)) {
        try {
            await port.transaction(async (tx) => {
                for (const statement of migration.statements) {
                    await tx.run(statement);
                }
                // an integer literal: PRAGMA takes no parameters, and `version` is a checked integer
                await tx.run(`PRAGMA user_version = ${migration.version}`);
            });
        } catch (error) {
            throw new MigrationError('failed', migration.version, { cause: error });
        }
        version = migration.version;
    }
    return { from, to: version };
}
