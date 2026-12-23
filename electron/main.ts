import { app, BrowserWindow, dialog, ipcMain, Menu, Notification, shell } from 'electron';
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import type { StudyWorkspaceState, ThemeMode } from '../src/types/domain';

let mainWindow: BrowserWindow | null = null;

function getDataPaths() {
  const userData = app.getPath('userData');
  const workspaceFile = join(userData, 'atelier-workspace.json');
  const assetsDir = join(userData, 'board-assets');
  mkdirSync(assetsDir, { recursive: true });
  return { userData, workspaceFile, assetsDir };
}

function sanitizeAssetId(assetId: string): string {
  return assetId.replace(/[^a-zA-Z0-9_-]/g, '_');
}

function getOverlayColors(theme: ThemeMode) {
  return theme === 'dark'
    ? { color: '#00000000', symbolColor: '#ECECEF' }
    : { color: '#00000000', symbolColor: '#2A241E' };
}

function createWindow() {
  const isDev = !app.isPackaged && process.env.NODE_ENV !== 'production';
  const preloadPath = join(__dirname, 'preload.cjs');

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1080,
    minHeight: 700,
    backgroundColor: '#F5EFE6',
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#00000000',
      symbolColor: '#2A241E',
      height: 38,
    },
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.setMenuBarVisibility(false);

  if (isDev && process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else if (!app.isPackaged && !existsSync(join(__dirname, '../dist/index.html'))) {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    mainWindow.loadFile(join(__dirname, '../dist/index.html'));
  }
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);

  ipcMain.handle('workspace:load', () => {
    const { workspaceFile } = getDataPaths();
    if (!existsSync(workspaceFile)) return null;
    try {
      const raw = readFileSync(workspaceFile, 'utf-8');
      return JSON.parse(raw) as StudyWorkspaceState;
    } catch {
      return null;
    }
  });

  ipcMain.handle('workspace:save', (_event, state: StudyWorkspaceState) => {
    const { workspaceFile } = getDataPaths();
    const tmpFile = `${workspaceFile}.tmp`;
    writeFileSync(tmpFile, JSON.stringify(state), 'utf-8');
    renameSync(tmpFile, workspaceFile);
  });

  ipcMain.handle('asset:save', (_event, assetId: string, dataUrl: string) => {
    const { assetsDir } = getDataPaths();
    const filePath = join(assetsDir, `${sanitizeAssetId(assetId)}.txt`);
    writeFileSync(filePath, dataUrl, 'utf-8');
  });

  ipcMain.handle('asset:load', (_event, assetId: string) => {
    const { assetsDir } = getDataPaths();
    const filePath = join(assetsDir, `${sanitizeAssetId(assetId)}.txt`);
    if (!existsSync(filePath)) return null;
    return readFileSync(filePath, 'utf-8');
  });

  ipcMain.handle('asset:delete', (_event, assetId: string) => {
    const { assetsDir } = getDataPaths();
    const filePath = join(assetsDir, `${sanitizeAssetId(assetId)}.txt`);
    if (existsSync(filePath)) unlinkSync(filePath);
  });

  ipcMain.handle('dialog:openFiles', async () => {
    if (!mainWindow) return [];
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Импорт PDF, изображений или конспектов на доску',
      properties: ['openFile', 'multiSelections'],
      filters: [
        {
          name: 'Учебные файлы',
          extensions: ['pdf', 'png', 'jpg', 'jpeg', 'webp', 'svg', 'md', 'txt'],
        },
      ],
    });
    if (result.canceled) return [];

    const mimeMap: Record<string, string> = {
      '.pdf': 'application/pdf',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.webp': 'image/webp',
      '.svg': 'image/svg+xml',
      '.md': 'text/markdown',
      '.txt': 'text/plain',
    };

    return result.filePaths.map((filePath) => {
      const ext = extname(filePath).toLowerCase();
      const buffer = readFileSync(filePath);
      return {
        name: filePath.split(/[\\/]/).pop() ?? 'file',
        mimeType: mimeMap[ext] ?? 'application/octet-stream',
        bytes: new Uint8Array(buffer),
      };
    });
  });

  ipcMain.handle('dialog:savePng', async (_event, defaultName: string, dataUrl: string) => {
    if (!mainWindow) return false;
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Сохранить доску как изображение',
      defaultPath: defaultName.endsWith('.png') ? defaultName : `${defaultName}.png`,
      filters: [{ name: 'PNG Image', extensions: ['png'] }],
    });
    if (result.canceled || !result.filePath) return false;
    const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
    writeFileSync(result.filePath, Buffer.from(base64, 'base64'));
    return true;
  });

  ipcMain.handle('theme:setOverlay', (_event, theme: ThemeMode) => {
    if (!mainWindow) return;
    if (typeof mainWindow.setTitleBarOverlay === 'function') {
      mainWindow.setTitleBarOverlay(getOverlayColors(theme));
    }
    mainWindow.setBackgroundColor(theme === 'dark' ? '#161719' : '#F5EFE6');
  });

  ipcMain.handle('notify:show', (_event, title: string, body: string) => {
    if (Notification.isSupported()) {
      new Notification({ title, body }).show();
    }
  });

  ipcMain.handle('app:getUserDataPath', () => {
    const { userData } = getDataPaths();
    return userData;
  });

  ipcMain.handle('app:openUserDataFolder', async () => {
    const { userData } = getDataPaths();
    await shell.openPath(userData);
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
