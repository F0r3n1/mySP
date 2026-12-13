import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { createDemoWorkspaceState, createSeedWorkspaceState } from '../data/seedData';
import { loadWorkspaceState, saveWorkspaceState } from '../services/storage';
import type {
  AnkiCard,
  AnkiDeck,
  AppSettings,
  BoardBackground,
  CalendarEvent,
  FocusSession,
  StudyBoard,
  StudyNote,
  StudyWorkspaceState,
  Subject,
  TabId,
  TaskItem,
  ThemeMode,
} from '../types/domain';

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

export type WorkspaceSaveStatus = 'idle' | 'saving' | 'saved';

export interface WorkspaceSaveMeta {
  saveStatus: WorkspaceSaveStatus;
  lastSavedAt: string | null;
}

export interface WorkspaceContextValue {
  state: StudyWorkspaceState;
  isReady: boolean;
  activeTab: TabId;
  setActiveTab: (tab: TabId) => void;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  updateSettings: (patch: Partial<AppSettings>) => void;
  addSubject: (subject: Omit<Subject, 'id' | 'createdAt'>) => Subject;
  updateSubject: (id: string, patch: Partial<Subject>) => void;
  deleteSubject: (id: string) => void;
  addTask: (task: Omit<TaskItem, 'id' | 'createdAt'>) => TaskItem;
  updateTask: (id: string, patch: Partial<TaskItem>) => void;
  deleteTask: (id: string) => void;
  addEvent: (event: Omit<CalendarEvent, 'id'>) => CalendarEvent;
  updateEvent: (id: string, patch: Partial<CalendarEvent>) => void;
  deleteEvent: (id: string) => void;
  logFocusSession: (session: Omit<FocusSession, 'id'>) => FocusSession;
  addDeck: (deck: Omit<AnkiDeck, 'id' | 'createdAt'>) => AnkiDeck;
  deleteDeck: (id: string) => void;
  addCard: (
    card: Omit<
      AnkiCard,
      'id' | 'createdAt' | 'easeFactor' | 'intervalDays' | 'repetitions' | 'lapses' | 'dueAt'
    >
  ) => AnkiCard;
  updateCard: (id: string, patch: Partial<AnkiCard>) => void;
  deleteCard: (id: string) => void;
  addNote: (note: Omit<StudyNote, 'id' | 'createdAt' | 'updatedAt'>) => StudyNote;
  updateNote: (id: string, patch: Partial<StudyNote>) => void;
  deleteNote: (id: string) => void;
  sendNoteToBoard: (noteId: string) => void;
  setActiveBoard: (boardId: string) => void;
  createBoard: (title: string, background?: BoardBackground, subjectId?: string) => StudyBoard;
  updateBoard: (boardId: string, updater: (board: StudyBoard) => StudyBoard) => void;
  renameBoard: (boardId: string, title: string) => void;
  duplicateBoard: (boardId: string) => StudyBoard | null;
  deleteBoard: (boardId: string) => void;
  clearAllData: () => void;
  loadDemoData: () => void;
  importWorkspaceData: (nextState: StudyWorkspaceState) => void;
  resetToDemoData: () => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

interface SaveMetaStore {
  getSnapshot: () => WorkspaceSaveMeta;
  subscribe: (listener: () => void) => () => void;
  update: (next: WorkspaceSaveMeta) => void;
}

function createSaveMetaStore(): SaveMetaStore {
  let snapshot: WorkspaceSaveMeta = { saveStatus: 'idle', lastSavedAt: null };
  const listeners = new Set<() => void>();
  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    update: (next) => {
      snapshot = next;
      listeners.forEach((l) => l());
    },
  };
}

const SaveMetaContext = createContext<SaveMetaStore | null>(null);

export function useWorkspaceSaveMeta(): WorkspaceSaveMeta {
  const store = useContext(SaveMetaContext);
  const fallbackSnapshot: WorkspaceSaveMeta = { saveStatus: 'idle', lastSavedAt: null };
  return useSyncExternalStore(
    store ? store.subscribe : () => () => {},
    store ? store.getSnapshot : () => fallbackSnapshot,
    store ? store.getSnapshot : () => fallbackSnapshot
  );
}

