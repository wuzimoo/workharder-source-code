import { contextBridge, ipcRenderer } from 'electron';
import { IPC_CHANNELS } from '../shared/ipc';
import type { TrackerAPI } from '../shared/types';

const trackerApi: TrackerAPI = {
  getDashboardState: () => ipcRenderer.invoke(IPC_CHANNELS.GET_DASHBOARD_STATE),
  startWorkday: () => ipcRenderer.invoke(IPC_CHANNELS.START_WORKDAY),
  stopWorkday: () => ipcRenderer.invoke(IPC_CHANNELS.STOP_WORKDAY),
  resumeRecoveredSession: () => ipcRenderer.invoke(IPC_CHANNELS.RESUME_RECOVERED_SESSION),
  stopRecoveredSession: () => ipcRenderer.invoke(IPC_CHANNELS.STOP_RECOVERED_SESSION),
  getDailyReport: (date) => ipcRenderer.invoke(IPC_CHANNELS.GET_DAILY_REPORT, date),
  getDailyReflection: (date) => ipcRenderer.invoke(IPC_CHANNELS.GET_DAILY_REFLECTION, date),
  saveDailyReflection: (reflection) => ipcRenderer.invoke(IPC_CHANNELS.SAVE_DAILY_REFLECTION, reflection),
  openTodayScreenshotsFolder: () => ipcRenderer.invoke(IPC_CHANNELS.OPEN_TODAY_SCREENSHOTS),
  getPomodoroState: () => ipcRenderer.invoke(IPC_CHANNELS.GET_POMODORO_STATE),
  pomodoroStart: () => ipcRenderer.invoke(IPC_CHANNELS.POMODORO_START),
  pomodoroPause: () => ipcRenderer.invoke(IPC_CHANNELS.POMODORO_PAUSE),
  pomodoroReset: () => ipcRenderer.invoke(IPC_CHANNELS.POMODORO_RESET)
};

contextBridge.exposeInMainWorld('trackerApi', trackerApi);
