export const IPC_CHANNELS = {
  GET_DASHBOARD_STATE: 'tracker:get-dashboard-state',
  START_WORKDAY: 'tracker:start-workday',
  STOP_WORKDAY: 'tracker:stop-workday',
  RESUME_RECOVERED_SESSION: 'tracker:resume-recovered-session',
  STOP_RECOVERED_SESSION: 'tracker:stop-recovered-session',
  GET_DAILY_REPORT: 'tracker:get-daily-report',
  GET_DAILY_REFLECTION: 'tracker:get-daily-reflection',
  SAVE_DAILY_REFLECTION: 'tracker:save-daily-reflection',
  OPEN_TODAY_SCREENSHOTS: 'tracker:open-today-screenshots',
  GET_POMODORO_STATE: 'tracker:get-pomodoro-state',
  POMODORO_START: 'tracker:pomodoro-start',
  POMODORO_PAUSE: 'tracker:pomodoro-pause',
  POMODORO_RESET: 'tracker:pomodoro-reset'
} as const;
