import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

export interface AppPaths {
  rootDataDir: string;
  dbDir: string;
  logsDir: string;
  screenshotsDir: string;
  sqliteFilePath: string;
  jsonStorePath: string;
  logFilePath: string;
}

export function resolveAppPaths(userDataPath: string): AppPaths {
  const rootDataDir = join(userDataPath, 'app-data');
  const dbDir = join(rootDataDir, 'db');
  const logsDir = join(rootDataDir, 'logs');
  const screenshotsDir = join(rootDataDir, 'screenshots');

  mkdirSync(dbDir, { recursive: true });
  mkdirSync(logsDir, { recursive: true });
  mkdirSync(screenshotsDir, { recursive: true });

  return {
    rootDataDir,
    dbDir,
    logsDir,
    screenshotsDir,
    sqliteFilePath: join(dbDir, 'tracker.sqlite'),
    jsonStorePath: join(dbDir, 'tracker.json'),
    logFilePath: join(logsDir, 'app.log')
  };
}
