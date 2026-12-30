import type { SqlPort } from '~/core/db/sqlPort';
import { getDatabase } from '../db/database';

/** The app database opens on first use; the stores exist from the start so a screen can import them without waiting. */
export const libraryPort: SqlPort = {
    run: async (sql, params) => (await getDatabase()).run(sql, params),
    all: async (sql, params) => (await getDatabase()).all(sql, params),
    get: async (sql, params) => (await getDatabase()).get(sql, params),
    transaction: async (work) => (await getDatabase()).transaction(work),
    close: async () => (await getDatabase()).close()
};
