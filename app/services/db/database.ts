// The phone side of the SQL port: the app's one database file, opened with `@nativescript-community/sqlite-core` (the Node-API binding of the runtime, the SQLite shared with other plugins on Android, the process SQLite on iOS),
// the same setup as alpimaps. The pure parts are `core/db/sqlPort.ts` and `core/db/migrations.ts`; the stores take a `() => Promise<SqlPort>` so the tests give them a node:sqlite port instead of this file.
import '@nativescript-community/sqlite-shared-engine';
import { type SQLiteDatabase, type SQLiteQueryApi, openOrCreateAsync } from '@nativescript-community/sqlite-core';
import { Utils, knownFolders, path } from '@nativescript/core';
import { migrate } from '~/core/db/migrations';
import { type SqlParams, type SqlPort, type SqlRow, type SqlRunner, createQueue } from '~/core/db/sqlPort';

const DATABASE_NAME = 'musicplayer.db';

/** The file lives in the app's private storage: the databases folder on Android, the documents folder of the sandbox on iOS. Never on shared storage. */
function databasePath(): string {
    if (__ANDROID__) {
        const file = Utils.android.getApplicationContext().getDatabasePath(DATABASE_NAME);
        file.getParentFile().mkdirs();
        return file.getAbsolutePath();
    }
    return path.join(knownFolders.documents().path, DATABASE_NAME);
}

function runnerOf(api: SQLiteQueryApi): SqlRunner {
    return {
        run: async (sql: string, params?: SqlParams) => ({ changes: (await api.execute(sql, params as never)).changes }),
        all: async (sql: string, params?: SqlParams) => (await api.select(sql, params as never)) as SqlRow[],
        get: async (sql: string, params?: SqlParams) => ((await api.get(sql, params as never)) as SqlRow | null) ?? null
    };
}

/** Wraps an open sqlite-core database. A call made while a transaction runs waits for it (sqlite-core would let it join the transaction). */
export function createSqliteCorePort(database: SQLiteDatabase): SqlPort {
    const enqueue = createQueue();
    const direct = runnerOf(database);
    return {
        run: (sql, params) => enqueue(() => direct.run(sql, params)),
        all: (sql, params) => enqueue(() => direct.all(sql, params)),
        get: (sql, params) => enqueue(() => direct.get(sql, params)),
        transaction: (work) => enqueue(() => database.transaction((_cancel, tx) => work(runnerOf(tx)))),
        close: () => database.close()
    };
}

let opened: Promise<SqlPort> | null = null;

/** The one database of the app, opened and migrated on first use. A failure is not kept: the next call tries again. */
export function getDatabase(): Promise<SqlPort> {
    opened ??= (async () => {
        const database = await openOrCreateAsync(databasePath(), { wal: true });
        // the scan worker holds a second connection: a writer waits for the other instead of failing
        await database.execute('PRAGMA busy_timeout = 5000');
        const port = createSqliteCorePort(database);
        try {
            await migrate(port);
        } catch (error) {
            await database.close().catch(() => undefined);
            throw error;
        }
        return port;
    })().catch((error: unknown) => {
        opened = null;
        throw error;
    });
    return opened;
}
