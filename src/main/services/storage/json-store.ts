import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { ActivitySample, PomodoroSessionRecord, StorageBackend, WorkSession } from '../../../shared/types';
import type { Logger } from '../logger';
import type { CreatePomodoroRecordInput, DataStore, InsertActivitySampleInput } from './types';

interface JsonStoreFile {
  counters: {
    workSession: number;
    activitySample: number;
    pomodoroSession: number;
  };
  workSessions: WorkSession[];
  activitySamples: ActivitySample[];
  pomodoroSessions: PomodoroSessionRecord[];
  settings: Record<string, unknown>;
}

const EMPTY_STORE: JsonStoreFile = {
  counters: {
    workSession: 1,
    activitySample: 1,
    pomodoroSession: 1
  },
  workSessions: [],
  activitySamples: [],
  pomodoroSessions: [],
  settings: {}
};

export class JsonStore implements DataStore {
  readonly backend: StorageBackend = 'json';

  private data: JsonStoreFile = structuredClone(EMPTY_STORE);

  constructor(private readonly filePath: string, private readonly logger: Logger) {}

  async initialize(): Promise<void> {
    mkdirSync(dirname(this.filePath), { recursive: true });

    if (!existsSync(this.filePath)) {
      this.data = structuredClone(EMPTY_STORE);
      this.persist();
      return;
    }

    try {
      const raw = readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as JsonStoreFile;
      this.data = {
        counters: {
          workSession: parsed.counters?.workSession ?? 1,
          activitySample: parsed.counters?.activitySample ?? 1,
          pomodoroSession: parsed.counters?.pomodoroSession ?? 1
        },
        workSessions: parsed.workSessions ?? [],
        activitySamples: parsed.activitySamples ?? [],
        pomodoroSessions: parsed.pomodoroSessions ?? [],
        settings: parsed.settings ?? {}
      };
    } catch (error) {
      this.logger.error('JSON store failed to parse, re-initializing an empty store', error);
      this.data = structuredClone(EMPTY_STORE);
      this.persist();
    }
  }

  close(): void {
    this.persist();
  }

  async createWorkSession(startedAt: number): Promise<WorkSession> {
    const session: WorkSession = {
      id: this.nextId('workSession'),
      startedAt,
      endedAt: null,
      createdAt: Date.now()
    };
    this.data.workSessions.push(session);
    this.persist();
    return session;
  }

  async endWorkSession(sessionId: number, endedAt: number): Promise<void> {
    const session = this.data.workSessions.find((item) => item.id === sessionId);
    if (!session) {
      return;
    }
    session.endedAt = endedAt;
    this.persist();
  }

  async getOpenWorkSession(): Promise<WorkSession | null> {
    const sessions = this.data.workSessions
      .filter((item) => item.endedAt == null)
      .sort((a, b) => b.startedAt - a.startedAt);
    return sessions[0] ?? null;
  }

  async getWorkSessionById(sessionId: number): Promise<WorkSession | null> {
    return this.data.workSessions.find((item) => item.id === sessionId) ?? null;
  }

  async getWorkSessionsInRange(startMs: number, endMs: number): Promise<WorkSession[]> {
    return this.data.workSessions
      .filter((session) => session.startedAt < endMs && (session.endedAt ?? Number.MAX_SAFE_INTEGER) >= startMs)
      .sort((a, b) => a.startedAt - b.startedAt);
  }

  async insertActivitySample(input: InsertActivitySampleInput): Promise<ActivitySample> {
    const sample: ActivitySample = {
      id: this.nextId('activitySample'),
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

    this.data.activitySamples.push(sample);
    this.persist();
    return sample;
  }

  async getLatestActivitySampleForSession(sessionId: number): Promise<ActivitySample | null> {
    const rows = this.data.activitySamples
      .filter((sample) => sample.sessionId === sessionId)
      .sort((a, b) => b.timestamp - a.timestamp);

    return rows[0] ?? null;
  }

  async getActivitySamplesInRange(startMs: number, endMs: number): Promise<ActivitySample[]> {
    return this.data.activitySamples
      .filter((sample) => sample.timestamp >= startMs && sample.timestamp < endMs)
      .sort((a, b) => a.timestamp - b.timestamp);
  }

  async createPomodoroRecord(input: CreatePomodoroRecordInput): Promise<PomodoroSessionRecord> {
    const row: PomodoroSessionRecord = {
      id: this.nextId('pomodoroSession'),
      workSessionId: input.workSessionId,
      startedAt: input.startedAt,
      endedAt: null,
      mode: input.mode,
      completed: false
    };

    this.data.pomodoroSessions.push(row);
    this.persist();
    return row;
  }

  async closePomodoroRecord(recordId: number, endedAt: number, completed: boolean): Promise<void> {
    const row = this.data.pomodoroSessions.find((item) => item.id === recordId);
    if (!row) {
      return;
    }
    row.endedAt = endedAt;
    row.completed = completed;
    this.persist();
  }

  async getSetting<T>(key: string): Promise<T | null> {
    if (!(key in this.data.settings)) {
      return null;
    }
    return this.data.settings[key] as T;
  }

  async setSetting<T>(key: string, value: T): Promise<void> {
    this.data.settings[key] = value;
    this.persist();
  }

  private nextId(counter: keyof JsonStoreFile['counters']): number {
    const value = this.data.counters[counter];
    this.data.counters[counter] = value + 1;
    return value;
  }

  private persist(): void {
    writeFileSync(this.filePath, JSON.stringify(this.data, null, 2), 'utf8');
  }
}
