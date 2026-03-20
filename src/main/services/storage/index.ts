import type { Logger } from '../logger';
import type { AppPaths } from '../paths';
import { JsonStore } from './json-store';
import { SQLiteStore } from './sqlite-store';
import type { DataStore } from './types';

export async function createStore(paths: AppPaths, logger: Logger): Promise<DataStore> {
  try {
    const sqliteModule = await import('better-sqlite3');
    const sqliteCtor = (sqliteModule.default ?? sqliteModule) as unknown as new (path: string) => unknown;
    const sqliteStore = new SQLiteStore(paths.sqliteFilePath, sqliteCtor as never, logger);
    await sqliteStore.initialize();
    logger.info('Storage backend selected: sqlite');
    return sqliteStore;
  } catch (error) {
    const errorText = error instanceof Error ? error.message : String(error);
    logger.warn('SQLite backend unavailable, falling back to JSON store.');
    if (errorText.includes('Cannot find module') || errorText.includes('Cannot find package')) {
      logger.warn('better-sqlite3 is not installed in this environment.');
    } else {
      logger.error('SQLite initialization error', error);
    }

    const jsonStore = new JsonStore(paths.jsonStorePath, logger);
    await jsonStore.initialize();
    logger.info('Storage backend selected: json');
    return jsonStore;
  }
}

export type { DataStore, InsertActivitySampleInput } from './types';
