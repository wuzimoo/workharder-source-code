import type { PomodoroMode, PomodoroState } from '../../shared/types';
import type { Logger } from './logger';
import type { DataStore } from './storage';

const MODE_SECONDS: Record<PomodoroMode, number> = {
  work: 25 * 60,
  short_break: 5 * 60,
  long_break: 15 * 60
};

interface PomodoroNotifier {
  (title: string, body: string): void;
}

export class PomodoroService {
  private timer: NodeJS.Timeout | null = null;
  private openRecordId: number | null = null;

  private state: PomodoroState = {
    mode: 'work',
    remainingSeconds: MODE_SECONDS.work,
    isRunning: false,
    completedWorkCycles: 0
  };

  constructor(
    private readonly store: DataStore,
    private readonly logger: Logger,
    private readonly notify: PomodoroNotifier,
    private readonly getActiveSessionId: () => number | null
  ) {}

  getState(): PomodoroState {
    return { ...this.state };
  }

  async start(): Promise<PomodoroState> {
    if (this.state.isRunning) {
      return this.getState();
    }

    this.state.isRunning = true;
    await this.ensureOpenPomodoroRecord();

    this.timer = setInterval(() => {
      void this.tick();
    }, 1_000);

    return this.getState();
  }

  async pause(): Promise<PomodoroState> {
    this.state.isRunning = false;

    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }

    await this.closeOpenPomodoroRecord(false);
    return this.getState();
  }

  async reset(): Promise<PomodoroState> {
    await this.pause();
    this.state.mode = 'work';
    this.state.remainingSeconds = MODE_SECONDS.work;
    this.state.completedWorkCycles = 0;
    return this.getState();
  }

  async shutdown(): Promise<void> {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.state.isRunning = false;
    await this.closeOpenPomodoroRecord(false);
  }

  private async tick(): Promise<void> {
    if (!this.state.isRunning) {
      return;
    }

    this.state.remainingSeconds -= 1;
    if (this.state.remainingSeconds > 0) {
      return;
    }

    const completedMode = this.state.mode;
    await this.closeOpenPomodoroRecord(true);
    this.notifyModeCompleted(completedMode);

    if (completedMode === 'work') {
      this.state.completedWorkCycles += 1;
      this.state.mode = this.state.completedWorkCycles % 4 === 0 ? 'long_break' : 'short_break';
    } else {
      this.state.mode = 'work';
    }

    this.state.remainingSeconds = MODE_SECONDS[this.state.mode];
    await this.ensureOpenPomodoroRecord();
  }

  private notifyModeCompleted(mode: PomodoroMode): void {
    if (mode === 'work') {
      this.notify('Pomodoro: Work ended', 'Work segment finished. Start your break.');
      return;
    }

    if (mode === 'short_break') {
      this.notify('Pomodoro: Break ended', 'Short break finished. Back to work.');
      return;
    }

    this.notify('Pomodoro: Long break ended', 'Long break finished. Back to work.');
  }

  private async ensureOpenPomodoroRecord(): Promise<void> {
    if (this.openRecordId) {
      return;
    }

    try {
      const record = await this.store.createPomodoroRecord({
        workSessionId: this.getActiveSessionId(),
        mode: this.state.mode,
        startedAt: Date.now()
      });
      this.openRecordId = record.id;
    } catch (error) {
      this.logger.error('Failed to create pomodoro record', error);
    }
  }

  private async closeOpenPomodoroRecord(completed: boolean): Promise<void> {
    if (!this.openRecordId) {
      return;
    }

    try {
      await this.store.closePomodoroRecord(this.openRecordId, Date.now(), completed);
    } catch (error) {
      this.logger.error('Failed to close pomodoro record', error);
    } finally {
      this.openRecordId = null;
    }
  }
}
