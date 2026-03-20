import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { powerMonitor } from 'electron';
import type { ActivitySample, WorkSession } from '../../shared/types';
import { extractDomain } from './browser';
import { formatDatePart, getLocalDateString } from './date';
import type { Logger } from './logger';
import type { AppPaths } from './paths';
import type { DataStore } from './storage';

interface ActiveWindowPayload {
  appName: string;
  processName: string;
  title: string;
  url: string | null;
}

const execFileAsync = promisify(execFile);

const CHROMIUM_BROWSER_APPS = ['Google Chrome', 'Brave Browser', 'Arc', 'Microsoft Edge', 'Opera', 'Vivaldi'];

export class SessionTracker {
  private activeSession: WorkSession | null = null;
  private lastActivity: ActivitySample | null = null;

  private activityTimer: NodeJS.Timeout | null = null;
  private screenshotTimer: NodeJS.Timeout | null = null;

  private collecting = false;
  private screenshotting = false;
  private windowReadFailureLogged = false;

  constructor(
    private readonly store: DataStore,
    private readonly paths: AppPaths,
    private readonly logger: Logger
  ) {}

  async start(session: WorkSession): Promise<void> {
    this.activeSession = session;
    this.lastActivity = await this.store.getLatestActivitySampleForSession(session.id);

    this.clearTimers();

    this.activityTimer = setInterval(() => {
      void this.captureActivitySample(null);
    }, 5_000);

    this.screenshotTimer = setInterval(() => {
      void this.captureScreenshotAndSample();
    }, 180_000);

    await this.captureActivitySample(null);
  }

  stop(): void {
    this.clearTimers();
    this.activeSession = null;
  }

  getLastActivity(): ActivitySample | null {
    return this.lastActivity;
  }

  private clearTimers(): void {
    if (this.activityTimer) {
      clearInterval(this.activityTimer);
      this.activityTimer = null;
    }

    if (this.screenshotTimer) {
      clearInterval(this.screenshotTimer);
      this.screenshotTimer = null;
    }
  }

  private async captureActivitySample(screenshotPath: string | null): Promise<void> {
    if (!this.activeSession || this.collecting) {
      return;
    }

    this.collecting = true;
    try {
      const currentWindow = await this.getActiveWindow();
      const appName = currentWindow?.appName || 'unknown_app';
      const processName = currentWindow?.processName || appName;
      const windowTitle = currentWindow?.title || '';
      const url = currentWindow?.url ?? null;
      const domain = extractDomain(url);
      const idleState = powerMonitor.getSystemIdleState(60);
      const isIdle = idleState !== 'active';

      const row = await this.store.insertActivitySample({
        sessionId: this.activeSession.id,
        timestamp: Date.now(),
        appName,
        processName,
        windowTitle,
        url,
        domain,
        isIdle,
        screenshotPath
      });

      this.lastActivity = row;
    } catch (error) {
      this.logger.error('Active window polling cycle failed', error);
    } finally {
      this.collecting = false;
    }
  }

  private async captureScreenshotAndSample(): Promise<void> {
    if (!this.activeSession || this.screenshotting) {
      return;
    }

    this.screenshotting = true;
    try {
      const screenshotPath = this.resolveScreenshotPath(this.activeSession.id);

      await execFileAsync('screencapture', ['-x', screenshotPath], { timeout: 10_000 });
      if (!existsSync(screenshotPath)) {
        throw new Error(`Screenshot file was not created at ${screenshotPath}`);
      }

      await this.captureActivitySample(screenshotPath);
    } catch (error) {
      this.logger.error('Screenshot capture cycle failed', error);
    } finally {
      this.screenshotting = false;
    }
  }

  private resolveScreenshotPath(sessionId: number): string {
    const now = Date.now();
    const day = getLocalDateString(now);
    const sessionDir = join(this.paths.screenshotsDir, day, `session-${sessionId}`);
    mkdirSync(sessionDir, { recursive: true });

    const fileName = `${formatDatePart(now, 'file')}.png`;
    return join(sessionDir, fileName);
  }

  private async getActiveWindow(): Promise<ActiveWindowPayload | null> {
    try {
      const meta = await this.getFrontmostAppAndWindow();
      if (!meta) {
        return null;
      }

      const url = await this.getBrowserUrl(meta.appName);
      this.windowReadFailureLogged = false;

      return {
        appName: meta.appName,
        processName: meta.processName,
        title: meta.windowTitle,
        url
      };
    } catch (error) {
      if (!this.windowReadFailureLogged) {
        this.logger.error('Active window metadata read failed', error);
        this.windowReadFailureLogged = true;
      }
      return null;
    }
  }

  private async getFrontmostAppAndWindow(): Promise<{
    appName: string;
    processName: string;
    windowTitle: string;
  } | null> {
    const output = await this.runAppleScript([
      'tell application "System Events"',
      'set frontApp to first application process whose frontmost is true',
      'set appName to name of frontApp',
      'set appPid to unix id of frontApp',
      'try',
      'set windowTitle to name of front window of frontApp',
      'on error',
      'set windowTitle to ""',
      'end try',
      'return appName & "|||" & (appPid as text) & "|||" & windowTitle',
      'end tell'
    ]);

    if (!output) {
      return null;
    }

    const [appNameRaw, processRaw, windowTitleRaw] = output.split('|||');
    const appName = (appNameRaw ?? '').trim();
    const processName = (processRaw ?? '').trim();
    const windowTitle = (windowTitleRaw ?? '').trim();

    if (!appName) {
      return null;
    }

    return {
      appName,
      processName: processName || appName,
      windowTitle
    };
  }

  private async getBrowserUrl(appName: string): Promise<string | null> {
    if (CHROMIUM_BROWSER_APPS.includes(appName)) {
      return this.runAppleScript([
        `tell application "${appName}"`,
        'if it is running then',
        'if (count of windows) > 0 then',
        'try',
        'return URL of active tab of front window',
        'on error',
        'return ""',
        'end try',
        'end if',
        'end if',
        'return ""',
        'end tell'
      ]);
    }

    if (appName === 'Safari') {
      return this.runAppleScript([
        'tell application "Safari"',
        'if it is running then',
        'if (count of windows) > 0 then',
        'try',
        'return URL of front document as text',
        'on error',
        'return ""',
        'end try',
        'end if',
        'end if',
        'return ""',
        'end tell'
      ]);
    }

    return null;
  }

  private async runAppleScript(lines: string[]): Promise<string | null> {
    const args = lines.flatMap((line) => ['-e', line]);
    const { stdout } = await execFileAsync('osascript', args, { timeout: 4_000 });
    const value = stdout.trim();
    return value.length > 0 ? value : null;
  }
}
