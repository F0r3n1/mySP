export type ThemeMode = 'light' | 'dark';

export type TabId =
  | 'dashboard'
  | 'calendar'
  | 'focus'
  | 'anki'
  | 'tracker'
  | 'notes'
  | 'board';

export interface Subject {
  id: string;
  name: string;
  shortCode: string;
  color: string;
  teacher?: string;
  room?: string;
  goalHoursPerWeek: number;
  createdAt: string;
}

export type TaskStatus = 'todo' | 'in_progress' | 'done';
export type TaskPriority = 'low' | 'medium' | 'high';

export interface SubtaskItem {
  id: string;
  title: string;
  done: boolean;
}

export interface TaskItem {
  id: string;
  title: string;
  description?: string;
  subjectId: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate?: string; // YYYY-MM-DD
  dueTime?: string; // HH:mm
  subtasks: SubtaskItem[];
  createdAt: string;
  completedAt?: string;
}

export type CalendarEventKind = 'class' | 'study' | 'exam' | 'personal';

export interface CalendarEvent {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  subjectId?: string;
  kind: CalendarEventKind;
  location?: string;
  notes?: string;
}

export type FocusMode = 'pomodoro' | 'deep' | 'short_break' | 'long_break';
export type AmbientTrack = 'none' | 'rain' | 'brown' | 'lofi';

export interface FocusSession {
  id: string;
  subjectId?: string;
  mode: FocusMode;
  durationMinutes: number;
  startedAt: string;
  completedAt: string;
  note?: string;
}

export type AnkiRating = 'again' | 'hard' | 'good' | 'easy';

export interface AnkiDeck {
  id: string;
  title: string;
  subjectId?: string;
  description?: string;
  createdAt: string;
}

export interface AnkiCard {
  id: string;
  deckId: string;
  front: string;
  back: string;
  hint?: string;
  tags: string[];
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  lapses: number;
  dueAt: string;
  lastReviewedAt?: string;
  createdAt: string;
}

export type NoteTemplate = 'free' | 'cornell' | 'formula';

export interface StudyNote {
  id: string;
  title: string;
  subjectId?: string;
  template: NoteTemplate;
  content: string;
  cueColumn?: string;
  summary?: string;
  tags: string[];
  pinned: boolean;
  updatedAt: string;
  createdAt: string;
}

export type BoardBackground =
  | 'blank'
  | 'dots'
  | 'grid'
  | 'ruled'
  | 'isometric'
  | 'cornell';

export type BoardTool =
  | 'select'
  | 'pan'
  | 'pen'
  | 'highlighter'
  | 'eraser'
  | 'line'
  | 'arrow'
  | 'rect'
  | 'circle'
  | 'shape3d'
  | 'sticky'
  | 'text';

export type Shape3DKind =
  | 'cube'
  | 'pyramid'
  | 'prism'
  | 'cylinder'
  | 'cone'
  | 'sphere'
  | 'octahedron';

export interface BoardPoint {
  x: number;
  y: number;
  pressure?: number;
}

export interface BoundingBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

interface BoardElementBase {
  id: string;
  zIndex: number;
  locked?: boolean;
}

export interface BoardStrokeElement extends BoardElementBase {
  type: 'stroke';
  tool: 'pen' | 'highlighter';
  points: BoardPoint[];
  color: string;
  width: number;
  opacity: number;
  bbox: BoundingBox;
}

export interface BoardLineElement extends BoardElementBase {
  type: 'line' | 'arrow';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  strokeColor: string;
  strokeWidth: number;
}

export interface BoardBoxShapeElement extends BoardElementBase {
  type: 'rect' | 'circle';
  x: number;
  y: number;
  width: number;
  height: number;
  strokeColor: string;
  fillColor: string;
  strokeWidth: number;
}

export interface BoardShape3DElement extends BoardElementBase {
  type: 'shape3d';
  kind: Shape3DKind;
  x: number;
  y: number;
  width: number;
  height: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  strokeColor: string;
  fillColor: string;
  wireframeOnly: boolean;
  showHiddenEdges: boolean;
}

export interface BoardStickyElement extends BoardElementBase {
  type: 'sticky';
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  color: string;
}

export interface BoardTextElement extends BoardElementBase {
  type: 'text';
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  fontSize: number;
  color: string;
}

export interface BoardMediaElement extends BoardElementBase {
  type: 'pdf-page' | 'image';
  x: number;
  y: number;
  width: number;
  height: number;
  assetId: string;
  dataUrl?: string;
  fileName: string;
  pageNumber?: number;
  totalPages?: number;
}

export interface BoardDocCardElement extends BoardElementBase {
  type: 'doc-card';
  x: number;
  y: number;
  width: number;
  height: number;
  title: string;
  content: string;
  fileName?: string;
}

export type BoardElement =
  | BoardStrokeElement
  | BoardLineElement
  | BoardBoxShapeElement
  | BoardShape3DElement
  | BoardStickyElement
  | BoardTextElement
  | BoardMediaElement
  | BoardDocCardElement;

export interface BoardViewport {
  x: number;
  y: number;
  zoom: number;
}

export interface StudyBoard {
  id: string;
  title: string;
  subjectId?: string;
  background: BoardBackground;
  snapToGrid: boolean;
  viewport: BoardViewport;
  elements: BoardElement[];
  updatedAt: string;
  createdAt: string;
}

export interface AppSettings {
  theme: ThemeMode;
  pomodoroMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  soundEnabled: boolean;
  ambientTrack: AmbientTrack;
  ambientVolume: number;
}

export interface StudyWorkspaceState {
  version: 1;
  settings: AppSettings;
  subjects: Subject[];
  tasks: TaskItem[];
  events: CalendarEvent[];
  focusSessions: FocusSession[];
  decks: AnkiDeck[];
  cards: AnkiCard[];
  notes: StudyNote[];
  boards: StudyBoard[];
  activeBoardId: string;
}

export interface ImportedFilePayload {
  name: string;
  mimeType: string;
  bytes: Uint8Array;
}

export interface ElectronBridgeAPI {
  isDesktop: true;
  platform: string;
  loadWorkspace: () => Promise<StudyWorkspaceState | null>;
  saveWorkspace: (state: StudyWorkspaceState) => Promise<void>;
  saveAsset: (assetId: string, dataUrl: string) => Promise<void>;
  loadAsset: (assetId: string) => Promise<string | null>;
  deleteAsset: (assetId: string) => Promise<void>;
  openImportDialog: () => Promise<ImportedFilePayload[]>;
  savePngDialog: (defaultName: string, dataUrl: string) => Promise<boolean>;
  setThemeOverlay: (theme: ThemeMode) => Promise<void>;
  notify: (title: string, body: string) => Promise<void>;
  getUserDataPath?: () => Promise<string>;
  openUserDataFolder?: () => Promise<void>;
}

declare global {
  interface Window {
    electronAPI?: ElectronBridgeAPI;
  }
}
