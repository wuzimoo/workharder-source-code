import { useCallback, useEffect, useMemo, useState } from 'react';
import type { DailyReport, DashboardState, PomodoroMode, PomodoroState } from '../../shared/types';

const EMPTY_POMODORO: PomodoroState = {
  mode: 'work',
  remainingSeconds: 25 * 60,
  isRunning: false,
  completedWorkCycles: 0
};

const EMPTY_REPORT: DailyReport = {
  date: '',
  totalTrackedMs: 0,
  activeMs: 0,
  idleMs: 0,
  sessionWindows: [],
  screenshotCount: 0,
  topApplications: [],
  topDomains: [],
  activityBlocks: []
};

function getTodayLocalDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatMs(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function formatSeconds(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatTime(ts: number | null): string {
  if (!ts) {
    return '-';
  }
  return new Date(ts).toLocaleTimeString();
}

function modeLabel(mode: PomodoroMode): string {
  if (mode === 'work') {
    return 'Work';
  }
  if (mode === 'short_break') {
    return 'Short Break';
  }
  return 'Long Break';
}

export function App(): JSX.Element {
  const [dashboard, setDashboard] = useState<DashboardState | null>(null);
  const [report, setReport] = useState<DailyReport>(EMPTY_REPORT);
  const [pomodoro, setPomodoro] = useState<PomodoroState>(EMPTY_POMODORO);
  const [selectedDate, setSelectedDate] = useState<string>(getTodayLocalDate());
  const [error, setError] = useState<string>('');

  const refreshDashboard = useCallback(async () => {
    try {
      const value = await window.trackerApi.getDashboardState();
      setDashboard(value);
      setError('');
    } catch (fetchError) {
      setError(fetchError instanceof Error ? fetchError.message : String(fetchError));
    }
  }, []);

  const refreshPomodoro = useCallback(async () => {
    try {
      const value = await window.trackerApi.getPomodoroState();
      setPomodoro(value);
    } catch {
      // Keep previous pomodoro state on transient IPC errors.
    }
  }, []);

  const refreshReport = useCallback(async () => {
    try {
      const value = await window.trackerApi.getDailyReport(selectedDate);
      setReport(value);
    } catch {
      // Keep previous report on transient IPC errors.
    }
  }, [selectedDate]);

  useEffect(() => {
    void refreshDashboard();
    void refreshPomodoro();
    void refreshReport();

    const quickInterval = window.setInterval(() => {
      void refreshDashboard();
      void refreshPomodoro();
    }, 1000);

    const reportInterval = window.setInterval(() => {
      void refreshReport();
    }, 15000);

    return () => {
      window.clearInterval(quickInterval);
      window.clearInterval(reportInterval);
    };
  }, [refreshDashboard, refreshPomodoro, refreshReport]);

  useEffect(() => {
    void refreshReport();
  }, [selectedDate, refreshReport]);

  const currentWindowText = useMemo(() => {
    if (!dashboard?.lastActivity) {
      return 'No activity sample yet.';
    }

    const sample = dashboard.lastActivity;
    const title = sample.windowTitle ? ` - ${sample.windowTitle}` : '';
    const domain = sample.domain ? ` (${sample.domain})` : '';
    const idlePrefix = sample.isIdle ? 'Idle - ' : '';
    return `${idlePrefix}${sample.appName}${title}${domain}`;
  }, [dashboard]);

  const handleStartWorkday = useCallback(async () => {
    try {
      await window.trackerApi.startWorkday();
      await Promise.all([refreshDashboard(), refreshReport()]);
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : String(actionError));
    }
  }, [refreshDashboard, refreshReport]);

  const handleStopWorkday = useCallback(async () => {
    await window.trackerApi.stopWorkday();
    await Promise.all([refreshDashboard(), refreshReport()]);
  }, [refreshDashboard, refreshReport]);

  const handleResumeRecovered = useCallback(async () => {
    await window.trackerApi.resumeRecoveredSession();
    await Promise.all([refreshDashboard(), refreshReport()]);
  }, [refreshDashboard, refreshReport]);

  const handleStopRecovered = useCallback(async () => {
    await window.trackerApi.stopRecoveredSession();
    await Promise.all([refreshDashboard(), refreshReport()]);
  }, [refreshDashboard, refreshReport]);

  const handleOpenFolder = useCallback(async () => {
    const result = await window.trackerApi.openTodayScreenshotsFolder();
    if (!result.ok) {
      setError(result.error || 'Unable to open screenshots folder.');
    }
  }, []);

  const pomodoroStart = useCallback(async () => {
    const state = await window.trackerApi.pomodoroStart();
    setPomodoro(state);
  }, []);

  const pomodoroPause = useCallback(async () => {
    const state = await window.trackerApi.pomodoroPause();
    setPomodoro(state);
  }, []);

  const pomodoroReset = useCallback(async () => {
    const state = await window.trackerApi.pomodoroReset();
    setPomodoro(state);
  }, []);

  const permissionWarnings: string[] = [];
  if (dashboard && dashboard.permissions.screenRecording !== 'granted') {
    permissionWarnings.push('Screen Recording permission is not granted. Screenshot capture may fail.');
  }
  if (dashboard && !dashboard.permissions.accessibilityTrusted) {
    permissionWarnings.push('Accessibility permission is not granted. Active-window metadata may be limited.');
  }

  return (
    <main className="app-shell">
      <header className="app-header">
        <h1>WorkHarder Local Tracker</h1>
        <p>Local-only personal tracker. All data stays on this Mac.</p>
      </header>

      {error && <section className="notice error">{error}</section>}

      {permissionWarnings.map((warning) => (
        <section className="notice warning" key={warning}>
          {warning}
        </section>
      ))}

      {dashboard?.recoverySession && !dashboard.isSessionActive && (
        <section className="panel recovery-panel">
          <h2>Interrupted Session Found</h2>
          <p>
            Session started at {formatTime(dashboard.recoverySession.startedAt)} was not stopped before app close.
          </p>
          <div className="button-row">
            <button onClick={handleResumeRecovered}>Resume Session</button>
            <button onClick={handleStopRecovered} className="secondary">
              Stop Previous Session
            </button>
          </div>
        </section>
      )}

      <section className="panel">
        <h2>1. Session Controls</h2>
        <div className="button-row">
          <button onClick={handleStartWorkday} disabled={Boolean(dashboard?.isSessionActive || dashboard?.recoverySession)}>
            Start Workday
          </button>
          <button onClick={handleStopWorkday} disabled={!dashboard?.isSessionActive} className="secondary">
            Stop Workday
          </button>
          <button onClick={handleOpenFolder} className="secondary">
            Open Today Screenshots Folder
          </button>
        </div>
        <dl className="kv-grid">
          <dt>Status</dt>
          <dd>{dashboard?.isSessionActive ? 'Active' : 'Stopped'}</dd>
          <dt>Elapsed</dt>
          <dd>{formatMs(dashboard?.elapsedMs ?? 0)}</dd>
          <dt>Current Active Window</dt>
          <dd>{currentWindowText}</dd>
          <dt>Storage Backend</dt>
          <dd>{dashboard?.storageBackend ?? '-'}</dd>
          <dt>Local Data Path</dt>
          <dd className="mono">{dashboard?.dataPath ?? '-'}</dd>
        </dl>
      </section>

      <section className="panel">
        <h2>2. Pomodoro</h2>
        <dl className="kv-grid">
          <dt>Mode</dt>
          <dd>{modeLabel(pomodoro.mode)}</dd>
          <dt>Remaining</dt>
          <dd>{formatSeconds(pomodoro.remainingSeconds)}</dd>
          <dt>Completed Work Cycles</dt>
          <dd>{pomodoro.completedWorkCycles}</dd>
        </dl>
        <div className="button-row">
          <button onClick={pomodoroStart} disabled={pomodoro.isRunning}>
            Start
          </button>
          <button onClick={pomodoroPause} disabled={!pomodoro.isRunning} className="secondary">
            Pause
          </button>
          <button onClick={pomodoroReset} className="secondary">
            Reset
          </button>
        </div>
      </section>

      <section className="panel">
        <h2>3. Daily Report</h2>
        <label className="date-picker">
          View date
          <input type="date" value={selectedDate} onChange={(event) => setSelectedDate(event.target.value)} />
        </label>
        <dl className="kv-grid">
          <dt>Total tracked time</dt>
          <dd>{formatMs(report.totalTrackedMs)}</dd>
          <dt>Active time</dt>
          <dd>{formatMs(report.activeMs)}</dd>
          <dt>Idle time</dt>
          <dd>{formatMs(report.idleMs)}</dd>
          <dt>Screenshot count</dt>
          <dd>{report.screenshotCount}</dd>
          <dt>Session windows</dt>
          <dd>
            {report.sessionWindows.length === 0
              ? '-'
              : report.sessionWindows
                  .map((session) => `${formatTime(session.startedAt)} to ${formatTime(session.endedAt)}`)
                  .join(', ')}
          </dd>
        </dl>

        <div className="summary-grid">
          <div>
            <h3>Top Applications</h3>
            <ul>
              {report.topApplications.map((item) => (
                <li key={`app-${item.name}`}>
                  {item.name}: {formatMs(item.durationMs)}
                </li>
              ))}
              {report.topApplications.length === 0 && <li>No application data</li>}
            </ul>
          </div>
          <div>
            <h3>Top Browser Domains</h3>
            <ul>
              {report.topDomains.map((item) => (
                <li key={`domain-${item.name}`}>
                  {item.name}: {formatMs(item.durationMs)}
                </li>
              ))}
              {report.topDomains.length === 0 && <li>No domain data</li>}
            </ul>
          </div>
        </div>

        <h3>Activity Blocks</h3>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Start</th>
                <th>End</th>
                <th>App / Domain</th>
                <th>Duration</th>
                <th>Window Title</th>
              </tr>
            </thead>
            <tbody>
              {report.activityBlocks.map((block) => (
                <tr key={`${block.startTime}-${block.endTime}-${block.label}`}>
                  <td>{formatTime(block.startTime)}</td>
                  <td>{formatTime(block.endTime)}</td>
                  <td>{block.label}</td>
                  <td>{formatMs(block.durationMs)}</td>
                  <td>{block.windowTitle || '-'}</td>
                </tr>
              ))}
              {report.activityBlocks.length === 0 && (
                <tr>
                  <td colSpan={5}>No activity samples for this date.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <p className="small-note">
          Browser URL/domain detection is best-effort on macOS and may be partial without permissions.
        </p>
      </section>
    </main>
  );
}
