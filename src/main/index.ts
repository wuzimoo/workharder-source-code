import { join } from 'node:path';
import { app, BrowserWindow, ipcMain } from 'electron';
import { IPC_CHANNELS } from '../shared/ipc';
import type { DailyReflection } from '../shared/types';
import { getLocalDateString } from './services/date';
import { AppController } from './services/app-controller';
import { Logger } from './services/logger';
import { resolveAppPaths } from './services/paths';
import { createStore } from './services/storage';

let mainWindow: BrowserWindow | null = null;
let controller: AppController | null = null;
let logger: Logger | null = null;
let shuttingDown = false;

function getController(): AppController {
  if (!controller) {
    throw new Error('App is not ready yet.');
  }
  return controller;
}

function createMainWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 840,
    minWidth: 980,
    minHeight: 720,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  const rendererUrl = process.env.ELECTRON_RENDERER_URL;
  if (rendererUrl) {
    void mainWindow.loadURL(rendererUrl);
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerIpcHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.GET_DASHBOARD_STATE, async () => getController().getDashboardState());
  ipcMain.handle(IPC_CHANNELS.START_WORKDAY, async () => getController().startWorkday());
  ipcMain.handle(IPC_CHANNELS.STOP_WORKDAY, async () => getController().stopWorkday());
  ipcMain.handle(IPC_CHANNELS.RESUME_RECOVERED_SESSION, async () => getController().resumeRecoveredSession());
  ipcMain.handle(IPC_CHANNELS.STOP_RECOVERED_SESSION, async () => getController().stopRecoveredSession());
  ipcMain.handle(IPC_CHANNELS.GET_DAILY_REPORT, async (_event, dateInput: string) => {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(dateInput) ? dateInput : getLocalDateString();
    return getController().getDailyReport(date);
  });
  ipcMain.handle(IPC_CHANNELS.GET_DAILY_REFLECTION, async (_event, dateInput: string) => {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(dateInput) ? dateInput : getLocalDateString();
    return getController().getDailyReflection(date);
  });
  ipcMain.handle(IPC_CHANNELS.SAVE_DAILY_REFLECTION, async (_event, reflectionInput: DailyReflection) => {
    return getController().saveDailyReflection(reflectionInput);
  });
  ipcMain.handle(IPC_CHANNELS.OPEN_TODAY_SCREENSHOTS, async () => getController().openTodayScreenshotsFolder());
  ipcMain.handle(IPC_CHANNELS.GET_POMODORO_STATE, async () => getController().getPomodoroState());
  ipcMain.handle(IPC_CHANNELS.POMODORO_START, async () => getController().pomodoroStart());
  ipcMain.handle(IPC_CHANNELS.POMODORO_PAUSE, async () => getController().pomodoroPause());
  ipcMain.handle(IPC_CHANNELS.POMODORO_RESET, async () => getController().pomodoroReset());
}

async function bootstrap(): Promise<void> {
  const paths = resolveAppPaths(app.getPath('userData'));
  logger = new Logger(paths.logFilePath);
  logger.info('Launching WorkHarder Local Tracker');

  const store = await createStore(paths, logger);
  controller = new AppController(store, paths, logger);

  await controller.initialize();
  registerIpcHandlers();
  createMainWindow();
}

app.whenReady().then(() => {
  void bootstrap().catch((error) => {
    console.error('Failed to bootstrap app', error);
    app.quit();
  });
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createMainWindow();
  }
});

app.on('window-all-closed', () => {
  app.quit();
});

app.on('before-quit', (event) => {
  if (shuttingDown) {
    return;
  }

  event.preventDefault();
  shuttingDown = true;

  void (async () => {
    try {
      if (controller) {
        await controller.shutdown();
      }
    } catch (error) {
      logger?.error('Shutdown failed', error);
    } finally {
      app.quit();
    }
  })();
});
