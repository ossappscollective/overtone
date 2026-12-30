// Tests only: the SQL port over node:sqlite (Node 22.5+), so the stores and the migrations run in vitest against a real SQLite. Nothing of the app imports this file.
import { DatabaseSync } from 'node:sqlite';
import { type SqlParams, type SqlPort, type SqlRow, type SqlRunner, createQueue } from './sqlPort';

export interface NodeSqlitePort extends SqlPort {
    /** Makes the statements the predicate accepts throw, like a full disk would; null stops it. For the tests of a save that fails. */
    failWhen: ((sql: string) => boolean) | null;
}

export function createNodeSqlitePort(file = ':memory:'): NodeSqlitePort {
    const database = new DatabaseSync(file);
    const enqueue = createQueue();
    const port: NodeSqlitePort = {
        failWhen: null,
        close: async () => database.close(),
        run: (sql, params) => enqueue(async () => runner.run(sql, params)),
        all: (sql, params) => enqueue(async () => runner.all(sql, params)),
        get: (sql, params) => enqueue(async () => runner.get(sql, params)),
        transaction: (work) =>
            enqueue(async () => {
                database.exec('BEGIN IMMEDIATE');
                try {
                    const result = await work(runner);
                    database.exec('COMMIT');
                    return result;
                } catch (error) {
                    database.exec('ROLLBACK');
                    throw error;
                }
            })
    };
    const bind = (sql: string, params: SqlParams | undefined): SqlParams => {
        if (port.failWhen?.(sql)) {
            throw new Error('disk full');
        }
        return params ?? [];
    };
    const runner: SqlRunner = {
        run: async (sql, params) => ({ changes: Number(database.prepare(sql).run(...bind(sql, params)).changes) }),
        all: async (sql, params) => database.prepare(sql).all(...bind(sql, params)) as SqlRow[],
        get: async (sql, params) => (database.prepare(sql).get(...bind(sql, params)) as SqlRow | undefined) ?? null
    };
    return port;
}
