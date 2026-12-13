import { contextBridge, ipcRenderer } from 'electron';
import type { ElectronBridgeAPI, StudyWorkspaceState, ThemeMode } from '../src/types/domain';

const api: ElectronBridgeAPI = {
  isDesktop: true,
  platform: process.platform,
  loadWorkspace: () => ipcRenderer.invoke('workspace:load'),
  saveWorkspace: (state: StudyWorkspaceState) => ipcRenderer.invoke('workspace:save', state),
  saveAsset: (assetId: string, dataUrl: string) =>
    ipcRenderer.invoke('asset:save', assetId, dataUrl),
  loadAsset: (assetId: string) => ipcRenderer.invoke('asset:load', assetId),
  deleteAsset: (assetId: string) => ipcRenderer.invoke('asset:delete', assetId),
  openImportDialog: () => ipcRenderer.invoke('dialog:openFiles'),
  savePngDialog: (defaultName: string, dataUrl: string) =>
    ipcRenderer.invoke('dialog:savePng', defaultName, dataUrl),
  setThemeOverlay: (theme: ThemeMode) => ipcRenderer.invoke('theme:setOverlay', theme),
  notify: (title: string, body: string) => ipcRenderer.invoke('notify:show', title, body),
  getUserDataPath: () => ipcRenderer.invoke('app:getUserDataPath'),
  openUserDataFolder: () => ipcRenderer.invoke('app:openUserDataFolder'),
};

contextBridge.exposeInMainWorld('electronAPI', api);
