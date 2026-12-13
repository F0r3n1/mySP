import type { StudyWorkspaceState } from '../types/domain';

const STORAGE_KEY = 'atelier-study-workspace-v1';
const DB_NAME = 'atelier-study-assets';
const STORE_NAME = 'assets';

const assetMemoryCache = new Map<string, string>();

function openAssetDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadWorkspaceState(): Promise<StudyWorkspaceState | null> {
  if (window.electronAPI) {
    try {
      return await window.electronAPI.loadWorkspace();
    } catch {
      return null;
    }
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as StudyWorkspaceState;
  } catch {
    return null;
  }
}

export async function saveWorkspaceState(state: StudyWorkspaceState): Promise<void> {
  // Strip inline large dataUrl copies when assetId is persisted separately
  const sanitizedState: StudyWorkspaceState = {
    ...state,
    boards: state.boards.map((board) => ({
      ...board,
      elements: board.elements.map((el) => {
        if ((el.type === 'pdf-page' || el.type === 'image') && el.assetId && el.dataUrl) {
          assetMemoryCache.set(el.assetId, el.dataUrl);
          return { ...el, dataUrl: undefined };
        }
        return el;
      }),
    })),
  };

  if (window.electronAPI) {
    await window.electronAPI.saveWorkspace(sanitizedState);
    return;
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitizedState));
  } catch {
    // Ignore quota errors in constrained browser environments
  }
}

export async function saveBoardAsset(assetId: string, dataUrl: string): Promise<void> {
  assetMemoryCache.set(assetId, dataUrl);
  if (window.electronAPI) {
    await window.electronAPI.saveAsset(assetId, dataUrl);
    return;
  }
  const db = await openAssetDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(dataUrl, assetId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function loadBoardAsset(assetId: string): Promise<string | null> {
  const cached = assetMemoryCache.get(assetId);
  if (cached) return cached;

  if (window.electronAPI) {
    const data = await window.electronAPI.loadAsset(assetId);
    if (data) assetMemoryCache.set(assetId, data);
    return data;
  }

  const db = await openAssetDb();
  if (!db) return null;
  return new Promise<string | null>((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(assetId);
    req.onsuccess = () => {
      const value = typeof req.result === 'string' ? req.result : null;
      if (value) assetMemoryCache.set(assetId, value);
      resolve(value);
    };
    req.onerror = () => resolve(null);
  });
}

export async function deleteBoardAsset(assetId: string): Promise<void> {
  assetMemoryCache.delete(assetId);
  if (window.electronAPI) {
    await window.electronAPI.deleteAsset(assetId);
    return;
  }
  const db = await openAssetDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(assetId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}
