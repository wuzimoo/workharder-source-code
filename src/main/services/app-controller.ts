import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { Notification, shell } from 'electron';
import type {
  DailyReflection,
  DashboardState,
  DailyReport,
  PomodoroState,
  ReflectionChecklistItem,
  ReflectionQuestion,
  WorkSession
} from '../../shared/types';
import { getLocalDateString } from './date';
import { getPermissionsStatus } from './permissions';
import { PomodoroService } from './pomodoro-service';
import { ReportService } from './report-service';
import { SessionTracker } from './session-tracker';
import type { Logger } from './logger';
import type { AppPaths } from './paths';
import type { DataStore } from './storage';

const DEFAULT_QUESTION_PROMPTS = [
  { id: 'focus', prompt: 'What helped me stay focused today?' },
  { id: 'impact', prompt: 'What was my most valuable output today?' },
  { id: 'waste', prompt: 'Where did I lose time and why?' },
  { id: 'energy', prompt: 'When did my energy drop and what triggered it?' },
  { id: 'tomorrow', prompt: 'What is the single most important thing for tomorrow?' }
];

export class AppController {
  private activeSession: WorkSession | null = null;
  private recoverySession: WorkSession | null = null;

  private readonly tracker: SessionTracker;
  private readonly reportService: ReportService;
  private readonly pomodoroService: PomodoroService;

  constructor(
    private readonly store: DataStore,
    private readonly paths: AppPaths,
    private readonly logger: Logger
  ) {
    this.tracker = new SessionTracker(store, paths, logger);
    this.reportService = new ReportService(store);
    this.pomodoroService = new PomodoroService(
      store,
      logger,
      (title, body) => this.sendNotification(title, body),
      () => this.activeSession?.id ?? null
    );
  }

  async initialize(): Promise<void> {
    this.recoverySession = await this.store.getOpenWorkSession();

    if (this.recoverySession) {
      this.logger.info(`Found interrupted work session ${this.recoverySession.id}`);
    }
  }

  async startWorkday(): Promise<DashboardState> {
    if (this.activeSession) {
      return this.getDashboardState();
    }

    if (this.recoverySession) {
      throw new Error('Resolve the interrupted session first (resume or stop it).');
    }

    const session = await this.store.createWorkSession(Date.now());
    this.activeSession = session;
    await this.tracker.start(session);

    this.sendNotification('Workday started', 'Active tracking is now running.');
    return this.getDashboardState();
  }

  async stopWorkday(): Promise<DashboardState> {
    if (!this.activeSession) {
      return this.getDashboardState();
    }

    const endedAt = Date.now();
    await this.store.endWorkSession(this.activeSession.id, endedAt);

    this.tracker.stop();
    this.activeSession = null;

    this.sendNotification('Workday stopped', 'Tracking has been stopped.');
    return this.getDashboardState();
  }

  async resumeRecoveredSession(): Promise<DashboardState> {
    if (!this.recoverySession) {
      return this.getDashboardState();
    }

    this.activeSession = this.recoverySession;
    this.recoverySession = null;

    await this.tracker.start(this.activeSession);
    this.sendNotification('Workday resumed', 'Recovered session is active again.');

    return this.getDashboardState();
  }

  async stopRecoveredSession(): Promise<DashboardState> {
    if (!this.recoverySession) {
      return this.getDashboardState();
    }

    await this.store.endWorkSession(this.recoverySession.id, Date.now());
    this.recoverySession = null;

    return this.getDashboardState();
  }

  async getDashboardState(): Promise<DashboardState> {
    const session = this.activeSession;

    return {
      isSessionActive: Boolean(session),
      activeSession: session,
      recoverySession: this.recoverySession,
      lastActivity: this.tracker.getLastActivity(),
      elapsedMs: session ? Date.now() - session.startedAt : 0,
      permissions: getPermissionsStatus(),
      storageBackend: this.store.backend,
      dataPath: this.paths.rootDataDir
    };
  }

  async getDailyReport(date: string): Promise<DailyReport> {
    return this.reportService.generateDailyReport(date);
  }

  async getDailyReflection(date: string): Promise<DailyReflection> {
    const key = this.getReflectionKey(date);
    const saved = await this.store.getSetting<DailyReflection>(key);
    return this.normalizeReflection(date, saved);
  }

  async saveDailyReflection(reflection: DailyReflection): Promise<DailyReflection> {
    const normalized = this.normalizeReflection(reflection.date, reflection);
    await this.store.setSetting(this.getReflectionKey(reflection.date), normalized);
    return normalized;
  }

  async openTodayScreenshotsFolder(): Promise<{ ok: boolean; error?: string }> {
    const dateFolder = getLocalDateString();
    const targetPath = join(this.paths.screenshotsDir, dateFolder);
    mkdirSync(targetPath, { recursive: true });

    const error = await shell.openPath(targetPath);
    if (error) {
      this.logger.error(`Unable to open screenshots folder: ${targetPath} (${error})`);
      return { ok: false, error };
    }

    return { ok: true };
  }

  async getPomodoroState(): Promise<PomodoroState> {
    return this.pomodoroService.getState();
  }

  async pomodoroStart(): Promise<PomodoroState> {
    return this.pomodoroService.start();
  }

  async pomodoroPause(): Promise<PomodoroState> {
    return this.pomodoroService.pause();
  }

  async pomodoroReset(): Promise<PomodoroState> {
    return this.pomodoroService.reset();
  }

  async shutdown(): Promise<void> {
    this.tracker.stop();
    await this.pomodoroService.shutdown();
    this.store.close();
  }

  private sendNotification(title: string, body: string): void {
    try {
      if (!Notification.isSupported()) {
        return;
      }

      new Notification({ title, body }).show();
    } catch (error) {
      this.logger.error('Desktop notification failed', error);
    }
  }

  private getReflectionKey(date: string): string {
    return `daily_reflection:${date}`;
  }

  private normalizeReflection(date: string, source?: DailyReflection | null): DailyReflection {
    const sourceQuestions = new Map((source?.questions ?? []).map((item) => [item.id, item]));

    const questions: ReflectionQuestion[] = DEFAULT_QUESTION_PROMPTS.map((defaultQuestion) => ({
      id: defaultQuestion.id,
      prompt: defaultQuestion.prompt,
      answer: sourceQuestions.get(defaultQuestion.id)?.answer ?? ''
    }));

    const checklist: ReflectionChecklistItem[] = (source?.checklist ?? [])
      .filter((item) => typeof item?.id === 'string' && typeof item?.text === 'string')
      .map((item) => ({
        id: item.id,
        text: item.text,
        checked: Boolean(item.checked)
      }));

    return {
      date,
      questions,
      checklist
    };
  }
}
