import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type {
  DailyReflection,
  DailyReport,
  DashboardState,
  PomodoroMode,
  PomodoroState,
  ReflectionChecklistItem
} from '../../shared/types';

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

const EMPTY_REFLECTION: DailyReflection = {
  date: '',
  questions: [],
  checklist: []
};

type ButtonTone = 'primary' | 'secondary' | 'danger' | 'ghost';

interface ActionButtonProps {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  tone?: ButtonTone;
}

interface SectionCardProps {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
}

function ActionButton({ children, onClick, disabled = false, tone = 'primary' }: ActionButtonProps): JSX.Element {
  return (
    <button className={`btn btn-${tone}`} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}

function SectionCard({ title, subtitle, actions, children }: SectionCardProps): JSX.Element {
  return (
    <section className="surface section-card">
      <header className="section-header">
        <div>
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {actions && <div className="section-actions">{actions}</div>}
      </header>
      {children}
    </section>
  );
}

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
  const [reflection, setReflection] = useState<DailyReflection>(EMPTY_REFLECTION);
  const [pomodoro, setPomodoro] = useState<PomodoroState>(EMPTY_POMODORO);
  const [selectedDate, setSelectedDate] = useState<string>(getTodayLocalDate());
  const [error, setError] = useState<string>('');
  const [reflectionSavedAt, setReflectionSavedAt] = useState<number | null>(null);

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

  const refreshReflection = useCallback(async () => {
    try {
      const value = await window.trackerApi.getDailyReflection(selectedDate);
      setReflection(value);
    } catch {
      // Keep previous reflection state on transient IPC errors.
    }
  }, [selectedDate]);

  useEffect(() => {
    void refreshDashboard();
    void refreshPomodoro();
    void refreshReport();
    void refreshReflection();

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
  }, [refreshDashboard, refreshPomodoro, refreshReflection, refreshReport]);

  useEffect(() => {
    void refreshReport();
    void refreshReflection();
    setReflectionSavedAt(null);
  }, [selectedDate, refreshReflection, refreshReport]);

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

  const updateQuestionAnswer = useCallback((questionId: string, answer: string) => {
    setReflection((current) => ({
      ...current,
      questions: current.questions.map((question) =>
        question.id === questionId ? { ...question, answer } : question
      )
    }));
  }, []);

  const addChecklistItem = useCallback(() => {
    const newItem: ReflectionChecklistItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      text: '',
      checked: false
    };

    setReflection((current) => ({
      ...current,
      checklist: [...current.checklist, newItem]
    }));
  }, []);

  const updateChecklistItem = useCallback((itemId: string, patch: Partial<ReflectionChecklistItem>) => {
    setReflection((current) => ({
      ...current,
      checklist: current.checklist.map((item) => (item.id === itemId ? { ...item, ...patch } : item))
    }));
  }, []);

  const removeChecklistItem = useCallback((itemId: string) => {
    setReflection((current) => ({
      ...current,
      checklist: current.checklist.filter((item) => item.id !== itemId)
    }));
  }, []);

  const saveReflection = useCallback(async () => {
    try {
      const saved = await window.trackerApi.saveDailyReflection({
        ...reflection,
        date: selectedDate
      });
      setReflection(saved);
      setReflectionSavedAt(Date.now());
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : String(saveError));
    }
  }, [reflection, selectedDate]);

  const permissionWarnings: string[] = [];
  if (dashboard && dashboard.permissions.screenRecording !== 'granted') {
    permissionWarnings.push('Screen Recording permission is not granted. Screenshot capture may fail.');
  }
  if (dashboard && !dashboard.permissions.accessibilityTrusted) {
    permissionWarnings.push('Accessibility permission is not granted. Active-window metadata may be limited.');
  }

  const statusValue = dashboard?.isSessionActive ? 'Active' : 'Stopped';

  return (
    <main className="app-root">
      <div className="app-backdrop" aria-hidden="true" />
      <div className="app-container">
        <header className="surface topbar-card">
          <div>
            <p className="eyebrow">Personal Workday Intelligence</p>
            <h1>WorkHarder Local Tracker</h1>
            <p className="subtext">Minimal, private, and local-only productivity dashboard on your Mac.</p>
          </div>
          <div className="status-chips">
            <span className={`chip ${dashboard?.isSessionActive ? 'chip-success' : 'chip-muted'}`}>{statusValue}</span>
            <span className="chip chip-muted">Storage: {dashboard?.storageBackend ?? '-'}</span>
          </div>
        </header>

        {error && <section className="notice notice-error">{error}</section>}

        {permissionWarnings.map((warning) => (
          <section className="notice notice-warning" key={warning}>
            {warning}
          </section>
        ))}

        {dashboard?.recoverySession && !dashboard.isSessionActive && (
          <section className="surface recovery-card">
            <div>
              <h3>Interrupted Session Detected</h3>
              <p>Session started at {formatTime(dashboard.recoverySession.startedAt)} was not closed properly.</p>
            </div>
            <div className="button-row">
              <ActionButton onClick={handleResumeRecovered}>Resume Session</ActionButton>
              <ActionButton onClick={handleStopRecovered} tone="secondary">
                Stop Previous Session
              </ActionButton>
            </div>
          </section>
        )}

        <section className="metrics-grid">
          <div className="surface metric-card">
            <p>Elapsed</p>
            <strong>{formatMs(dashboard?.elapsedMs ?? 0)}</strong>
          </div>
          <div className="surface metric-card">
            <p>Tracked (selected day)</p>
            <strong>{formatMs(report.totalTrackedMs)}</strong>
          </div>
          <div className="surface metric-card">
            <p>Active / Idle</p>
            <strong>
              {formatMs(report.activeMs)} / {formatMs(report.idleMs)}
            </strong>
          </div>
          <div className="surface metric-card">
            <p>Screenshots</p>
            <strong>{report.screenshotCount}</strong>
          </div>
        </section>

        <div className="split-layout">
          <SectionCard
            title="Session Controls"
            subtitle="Start and stop tracking manually, and open the screenshots folder."
            actions={
              <div className="button-row compact">
                <ActionButton
                  onClick={handleStartWorkday}
                  disabled={Boolean(dashboard?.isSessionActive || dashboard?.recoverySession)}
                >
                  Start Workday
                </ActionButton>
                <ActionButton onClick={handleStopWorkday} disabled={!dashboard?.isSessionActive} tone="secondary">
                  Stop Workday
                </ActionButton>
              </div>
            }
          >
            <div className="content-stack">
              <dl className="kv-grid">
                <dt>Status</dt>
                <dd>{statusValue}</dd>
                <dt>Current Active Window</dt>
                <dd>{currentWindowText}</dd>
                <dt>Local Data Path</dt>
                <dd className="mono">{dashboard?.dataPath ?? '-'}</dd>
              </dl>
              <ActionButton onClick={handleOpenFolder} tone="ghost">
                Open Today Screenshots Folder
              </ActionButton>
            </div>
          </SectionCard>

          <SectionCard
            title="Pomodoro"
            subtitle="Built-in focus timer with work and break cycles."
            actions={
              <div className="button-row compact">
                <ActionButton onClick={pomodoroStart} disabled={pomodoro.isRunning}>
                  Start
                </ActionButton>
                <ActionButton onClick={pomodoroPause} disabled={!pomodoro.isRunning} tone="secondary">
                  Pause
                </ActionButton>
                <ActionButton onClick={pomodoroReset} tone="ghost">
                  Reset
                </ActionButton>
              </div>
            }
          >
            <dl className="kv-grid">
              <dt>Mode</dt>
              <dd>{modeLabel(pomodoro.mode)}</dd>
              <dt>Remaining</dt>
              <dd>{formatSeconds(pomodoro.remainingSeconds)}</dd>
              <dt>Completed Work Cycles</dt>
              <dd>{pomodoro.completedWorkCycles}</dd>
            </dl>
          </SectionCard>
        </div>

        <SectionCard
          title="Daily Report"
          subtitle="Time analytics by app, domain, and activity blocks for the selected day."
          actions={
            <label className="field-inline">
              <span>Date</span>
              <input
                className="input-field"
                type="date"
                value={selectedDate}
                onChange={(event) => setSelectedDate(event.target.value)}
              />
            </label>
          }
        >
          <div className="content-stack">
            <dl className="kv-grid">
              <dt>Total tracked time</dt>
              <dd>{formatMs(report.totalTrackedMs)}</dd>
              <dt>Active time</dt>
              <dd>{formatMs(report.activeMs)}</dd>
              <dt>Idle time</dt>
              <dd>{formatMs(report.idleMs)}</dd>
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
              <article className="surface inset-card">
                <h3>Top Applications</h3>
                <ul className="stack-list">
                  {report.topApplications.map((item) => (
                    <li key={`app-${item.name}`}>
                      <span>{item.name}</span>
                      <strong>{formatMs(item.durationMs)}</strong>
                    </li>
                  ))}
                  {report.topApplications.length === 0 && <li className="empty-item">No application data</li>}
                </ul>
              </article>
              <article className="surface inset-card">
                <h3>Top Browser Domains</h3>
                <ul className="stack-list">
                  {report.topDomains.map((item) => (
                    <li key={`domain-${item.name}`}>
                      <span>{item.name}</span>
                      <strong>{formatMs(item.durationMs)}</strong>
                    </li>
                  ))}
                  {report.topDomains.length === 0 && <li className="empty-item">No domain data</li>}
                </ul>
              </article>
            </div>

            <div>
              <h3>Activity Blocks</h3>
              <div className="table-wrap">
                <table className="data-table">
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
                        <td colSpan={5} className="empty-row">
                          No activity samples for this date.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <p className="small-note">
              Browser URL/domain detection is best-effort on macOS and may be partial without permissions.
            </p>
          </div>
        </SectionCard>

        <SectionCard
          title="Reflection Notes"
          subtitle="A simple structure to rethink your day and capture patterns."
          actions={
            <div className="button-row compact">
              <ActionButton onClick={saveReflection}>Save Reflection</ActionButton>
              <ActionButton onClick={addChecklistItem} tone="secondary">
                Add Checklist Point
              </ActionButton>
            </div>
          }
        >
          <div className="content-stack">
            <div className="reflection-questions">
              {reflection.questions.map((question) => (
                <label key={question.id} className="reflection-question">
                  <span>{question.prompt}</span>
                  <textarea
                    className="textarea-field"
                    value={question.answer}
                    onChange={(event) => updateQuestionAnswer(question.id, event.target.value)}
                    rows={3}
                  />
                </label>
              ))}
            </div>

            {reflectionSavedAt && (
              <p className="small-note">Saved at {new Date(reflectionSavedAt).toLocaleTimeString()}.</p>
            )}

            <div>
              <h3>Checklist Table</h3>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Done</th>
                      <th>Point</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reflection.checklist.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <input
                            className="checkbox-field"
                            type="checkbox"
                            checked={item.checked}
                            onChange={(event) => updateChecklistItem(item.id, { checked: event.target.checked })}
                          />
                        </td>
                        <td>
                          <input
                            className="input-field"
                            type="text"
                            value={item.text}
                            placeholder="Write your checklist point..."
                            onChange={(event) => updateChecklistItem(item.id, { text: event.target.value })}
                          />
                        </td>
                        <td>
                          <ActionButton tone="danger" onClick={() => removeChecklistItem(item.id)}>
                            Delete
                          </ActionButton>
                        </td>
                      </tr>
                    ))}
                    {reflection.checklist.length === 0 && (
                      <tr>
                        <td colSpan={3} className="empty-row">
                          No checklist points yet. Click “Add Checklist Point”.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </SectionCard>
      </div>
    </main>
  );
}
