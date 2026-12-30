// The port of musicplayer's SQL layer: what the stores need from a SQLite database, and nothing of how it is reached. The phone implements it over `@nativescript-community/sqlite-core` (`database.ts`), the tests over
// `node:sqlite` (`nodeSqlitePort.ts`), so the stores and the migrations run in node exactly as they run on the phone. Values are the four SQLite storage classes (integers beyond 2^53 are not used by musicplayer).

export type SqlValue = null | number | string | Uint8Array;
export type SqlParams = readonly SqlValue[];
export type SqlRow = Record<string, SqlValue>;

export interface SqlRunResult {
    /** Rows changed by the last INSERT, UPDATE or DELETE of the statement (an upsert whose WHERE kept the row as it was changes none). */
    changes: number;
}

export interface SqlRunner {
    run(sql: string, params?: SqlParams): Promise<SqlRunResult>;
    all(sql: string, params?: SqlParams): Promise<SqlRow[]>;
    get(sql: string, params?: SqlParams): Promise<SqlRow | null>;
}

export interface SqlPort extends SqlRunner {
    /**
     * Runs `work` in one transaction: COMMIT when it resolves, ROLLBACK when it throws (the error goes on). Inside, use `tx` only. Every other call of the port waits for the end, so nothing ever joins
     * a transaction by accident. Not re-entrant: a `transaction` or a port call made from inside `work` would wait for itself.
     */
    transaction<T>(work: (tx: SqlRunner) => Promise<T>): Promise<T>;
    close(): Promise<void>;
}

/** Runs the tasks one after the other, in the order they were given, whatever happens to the earlier ones. */
export function createQueue(): <T>(task: () => Promise<T>) => Promise<T> {
    let tail: Promise<unknown> = Promise.resolve();
    return (task) => {
        const run = tail.then(task, task);
        tail = run.catch(() => undefined);
        return run;
    };
}

/** The `PRAGMA user_version` of the database: the version of its schema, written by the migrations. */
export async function readSchemaVersion(runner: SqlRunner): Promise<number> {
    const row = await runner.get('PRAGMA user_version');
    const value = row ? Object.values(row)[0] : 0;
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}
