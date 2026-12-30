import type { SqlPort } from '~/core/db/sqlPort';
import { LocalLibraryStore } from '~/sources/local/LocalLibraryStore';
import { getDatabase } from '../db/database';

/** The app database opens on first use; the store exists from the start so `LocalSource` can be built with the hub. */
const lazyPort: SqlPort = {
    run: async (sql, params) => (await getDatabase()).run(sql, params),
    all: async (sql, params) => (await getDatabase()).all(sql, params),
    get: async (sql, params) => (await getDatabase()).get(sql, params),
    transaction: async (work) => (await getDatabase()).transaction(work),
    close: async () => (await getDatabase()).close()
};

export const localStore = new LocalLibraryStore(lazyPort);
