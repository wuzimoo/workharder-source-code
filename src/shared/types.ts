export type StorageBackend = 'sqlite' | 'json';

export interface WorkSession {
  id: number;
  startedAt: number;
  endedAt: number | null;
  createdAt: number;
}

export interface ActivitySample {
  id: number;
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

export interface PomodoroSessionRecord {
  id: number;
  workSessionId: number | null;
  startedAt: number;
  endedAt: number | null;
  mode: PomodoroMode;
  completed: boolean;
}

export type PomodoroMode = 'work' | 'short_break' | 'long_break';

export interface PomodoroState {
  mode: PomodoroMode;
  remainingSeconds: number;
  isRunning: boolean;
  completedWorkCycles: number;
}

export interface AppPermissionsStatus {
  screenRecording: string;
  accessibilityTrusted: boolean;
}

export interface DashboardState {
  isSessionActive: boolean;
  activeSession: WorkSession | null;
  recoverySession: WorkSession | null;
  lastActivity: ActivitySample | null;
  elapsedMs: number;
  permissions: AppPermissionsStatus;
  storageBackend: StorageBackend;
  dataPath: string;
}

export interface DurationItem {
  name: string;
  durationMs: number;
}

export interface ActivityBlock {
  startTime: number;
  endTime: number;
  label: string;
  appName: string;
  windowTitle: string;
  isIdle: boolean;
  durationMs: number;
}

export interface DailyReport {
  date: string;
  totalTrackedMs: number;
  activeMs: number;
  idleMs: number;
  sessionWindows: Array<{ startedAt: number; endedAt: number | null }>;
  screenshotCount: number;
  topApplications: DurationItem[];
  topDomains: DurationItem[];
  activityBlocks: ActivityBlock[];
}

export interface TrackerAPI {
  getDashboardState: () => Promise<DashboardState>;
  startWorkday: () => Promise<DashboardState>;
  stopWorkday: () => Promise<DashboardState>;
  resumeRecoveredSession: () => Promise<DashboardState>;
  stopRecoveredSession: () => Promise<DashboardState>;
  getDailyReport: (date: string) => Promise<DailyReport>;
  openTodayScreenshotsFolder: () => Promise<{ ok: boolean; error?: string }>;
  getPomodoroState: () => Promise<PomodoroState>;
  pomodoroStart: () => Promise<PomodoroState>;
  pomodoroPause: () => Promise<PomodoroState>;
  pomodoroReset: () => Promise<PomodoroState>;
}
