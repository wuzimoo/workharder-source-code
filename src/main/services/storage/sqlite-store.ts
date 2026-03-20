import type { ActivitySample, PomodoroSessionRecord, StorageBackend, WorkSession } from '../../../shared/types';
import type { Logger } from '../logger';
import type { CreatePomodoroRecordInput, DataStore, InsertActivitySampleInput } from './types';

type BetterSqlite3Database = {
  pragma: (value: string) => void;
  exec: (sql: string) => void;
  prepare: (sql: string) => {
    run: (...params: unknown[]) => { lastInsertRowid: number | bigint };
    get: (...params: unknown[]) => Record<string, unknown> | undefined;
    all: (...params: unknown[]) => Array<Record<string, unknown>>;
  };
  close: () => void;
};

type BetterSqlite3Ctor = new (filePath: string) => BetterSqlite3Database;

export class SQLiteStore implements DataStore {
  readonly backend: StorageBackend = 'sqlite';

  private db: BetterSqlite3Database;

  constructor(dbFilePath: string, sqliteCtor: BetterSqlite3Ctor, private readonly logger: Logger) {
    this.db = new sqliteCtor(dbFilePath);
  }

  async initialize(): Promise<void> {
    this.db.pragma('journal_mode = WAL');
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS work_sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        started_at INTEGER NOT NULL,
        ended_at INTEGER,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS activity_samples (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id INTEGER NOT NULL,
        timestamp INTEGER NOT NULL,
        app_name TEXT NOT NULL,
        process_name TEXT NOT NULL,
        window_title TEXT NOT NULL,
        url TEXT,
        domain TEXT,
        is_idle INTEGER NOT NULL,
        screenshot_path TEXT,
        FOREIGN KEY(session_id) REFERENCES work_sessions(id)
      );

      CREATE TABLE IF NOT EXISTS pomodoro_sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        work_session_id INTEGER,
        started_at INTEGER NOT NULL,
        ended_at INTEGER,
        mode TEXT NOT NULL,
        completed INTEGER NOT NULL,
        FOREIGN KEY(work_session_id) REFERENCES work_sessions(id)
      );

      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_activity_samples_session_id ON activity_samples(session_id);
      CREATE INDEX IF NOT EXISTS idx_activity_samples_timestamp ON activity_samples(timestamp);
      CREATE INDEX IF NOT EXISTS idx_work_sessions_started_at ON work_sessions(started_at);
    `);
  }

  close(): void {
    this.db.close();
  }

  async createWorkSession(startedAt: number): Promise<WorkSession> {
    const createdAt = Date.now();
    const result = this.db
      .prepare('INSERT INTO work_sessions (started_at, ended_at, created_at) VALUES (?, NULL, ?)')
      .run(startedAt, createdAt);

    return {
      id: Number(result.lastInsertRowid),
      startedAt,
      endedAt: null,
      createdAt
    };
  }

  async endWorkSession(sessionId: number, endedAt: number): Promise<void> {
    this.db.prepare('UPDATE work_sessions SET ended_at = ? WHERE id = ?').run(endedAt, sessionId);
  }

  async getOpenWorkSession(): Promise<WorkSession | null> {
    const row = this.db
      .prepare('SELECT * FROM work_sessions WHERE ended_at IS NULL ORDER BY started_at DESC LIMIT 1')
      .get();
    return row ? this.mapWorkSession(row) : null;
  }

  async getWorkSessionById(sessionId: number): Promise<WorkSession | null> {
    const row = this.db.prepare('SELECT * FROM work_sessions WHERE id = ?').get(sessionId);
    return row ? this.mapWorkSession(row) : null;
  }

  async getWorkSessionsInRange(startMs: number, endMs: number): Promise<WorkSession[]> {
    const rows = this.db
      .prepare(
        `SELECT *
         FROM work_sessions
         WHERE started_at < ?
           AND COALESCE(ended_at, 9223372036854775807) >= ?
         ORDER BY started_at ASC`
      )
      .all(endMs, startMs);

    return rows.map((row) => this.mapWorkSession(row));
  }

  async insertActivitySample(input: InsertActivitySampleInput): Promise<ActivitySample> {
    const result = this.db
      .prepare(
        `INSERT INTO activity_samples
         (session_id, timestamp, app_name, process_name, window_title, url, domain, is_idle, screenshot_path)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.sessionId,
        input.timestamp,
        input.appName,
        input.processName,
        input.windowTitle,
        input.url,
        input.domain,
        input.isIdle ? 1 : 0,
        input.screenshotPath
      );

    return {
      id: Number(result.lastInsertRowid),
      sessionId: input.sessionId,
      timestamp: input.timestamp,
      appName: input.appName,
      processName: input.processName,
      windowTitle: input.windowTitle,
      url: input.url,
      domain: input.domain,
      isIdle: input.isIdle,
      screenshotPath: input.screenshotPath
    };
  }

  async getLatestActivitySampleForSession(sessionId: number): Promise<ActivitySample | null> {
    const row = this.db
      .prepare('SELECT * FROM activity_samples WHERE session_id = ? ORDER BY timestamp DESC LIMIT 1')
      .get(sessionId);
    return row ? this.mapActivitySample(row) : null;
  }

  async getActivitySamplesInRange(startMs: number, endMs: number): Promise<ActivitySample[]> {
    const rows = this.db
      .prepare(
        `SELECT *
         FROM activity_samples
         WHERE timestamp >= ? AND timestamp < ?
         ORDER BY timestamp ASC`
      )
      .all(startMs, endMs);

    return rows.map((row) => this.mapActivitySample(row));
  }

  async createPomodoroRecord(input: CreatePomodoroRecordInput): Promise<PomodoroSessionRecord> {
    const result = this.db
      .prepare(
        `INSERT INTO pomodoro_sessions (work_session_id, started_at, ended_at, mode, completed)
         VALUES (?, ?, NULL, ?, 0)`
      )
      .run(input.workSessionId, input.startedAt, input.mode);

    return {
      id: Number(result.lastInsertRowid),
      workSessionId: input.workSessionId,
      startedAt: input.startedAt,
      endedAt: null,
      mode: input.mode,
      completed: false
    };
  }

  async closePomodoroRecord(recordId: number, endedAt: number, completed: boolean): Promise<void> {
    this.db
      .prepare('UPDATE pomodoro_sessions SET ended_at = ?, completed = ? WHERE id = ?')
      .run(endedAt, completed ? 1 : 0, recordId);
  }

  async getSetting<T>(key: string): Promise<T | null> {
    const row = this.db.prepare('SELECT value_json FROM app_settings WHERE key = ?').get(key);
    if (!row || typeof row.value_json !== 'string') {
      return null;
    }

    try {
      return JSON.parse(row.value_json) as T;
    } catch (error) {
      this.logger.error(`Failed to parse app setting ${key}`, error);
      return null;
    }
  }

  async setSetting<T>(key: string, value: T): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO app_settings (key, value_json)
         VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json`
      )
      .run(key, JSON.stringify(value));
  }

  private mapWorkSession(row: Record<string, unknown>): WorkSession {
    return {
      id: Number(row.id),
      startedAt: Number(row.started_at),
      endedAt: row.ended_at == null ? null : Number(row.ended_at),
      createdAt: Number(row.created_at)
    };
  }

  private mapActivitySample(row: Record<string, unknown>): ActivitySample {
    return {
      id: Number(row.id),
      sessionId: Number(row.session_id),
      timestamp: Number(row.timestamp),
      appName: String(row.app_name ?? ''),
      processName: String(row.process_name ?? ''),
      windowTitle: String(row.window_title ?? ''),
      url: row.url == null ? null : String(row.url),
      domain: row.domain == null ? null : String(row.domain),
      isIdle: Number(row.is_idle) === 1,
      screenshotPath: row.screenshot_path == null ? null : String(row.screenshot_path)
    };
  }
}