function normalizeWorkspaceState(raw: StudyWorkspaceState): StudyWorkspaceState {
  const fallback = createSeedWorkspaceState();
  const settings: AppSettings = {
    ...fallback.settings,
    ...(raw.settings ?? {}),
    theme: raw.settings?.theme === 'dark' ? 'dark' : 'light',
  };
  const boards =
    Array.isArray(raw.boards) && raw.boards.length > 0 ? raw.boards : fallback.boards;
  const activeBoardId = boards.some((b) => b.id === raw.activeBoardId)
    ? raw.activeBoardId
    : boards[0].id;

  return {
    version: 1,
    settings,
    subjects: Array.isArray(raw.subjects) ? raw.subjects : [],
    tasks: Array.isArray(raw.tasks) ? raw.tasks : [],
    events: Array.isArray(raw.events) ? raw.events : [],
    focusSessions: Array.isArray(raw.focusSessions) ? raw.focusSessions : [],
    decks: Array.isArray(raw.decks) ? raw.decks : [],
    cards: Array.isArray(raw.cards) ? raw.cards : [],
    notes: Array.isArray(raw.notes) ? raw.notes : [],
    boards,
    activeBoardId,
  };
}

export const WorkspaceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<StudyWorkspaceState>(() => createSeedWorkspaceState());
  const [isReady, setIsReady] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>('dashboard');
  const saveMetaStoreRef = useRef<SaveMetaStore | null>(null);
  if (!saveMetaStoreRef.current) {
    saveMetaStoreRef.current = createSaveMetaStore();
  }
  const stateRef = useRef(state);
  stateRef.current = state;
  const saveTimeoutRef = useRef<number | null>(null);
  const hasHydratedRef = useRef(false);
  const immediateSaveRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadWorkspaceState().then((loaded) => {
      if (cancelled) return;
      if (loaded && loaded.version === 1) {
        setState(normalizeWorkspaceState(loaded));
        saveMetaStoreRef.current?.update({ saveStatus: 'saved', lastSavedAt: null });
      }
      hasHydratedRef.current = true;
      setIsReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', state.settings.theme);
    window.electronAPI?.setThemeOverlay(state.settings.theme);
  }, [state.settings.theme]);

  useEffect(() => {
    if (!hasHydratedRef.current) return;
    if (saveTimeoutRef.current !== null) {
      window.clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = null;
    }

    const runSave = () => {
      const prevMeta = saveMetaStoreRef.current?.getSnapshot();
      saveMetaStoreRef.current?.update({
        saveStatus: 'saving',
        lastSavedAt: prevMeta?.lastSavedAt ?? null,
      });
      Promise.resolve(saveWorkspaceState(state))
        .then(() => {
          if (!mountedRef.current) return;
          saveMetaStoreRef.current?.update({
            saveStatus: 'saved',
            lastSavedAt: new Date().toISOString(),
          });
        })
        .catch(() => {
          if (!mountedRef.current) return;
          const cur = saveMetaStoreRef.current?.getSnapshot();
          saveMetaStoreRef.current?.update({
            saveStatus: 'idle',
            lastSavedAt: cur?.lastSavedAt ?? null,
          });
        });
    };

    if (immediateSaveRef.current) {
      immediateSaveRef.current = false;
      runSave();
      return;
    }

    saveTimeoutRef.current = window.setTimeout(runSave, 220);
    return () => {
      if (saveTimeoutRef.current !== null) {
        window.clearTimeout(saveTimeoutRef.current);
      }
    };
  }, [state]);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setState((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
  }, []);

  const setTheme = useCallback(
    (theme: ThemeMode) => {
      updateSettings({ theme });
    },
    [updateSettings]
  );

  const toggleTheme = useCallback(() => {
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        theme: prev.settings.theme === 'light' ? 'dark' : 'light',
      },
    }));
  }, []);

  const addSubject = useCallback((subject: Omit<Subject, 'id' | 'createdAt'>) => {
    const next: Subject = {
      ...subject,
      id: createId('subj'),
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({ ...prev, subjects: [...prev.subjects, next] }));
    return next;
  }, []);

  const updateSubject = useCallback((id: string, patch: Partial<Subject>) => {
    setState((prev) => ({
      ...prev,
      subjects: prev.subjects.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  }, []);

  const deleteSubject = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      subjects: prev.subjects.filter((s) => s.id !== id),
      tasks: prev.tasks.filter((t) => t.subjectId !== id),
    }));
  }, []);

  const addTask = useCallback((task: Omit<TaskItem, 'id' | 'createdAt'>) => {
    const next: TaskItem = {
      ...task,
      id: createId('task'),
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({ ...prev, tasks: [next, ...prev.tasks] }));
    return next;
  }, []);

  const updateTask = useCallback((id: string, patch: Partial<TaskItem>) => {
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => {
        if (t.id !== id) return t;
        const nextStatus = patch.status ?? t.status;
        const completedAt =
          nextStatus === 'done'
            ? patch.completedAt ?? t.completedAt ?? new Date().toISOString()
            : undefined;
        return { ...t, ...patch, completedAt };
      }),
    }));
  }, []);

  const deleteTask = useCallback((id: string) => {
    setState((prev) => ({ ...prev, tasks: prev.tasks.filter((t) => t.id !== id) }));
  }, []);

  const addEvent = useCallback((event: Omit<CalendarEvent, 'id'>) => {
    const next: CalendarEvent = { ...event, id: createId('evt') };
    setState((prev) => ({ ...prev, events: [...prev.events, next] }));
    return next;
  }, []);

  const updateEvent = useCallback((id: string, patch: Partial<CalendarEvent>) => {
    setState((prev) => ({
      ...prev,
      events: prev.events.map((e) => (e.id === id ? { ...e, ...patch } : e)),
    }));
  }, []);

  const deleteEvent = useCallback((id: string) => {
    setState((prev) => ({ ...prev, events: prev.events.filter((e) => e.id !== id) }));
  }, []);

  const logFocusSession = useCallback((session: Omit<FocusSession, 'id'>) => {
    const next: FocusSession = { ...session, id: createId('fs') };
    setState((prev) => ({ ...prev, focusSessions: [next, ...prev.focusSessions] }));
    return next;
  }, []);

  const addDeck = useCallback((deck: Omit<AnkiDeck, 'id' | 'createdAt'>) => {
    const next: AnkiDeck = {
      ...deck,
      id: createId('deck'),
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({ ...prev, decks: [...prev.decks, next] }));
    return next;
  }, []);

  const deleteDeck = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      decks: prev.decks.filter((d) => d.id !== id),
      cards: prev.cards.filter((c) => c.deckId !== id),
    }));
  }, []);

  const addCard = useCallback(
    (
      card: Omit<
        AnkiCard,
        'id' | 'createdAt' | 'easeFactor' | 'intervalDays' | 'repetitions' | 'lapses' | 'dueAt'
      >
    ) => {
      const nowIso = new Date().toISOString();
      const next: AnkiCard = {
        ...card,
        id: createId('card'),
        easeFactor: 2.5,
        intervalDays: 0,
        repetitions: 0,
        lapses: 0,
        dueAt: nowIso,
        createdAt: nowIso,
      };
      setState((prev) => ({ ...prev, cards: [next, ...prev.cards] }));
      return next;
    },
    []
  );

  const updateCard = useCallback((id: string, patch: Partial<AnkiCard>) => {
    setState((prev) => ({
      ...prev,
      cards: prev.cards.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));
  }, []);

  const deleteCard = useCallback((id: string) => {
    setState((prev) => ({ ...prev, cards: prev.cards.filter((c) => c.id !== id) }));
  }, []);

  const addNote = useCallback((note: Omit<StudyNote, 'id' | 'createdAt' | 'updatedAt'>) => {
    const nowIso = new Date().toISOString();
    const next: StudyNote = {
      ...note,
      id: createId('note'),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    setState((prev) => ({ ...prev, notes: [next, ...prev.notes] }));
    return next;
  }, []);

  const updateNote = useCallback((id: string, patch: Partial<StudyNote>) => {
    setState((prev) => ({
      ...prev,
      notes: prev.notes.map((n) =>
        n.id === id ? { ...n, ...patch, updatedAt: new Date().toISOString() } : n
      ),
    }));
  }, []);

  const deleteNote = useCallback((id: string) => {
    setState((prev) => ({ ...prev, notes: prev.notes.filter((n) => n.id !== id) }));
  }, []);

  const sendNoteToBoard = useCallback((noteId: string) => {
    setState((prev) => {
      const note = prev.notes.find((n) => n.id === noteId);
      if (!note) return prev;
      const targetId = prev.activeBoardId || prev.boards[0]?.id;
      const board = prev.boards.find((b) => b.id === targetId);
      if (!board) return prev;
      const maxZ = board.elements.reduce((acc, el) => Math.max(acc, el.zIndex), 0);
      const offset = (board.elements.length % 5) * 32;
      const nextEl = {
        id: createId('b-doc'),
        type: 'doc-card' as const,
        x: Math.round((-board.viewport.x + 140) / board.viewport.zoom) + offset,
        y: Math.round((-board.viewport.y + 120) / board.viewport.zoom) + offset,
        width: 340,
        height: 260,
        title: note.title,
        content: note.content,
        zIndex: maxZ + 1,
      };
      return {
        ...prev,
        boards: prev.boards.map((b) =>
          b.id === board.id
            ? { ...b, elements: [...b.elements, nextEl], updatedAt: new Date().toISOString() }
            : b
        ),
      };
    });
    setActiveTab('board');
  }, []);

  const setActiveBoard = useCallback((boardId: string) => {
    setState((prev) => ({ ...prev, activeBoardId: boardId }));
  }, []);

  const createBoard = useCallback(
    (title: string, background: BoardBackground = 'grid', subjectId?: string) => {
      const nowIso = new Date().toISOString();
      const board: StudyBoard = {
        id: createId('board'),
        title,
        subjectId,
        background,
        snapToGrid: false,
        viewport: { x: 80, y: 60, zoom: 1 },
        elements: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setState((prev) => ({
        ...prev,
        boards: [...prev.boards, board],
        activeBoardId: board.id,
      }));
      return board;
    },
    []
  );

  const updateBoard = useCallback((boardId: string, updater: (board: StudyBoard) => StudyBoard) => {
    setState((prev) => ({
      ...prev,
      boards: prev.boards.map((b) =>
        b.id === boardId ? { ...updater(b), updatedAt: new Date().toISOString() } : b
      ),
    }));
  }, []);

  const renameBoard = useCallback((boardId: string, title: string) => {
    const trimmed = title.trim();
    if (!trimmed) return;
    setState((prev) => ({
      ...prev,
      boards: prev.boards.map((b) =>
        b.id === boardId ? { ...b, title: trimmed, updatedAt: new Date().toISOString() } : b
      ),
    }));
  }, []);

  const duplicateBoard = useCallback((boardId: string): StudyBoard | null => {
    const source = stateRef.current.boards.find((b) => b.id === boardId);
    if (!source) return null;
    const nowIso = new Date().toISOString();
    const copy: StudyBoard = {
      ...source,
      id: createId('board'),
      title: `${source.title} (копия)`,
      viewport: { ...source.viewport },
      elements: source.elements.map((el) => ({
        ...el,
        id: createId('el'),
        ...(el.type === 'stroke'
          ? { points: el.points.map((pt) => ({ ...pt })), bbox: { ...el.bbox } }
          : {}),
      })),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    setState((prev) => {
      const idx = prev.boards.findIndex((b) => b.id === boardId);
      const nextBoards = [...prev.boards];
      if (idx >= 0) {
        nextBoards.splice(idx + 1, 0, copy);
      } else {
        nextBoards.push(copy);
      }
      return {
        ...prev,
        boards: nextBoards,
        activeBoardId: copy.id,
      };
    });
    return copy;
  }, []);

  const deleteBoard = useCallback((boardId: string) => {
    setState((prev) => {
      if (prev.boards.length <= 1) return prev;
      const remaining = prev.boards.filter((b) => b.id !== boardId);
      const nextActive =
        prev.activeBoardId === boardId ? remaining[0].id : prev.activeBoardId;
      return { ...prev, boards: remaining, activeBoardId: nextActive };
    });
  }, []);

  const clearAllData = useCallback(() => {
    immediateSaveRef.current = true;
    setState(createSeedWorkspaceState());
  }, []);

  const loadDemoData = useCallback(() => {
    immediateSaveRef.current = true;
    setState(createDemoWorkspaceState());
  }, []);

  const importWorkspaceData = useCallback((nextState: StudyWorkspaceState) => {
    immediateSaveRef.current = true;
    setState(normalizeWorkspaceState(nextState));
  }, []);

  const resetToDemoData = useCallback(() => {
    loadDemoData();
  }, [loadDemoData]);

  return (
    <SaveMetaContext.Provider value={saveMetaStoreRef.current}>
      <WorkspaceContext.Provider
        value={{
          state,
          isReady,
          activeTab,
          setActiveTab,
          setTheme,
          toggleTheme,
          updateSettings,
          addSubject,
          updateSubject,
          deleteSubject,
          addTask,
          updateTask,
          deleteTask,
          addEvent,
          updateEvent,
          deleteEvent,
          logFocusSession,
          addDeck,
          deleteDeck,
          addCard,
          updateCard,
          deleteCard,
          addNote,
          updateNote,
          deleteNote,
          sendNoteToBoard,
          setActiveBoard,
          createBoard,
          updateBoard,
          renameBoard,
          duplicateBoard,
          deleteBoard,
          clearAllData,
          loadDemoData,
          importWorkspaceData,
          resetToDemoData,
        }}
      >
        {children}
      </WorkspaceContext.Provider>
    </SaveMetaContext.Provider>
  );
};

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace must be used inside WorkspaceProvider');
  }
  return ctx;
}
