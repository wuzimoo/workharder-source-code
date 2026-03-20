import type {
  ActivitySample,
  PomodoroMode,
  PomodoroSessionRecord,
  StorageBackend,
  WorkSession
} from '../../../shared/types';

export interface InsertActivitySampleInput {
  sessionId: number;
  timestamp: number;
  appName: string;
  processName: string;
  windowTitle: string;
  url: string | null;
  domain: string | null;
  isIdle: boolean;
  screenshotPath: string | null;
}

export interface CreatePomodoroRecordInput {
  workSessionId: number | null;
  startedAt: number;
  mode: PomodoroMode;
}

export interface DataStore {
  readonly backend: StorageBackend;
  initialize(): Promise<void>;
  close(): void;

  createWorkSession(startedAt: number): Promise<WorkSession>;
  endWorkSession(sessionId: number, endedAt: number): Promise<void>;
  getOpenWorkSession(): Promise<WorkSession | null>;
  getWorkSessionById(sessionId: number): Promise<WorkSession | null>;
  getWorkSessionsInRange(startMs: number, endMs: number): Promise<WorkSession[]>;

  insertActivitySample(input: InsertActivitySampleInput): Promise<ActivitySample>;
  getLatestActivitySampleForSession(sessionId: number): Promise<ActivitySample | null>;
  getActivitySamplesInRange(startMs: number, endMs: number): Promise<ActivitySample[]>;

  createPomodoroRecord(input: CreatePomodoroRecordInput): Promise<PomodoroSessionRecord>;
  closePomodoroRecord(recordId: number, endedAt: number, completed: boolean): Promise<void>;

  getSetting<T>(key: string): Promise<T | null>;
  setSetting<T>(key: string, value: T): Promise<void>;
}
