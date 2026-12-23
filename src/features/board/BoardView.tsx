import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Box,
  BringToFront,
  Check,
  Circle,
  Copy,
  Eraser,
  FileUp,
  Grid3X3,
  Hand,
  Highlighter,
  ImageDown,
  Layers,
  Lock,
  Magnet,
  Map as MapIcon,
  Maximize2,
  Minus,
  MousePointer2,
  Pencil,
  PenTool,
  Plus,
  Redo2,
  RotateCcw,
  SendToBack,
  Shapes,
  Sparkles,
  Square,
  StickyNote,
  Trash2,
  Type,
  Undo2,
  Unlock,
  X,
} from 'lucide-react';
import { GlassButton, GlassModal, usePointerSpecular } from '../../components/GlassUI';
import { createId, useWorkspace } from '../../context/WorkspaceContext';
import { loadBoardAsset } from '../../services/storage';
import type {
  BoardBackground,
  BoardBoxShapeElement,
  BoardDocCardElement,
  BoardElement,
  BoardLineElement,
  BoardPoint,
  BoardShape3DElement,
  BoardStickyElement,
  BoardStrokeElement,
  BoardTextElement,
  BoardTool,
  BoardViewport,
  Shape3DKind,
  StudyBoard,
} from '../../types/domain';
import './boardAnimations.css';
import {
  canRedo,
  canUndo,
  clampZoom,
  computeContentBoundingBox,
  computePointsBoundingBox,
  createHistoryState,
  drawSmoothStroke,
  findElementsInRect,
  findTopElementAt,
  fitViewportToElements,
  getElementBoundingBox,
  HistoryState,
  hitTestElement,
  isBoxVisible,
  normalizeBoxDimensions,
  pushHistory,
  redoHistory,
  screenToWorld,
  snapPoint,
  translateElement,
  undoHistory,
  worldToScreen,
  zoomAtPoint,
} from './boardMath';
import {
  ALL_BACKGROUNDS,
  BACKGROUND_LABELS,
  drawBoardBackground,
  drawBoardElement,
  drawSelectionChrome,
  exportBoardToPngDataUrl,
  getElementHandles,
  resolveBoardPalette,
} from './boardRenderer';
import { importFilesToBoard, ImportProgress } from './fileImporter';
import { ALL_SHAPE_3D_KINDS, SHAPE_3D_LABELS } from './geometry3d';

const INK_SWATCHES = [
  { label: 'Базовые чернила', value: '#2B241E' },
  { label: 'Терракота', value: '#946646' },
  { label: 'Грифельно-синий', value: '#58748A' },
  { label: 'Шалфейный', value: '#587A60' },
  { label: 'Охра', value: '#B38042' },
  { label: 'Кирпичный', value: '#B35A52' },
];

const STICKY_SWATCHES = [
  { label: 'Песочный', value: '#F3E3C3' },
  { label: 'Шалфей', value: '#E4ECE2' },
  { label: 'Дымчато-синий', value: '#DCE6EE' },
  { label: 'Пудровый', value: '#F4DDD8' },
];

const SHAPE_3D_PREVIEW_PATHS: Record<Shape3DKind, string> = {
  cube: 'M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3zm0 9l8-4.5M12 12v9M12 12L4 7.5',
  pyramid: 'M12 3l8 14-8 4-8-4 8-14zm0 0v18',
  prism: 'M12 3l7 5v8l-7 5-7-5V8l7-5zm-7 5h14',
  cylinder: 'M6 7c0-1.66 2.69-3 6-3s6 1.34 6 3v10c0 1.66-2.69 3-6 3s-6-1.34-6-3V7zm0 0c0 1.66 2.69 3 6 3s6-1.34 6-3',
  cone: 'M12 3l6.5 14c0 1.66-2.91 3-6.5 3s-6.5-1.34-6.5-3L12 3z',
  sphere: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 0c2.5 2.5 4 5.6 4 9s-1.5 6.5-4 9m-9-9h18',
  octahedron: 'M12 2l8 10-8 10-8-10 8-10zm-8 10h16M12 2v20',
};

type InteractionMode =
  | { type: 'idle' }
  | { type: 'pan'; startScreenX: number; startScreenY: number; startViewport: BoardViewport }
  | { type: 'draw-stroke'; tool: 'pen' | 'highlighter'; points: BoardPoint[] }
  | {
      type: 'draw-shape';
      tool: 'line' | 'arrow' | 'rect' | 'circle' | 'shape3d';
      startWorld: BoardPoint;
      currentWorld: BoardPoint;
    }
  | {
      type: 'erase';
      erasedIds: Set<string>;
      cursorWorld: BoardPoint;
    }
  | {
      type: 'drag-elements';
      startWorld: BoardPoint;
      baseElements: BoardElement[];
      selectedIds: Set<string>;
      moved: boolean;
    }
  | {
      type: 'marquee';
      startWorld: BoardPoint;
      currentWorld: BoardPoint;
    }
  | {
      type: 'resize-box';
      elementId: string;
      handle: 'nw' | 'ne' | 'se' | 'sw';
      startBox: { x: number; y: number; width: number; height: number };
      baseElements: BoardElement[];
    }
  | {
      type: 'resize-line';
      elementId: string;
      handle: 'p1' | 'p2';
      baseElements: BoardElement[];
    }
  | {
      type: 'orbit3d';
      elementId: string;
      startScreenX: number;
      startScreenY: number;
      startRotX: number;
      startRotY: number;
      baseElements: BoardElement[];
    };

interface EditingOverlayState {
  elementId: string;
  kind: 'sticky' | 'text';
  value: string;
}

function formatBoardUpdatedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'недавно';
  const diffMs = Date.now() - date.getTime();
  if (diffMs < 60_000) return 'только что';
  const now = new Date();
  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (isToday) {
    return `сегодня, ${date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`;
  }
  return date.toLocaleString('ru-RU', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const BoardView: React.FC = () => {
  const {
    state,
    setActiveBoard,
    createBoard,
    updateBoard,
    deleteBoard,
  } = useWorkspace();

  const activeBoard = useMemo(
    () => state.boards.find((b) => b.id === state.activeBoardId) ?? state.boards[0],
    [state.boards, state.activeBoardId]
  );

  // Tools & style state
  const [activeTool, setActiveTool] = useState<BoardTool>('select');
  const [strokeColor, setStrokeColor] = useState<string>('#946646');
  const [strokeWidth, setStrokeWidth] = useState<number>(3);
  const [stickyColor, setStickyColor] = useState<string>('#F3E3C3');
  const [activeShape3DKind, setActiveShape3DKind] = useState<Shape3DKind>('cube');
  const [shape3DWireframe, setShape3DWireframe] = useState<boolean>(false);
  const [shape3DShowHidden, setShape3DShowHidden] = useState<boolean>(true);
  const [shape3DPopoverOpen, setShape3DPopoverOpen] = useState<boolean>(false);

  // Selection & UI overlays
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [editingInline, setEditingInline] = useState<EditingOverlayState | null>(null);
  const [editingDocModal, setEditingDocModal] = useState<BoardDocCardElement | null>(null);
  const [boardManagerOpen, setBoardManagerOpen] = useState<boolean>(false);
  const [renamingBoardId, setRenamingBoardId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState<string>('');
  const [newBoardModalOpen, setNewBoardModalOpen] = useState<boolean>(false);
  const [newBoardTitle, setNewBoardTitle] = useState<string>('');
  const [newBoardBg, setNewBoardBg] = useState<BoardBackground>('dots');
  const [minimapOpen, setMinimapOpen] = useState<boolean>(false);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const [importProgress, setImportProgress] = useState<ImportProgress | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [spacePressed, setSpacePressed] = useState<boolean>(false);
  const [zoomDisplay, setZoomDisplay] = useState<number>(
    Math.round((activeBoard?.viewport.zoom ?? 1) * 100)
  );
  const [, setHistoryTick] = useState<number>(0);

  // Pointer-reactive specular sheen for floating Liquid Glass toolbars & docks
  const topBarSpecular = usePointerSpecular(true);
  const contextBarSpecular = usePointerSpecular(true);
  const toolDockSpecular = usePointerSpecular(true);
  const zoomPillSpecular = usePointerSpecular(true);

  // Canvas & container refs
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneCanvasRef = useRef<HTMLCanvasElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const minimapCanvasRef = useRef<HTMLCanvasElement>(null);

  // High-frequency mutable refs for 60fps zero-lag canvas loop
  const canvasSizeRef = useRef<{ width: number; height: number }>({ width: 960, height: 640 });
  const viewportRef = useRef<BoardViewport>(activeBoard?.viewport ?? { x: 80, y: 60, zoom: 1 });
  const previewElementsRef = useRef<BoardElement[] | null>(null);
  const interactionRef = useRef<InteractionMode>({ type: 'idle' });
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const loadingAssetsRef = useRef<Set<string>>(new Set());
  const historyMapRef = useRef<Map<string, HistoryState<BoardElement[]>>>(new Map());
  const viewportPersistTimerRef = useRef<number | null>(null);
  const rafSceneRef = useRef<number | null>(null);
  const activeBoardIdRef = useRef<string>(activeBoard?.id ?? '');
  const selectedIdsRef = useRef<string[]>([]);
  const editingInlineRef = useRef<EditingOverlayState | null>(null);
  const inlineModifiedRef = useRef<boolean>(false);

  selectedIdsRef.current = selectedIds;
  editingInlineRef.current = editingInline;

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? null : curr));
    }, 2800);
  }, []);

  // Ensure undo/redo history stays synchronized with current board
  const currentHistory = useMemo(() => {
    if (!activeBoard) return createHistoryState<BoardElement[]>([]);
    let hist = historyMapRef.current.get(activeBoard.id);
    if (!hist) {
      hist = createHistoryState(activeBoard.elements);
      historyMapRef.current.set(activeBoard.id, hist);
    } else if (hist.present !== activeBoard.elements) {
      // External update (e.g., sendNoteToBoard or resetToDemoData)
      if (activeBoard.elements.length === 0 && hist.present.length > 0) {
        hist = createHistoryState(activeBoard.elements);
      } else {
        hist = pushHistory(hist, activeBoard.elements);
      }
      historyMapRef.current.set(activeBoard.id, hist);
    }
    return hist;
  }, [activeBoard]);

  const effectiveElements = previewElementsRef.current ?? activeBoard?.elements ?? [];

  const selectedElements = useMemo(
    () => effectiveElements.filter((el) => selectedIds.includes(el.id)),
    [effectiveElements, selectedIds]
  );

  // Sync viewportRef when switching boards
  useEffect(() => {
    if (!activeBoard) return;
    if (activeBoardIdRef.current !== activeBoard.id) {
      activeBoardIdRef.current = activeBoard.id;
      viewportRef.current = { ...activeBoard.viewport };
      previewElementsRef.current = null;
      interactionRef.current = { type: 'idle' };
      setSelectedIds([]);
      setEditingInline(null);
      setZoomDisplay(Math.round(activeBoard.viewport.zoom * 100));
    }
  }, [activeBoard]);

  const commitElements = useCallback(
    (nextElements: BoardElement[]) => {
      if (!activeBoard) return;
      previewElementsRef.current = null;
      const existing =
        historyMapRef.current.get(activeBoard.id) ?? createHistoryState(activeBoard.elements);
      const nextHist = pushHistory(existing, nextElements);
      historyMapRef.current.set(activeBoard.id, nextHist);
      setHistoryTick((t) => t + 1);
      updateBoard(activeBoard.id, (b) => ({ ...b, elements: nextElements }));
    },
    [activeBoard, updateBoard]
  );

  const handleUndo = useCallback(() => {
    if (!activeBoard) return;
    const hist = historyMapRef.current.get(activeBoard.id);
    if (!hist || !canUndo(hist)) return;
    const nextHist = undoHistory(hist);
    historyMapRef.current.set(activeBoard.id, nextHist);
    previewElementsRef.current = null;
    setSelectedIds([]);
    setEditingInline(null);
    setHistoryTick((t) => t + 1);
    updateBoard(activeBoard.id, (b) => ({ ...b, elements: nextHist.present }));
  }, [activeBoard, updateBoard]);

  const handleRedo = useCallback(() => {
    if (!activeBoard) return;
    const hist = historyMapRef.current.get(activeBoard.id);
    if (!hist || !canRedo(hist)) return;
    const nextHist = redoHistory(hist);
    historyMapRef.current.set(activeBoard.id, nextHist);
    previewElementsRef.current = null;
    setSelectedIds([]);
    setEditingInline(null);
    setHistoryTick((t) => t + 1);
    updateBoard(activeBoard.id, (b) => ({ ...b, elements: nextHist.present }));
  }, [activeBoard, updateBoard]);

  const persistViewportDebounced = useCallback(
    (vp: BoardViewport) => {
      if (!activeBoard) return;
      const boardId = activeBoard.id;
      if (viewportPersistTimerRef.current !== null) {
        window.clearTimeout(viewportPersistTimerRef.current);
      }
      viewportPersistTimerRef.current = window.setTimeout(() => {
        updateBoard(boardId, (b) => ({ ...b, viewport: vp }));
      }, 180);
    },
    [activeBoard, updateBoard]
  );

  // Scene redraw function (culled 60fps canvas pipeline)
  const renderSceneNow = useCallback(() => {
    if (!activeBoard) return;
    const canvas = sceneCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { width, height } = canvasSizeRef.current;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const targetW = Math.max(1, Math.round(width * dpr));
    const targetH = Math.max(1, Math.round(height * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const overlayCanvas = overlayCanvasRef.current;
    if (overlayCanvas && (overlayCanvas.width !== targetW || overlayCanvas.height !== targetH)) {
      overlayCanvas.width = targetW;
      overlayCanvas.height = targetH;
    }

    const palette = resolveBoardPalette(state.settings.theme);
    const vp = viewportRef.current;
    const elementsToDraw = previewElementsRef.current ?? activeBoard.elements;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. High-DPI Background
    drawBoardBackground(ctx, width, height, vp, activeBoard.background, palette);

    // 2. World-space culled elements
    ctx.save();
    ctx.setTransform(dpr * vp.zoom, 0, 0, dpr * vp.zoom, dpr * vp.x, dpr * vp.y);

    const sorted = [...elementsToDraw].sort((a, b) => a.zIndex - b.zIndex);
    for (const el of sorted) {
      const bbox = getElementBoundingBox(el);
      if (!isBoxVisible(bbox, vp, width, height, 64)) continue;
      drawBoardElement(ctx, el, {
        theme: state.settings.theme,
        palette,
        imageCache: imageCacheRef.current,
        editingElementId: editingInlineRef.current?.elementId ?? null,
      });
    }

    // 3. Selection chrome + 3D Orbit handle + Marquee box
    const selEls = elementsToDraw.filter((el) => selectedIdsRef.current.includes(el.id));
    const marquee =
      interactionRef.current.type === 'marquee'
        ? {
            x: interactionRef.current.startWorld.x,
            y: interactionRef.current.startWorld.y,
            width:
              interactionRef.current.currentWorld.x - interactionRef.current.startWorld.x,
            height:
              interactionRef.current.currentWorld.y - interactionRef.current.startWorld.y,
          }
        : null;

    if (selEls.length > 0 || marquee) {
      drawSelectionChrome(ctx, selEls, vp, palette, marquee);
    }

    ctx.restore();
    ctx.restore();

    // Update minimap if open
    if (minimapOpen && minimapCanvasRef.current) {
      const mCanvas = minimapCanvasRef.current;
      const mCtx = mCanvas.getContext('2d');
      if (mCtx) {
        const mw = mCanvas.width;
        const mh = mCanvas.height;
        mCtx.clearRect(0, 0, mw, mh);
        mCtx.fillStyle = palette.paper;
        mCtx.fillRect(0, 0, mw, mh);

        const content = computeContentBoundingBox(elementsToDraw) ?? {
          minX: -200,
          minY: -200,
          maxX: 1000,
          maxY: 800,
        };
        const pad = 120;
        const minX = Math.min(content.minX - pad, (-vp.x) / vp.zoom);
        const minY = Math.min(content.minY - pad, (-vp.y) / vp.zoom);
        const maxX = Math.max(content.maxX + pad, (width - vp.x) / vp.zoom);
        const maxY = Math.max(content.maxY + pad, (height - vp.y) / vp.zoom);
        const spanW = Math.max(100, maxX - minX);
        const spanH = Math.max(100, maxY - minY);
        const mScale = Math.min((mw - 12) / spanW, (mh - 12) / spanH);
        const ox = (mw - spanW * mScale) * 0.5;
        const oy = (mh - spanH * mScale) * 0.5;

        mCtx.fillStyle = palette.inkMuted;
        mCtx.globalAlpha = 0.45;
        for (const el of sorted) {
          const b = getElementBoundingBox(el);
          mCtx.fillRect(
            ox + (b.minX - minX) * mScale,
            oy + (b.minY - minY) * mScale,
            Math.max(2, (b.maxX - b.minX) * mScale),
            Math.max(2, (b.maxY - b.minY) * mScale)
          );
        }
        mCtx.globalAlpha = 1;
        // Viewport indicator box
        const vx = ox + (-vp.x / vp.zoom - minX) * mScale;
        const vy = oy + (-vp.y / vp.zoom - minY) * mScale;
        const vw = (width / vp.zoom) * mScale;
        const vh = (height / vp.zoom) * mScale;
        mCtx.strokeStyle = palette.accent;
        mCtx.lineWidth = 1.5;
        mCtx.fillStyle = palette.accentSoft;
        mCtx.fillRect(vx, vy, vw, vh);
        mCtx.strokeRect(vx, vy, vw, vh);
      }
    }
  }, [activeBoard, minimapOpen, state.settings.theme]);

  const scheduleSceneRender = useCallback(() => {
    if (rafSceneRef.current !== null) return;
    rafSceneRef.current = window.requestAnimationFrame(() => {
      rafSceneRef.current = null;
      renderSceneNow();
    });
  }, [renderSceneNow]);

  // Overlay canvas redraw (used ONLY for active stroke, shape creation preview, or eraser ring)
  const renderOverlayNow = useCallback(() => {
    const overlay = overlayCanvasRef.current;
    if (!overlay) return;
    const ctx = overlay.getContext('2d');
    if (!ctx) return;

    const { width, height } = canvasSizeRef.current;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, overlay.width, overlay.height);

    const mode = interactionRef.current;
    if (mode.type === 'idle') {
      ctx.restore();
      return;
    }

    const vp = viewportRef.current;
    const palette = resolveBoardPalette(state.settings.theme);
    ctx.setTransform(dpr * vp.zoom, 0, 0, dpr * vp.zoom, dpr * vp.x, dpr * vp.y);

    if (mode.type === 'draw-stroke') {
      const isHi = mode.tool === 'highlighter';
      drawSmoothStroke(
        ctx,
        mode.points,
        strokeColor === '#2B241E' && state.settings.theme === 'dark'
          ? palette.inkDefault
          : strokeColor,
        isHi ? Math.max(14, strokeWidth * 4) : strokeWidth,
        isHi ? 0.34 : 1
      );
    } else if (mode.type === 'draw-shape') {
      const { startWorld, currentWorld, tool } = mode;
      const z = Math.max(0.2, vp.zoom);
      if (tool === 'line' || tool === 'arrow') {
        const previewEl: BoardLineElement = {
          id: 'preview',
          type: tool,
          x1: startWorld.x,
          y1: startWorld.y,
          x2: currentWorld.x,
          y2: currentWorld.y,
          strokeColor,
          strokeWidth,
          zIndex: 9999,
        };
        drawBoardElement(ctx, previewEl, {
          theme: state.settings.theme,
          palette,
          imageCache: imageCacheRef.current,
        });
      } else {
        const box = normalizeBoxDimensions(
          startWorld.x,
          startWorld.y,
          currentWorld.x - startWorld.x,
          currentWorld.y - startWorld.y
        );
        if (tool === 'shape3d') {
          const preview3d: BoardShape3DElement = {
            id: 'preview3d',
            type: 'shape3d',
            kind: activeShape3DKind,
            x: box.x,
            y: box.y,
            width: Math.max(24, box.width),
            height: Math.max(24, box.height),
            rotX: 0.42,
            rotY: 0.65,
            rotZ: 0,
            strokeColor,
            fillColor: `${strokeColor}22`,
            wireframeOnly: shape3DWireframe,
            showHiddenEdges: shape3DShowHidden,
            zIndex: 9999,
          };
          drawBoardElement(ctx, preview3d, {
            theme: state.settings.theme,
            palette,
            imageCache: imageCacheRef.current,
          });
        } else {
          const previewBox: BoardBoxShapeElement = {
            id: 'previewbox',
            type: tool,
            x: box.x,
            y: box.y,
            width: Math.max(4, box.width),
            height: Math.max(4, box.height),
            strokeColor,
            fillColor: `${strokeColor}18`,
            strokeWidth,
            zIndex: 9999,
          };
          drawBoardElement(ctx, previewBox, {
            theme: state.settings.theme,
            palette,
            imageCache: imageCacheRef.current,
          });
        }
      }
      void z;
    } else if (mode.type === 'erase') {
      const r = 14 / Math.max(0.25, vp.zoom);
      ctx.beginPath();
      ctx.arc(mode.cursorWorld.x, mode.cursorWorld.y, r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(179, 90, 82, 0.14)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(179, 90, 82, 0.72)';
      ctx.lineWidth = 1.5 / Math.max(0.25, vp.zoom);
      ctx.stroke();
    }

    ctx.restore();
    void width;
    void height;
  }, [
    activeShape3DKind,
    shape3DShowHidden,
    shape3DWireframe,
    state.settings.theme,
    strokeColor,
    strokeWidth,
  ]);

  // Hydrate image assets for pdf-page and image elements
  useEffect(() => {
    if (!activeBoard) return;
    let cancelled = false;

    const loadImageIntoCache = (assetId: string, dataUrl: string) => {
      if (imageCacheRef.current.has(assetId)) return;
      const img = new Image();
      img.onload = () => {
        if (cancelled) return;
        imageCacheRef.current.set(assetId, img);
        scheduleSceneRender();
      };
      img.src = dataUrl;
    };

    for (const el of activeBoard.elements) {
      if (el.type !== 'pdf-page' && el.type !== 'image') continue;
      if (imageCacheRef.current.has(el.assetId)) continue;
      if (el.dataUrl) {
        loadImageIntoCache(el.assetId, el.dataUrl);
      } else if (!loadingAssetsRef.current.has(el.assetId)) {
        loadingAssetsRef.current.add(el.assetId);
        loadBoardAsset(el.assetId).then((url) => {
          loadingAssetsRef.current.delete(el.assetId);
          if (!cancelled && url) {
            loadImageIntoCache(el.assetId, url);
          }
        });
      }
    }

    return () => {
      cancelled = true;
    };
  }, [activeBoard, scheduleSceneRender]);

  // Observe container resize
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const measure = () => {
      const rect = container.getBoundingClientRect();
      canvasSizeRef.current = {
        width: Math.max(320, Math.round(rect.width) || 960),
        height: Math.max(240, Math.round(rect.height) || 640),
      };
      renderSceneNow();
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(container);
    return () => ro.disconnect();
  }, [renderSceneNow]);

  // Re-render scene whenever board state / selection / theme / minimap updates
  useEffect(() => {
    renderSceneNow();
  }, [activeBoard, selectedIds, editingInline, minimapOpen, state.settings.theme, renderSceneNow]);

  // Clean up animation frame on unmount
  useEffect(() => {
    return () => {
      if (rafSceneRef.current !== null) {
        window.cancelAnimationFrame(rafSceneRef.current);
      }
      if (viewportPersistTimerRef.current !== null) {
        window.clearTimeout(viewportPersistTimerRef.current);
      }
    };
  }, []);

  // Delete, Duplicate, Undo/Redo, Tool hotkeys, Spacebar Pan
  useEffect(() => {
    const isTextEntryTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
    };

    const isTypingTarget = (target: EventTarget | null) => {
      if (isTextEntryTarget(target)) return true;
      return target instanceof HTMLElement && target.tagName === 'SELECT';
    };

    const onKeyDown = (e: KeyboardEvent) => {
      // Allow Ctrl+Z / Ctrl+Y / Ctrl+D even if focus is on <select> or toolbar buttons,
      // while preserving native undo inside <input>, <textarea>, and contentEditable.
      if (e.ctrlKey || e.metaKey) {
        const lowerKey = e.key.toLowerCase();
        const isZ = e.code === 'KeyZ' || lowerKey === 'z' || lowerKey === 'я' || e.keyCode === 90;
        const isY = e.code === 'KeyY' || lowerKey === 'y' || lowerKey === 'н' || e.keyCode === 89;

        if (isTextEntryTarget(e.target)) {
          // If the user just placed a sticky/text element and hasn't edited its text yet,
          // allow Ctrl+Z to undo the board action instead of doing nothing in an empty textarea undo stack.
          if (isZ && !e.shiftKey && !e.altKey && editingInlineRef.current && !inlineModifiedRef.current) {
            e.preventDefault();
            e.stopPropagation();
            handleUndo();
          }
          return;
        }

        if (isZ && !e.altKey) {
          e.preventDefault();
          e.stopPropagation();
          if (e.shiftKey) handleRedo();
          else handleUndo();
          return;
        }

        if (isY && !e.altKey) {
          e.preventDefault();
          e.stopPropagation();
          handleRedo();
          return;
        }

        if (e.code === 'KeyD' || lowerKey === 'd' || lowerKey === 'в') {
          e.preventDefault();
          if (!activeBoard || selectedIdsRef.current.length === 0) return;
          const maxZ = activeBoard.elements.reduce((m, el) => Math.max(m, el.zIndex), 0);
          let z = maxZ + 1;
          const clones: BoardElement[] = [];
          for (const el of activeBoard.elements) {
            if (selectedIdsRef.current.includes(el.id)) {
              const shifted = translateElement(el, 28, 28);
              clones.push({ ...shifted, id: createId('b-dup'), locked: false, zIndex: z++ });
            }
          }
          if (clones.length > 0) {
            commitElements([...activeBoard.elements, ...clones]);
            setSelectedIds(clones.map((c) => c.id));
          }
          return;
        }
      }

      if (isTypingTarget(e.target)) return;

      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        setSpacePressed(true);
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (!activeBoard || selectedIdsRef.current.length === 0) return;
        const toRemove = new Set(
          activeBoard.elements
            .filter((el) => selectedIdsRef.current.includes(el.id) && !el.locked)
            .map((el) => el.id)
        );
        if (toRemove.size === 0) {
          showToast('Закреплённый элемент нельзя удалить — сначала открепите его');
          return;
        }
        commitElements(activeBoard.elements.filter((el) => !toRemove.has(el.id)));
        setSelectedIds((prev) => prev.filter((id) => !toRemove.has(id)));
        return;
      }

      if (e.key === 'Escape') {
        setShape3DPopoverOpen(false);
        setBoardManagerOpen(false);
        setRenamingBoardId(null);
        setSelectedIds([]);
        setActiveTool('select');
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const codeMap: Record<string, BoardTool> = {
          KeyV: 'select',
          KeyH: 'pan',
          KeyP: 'pen',
          KeyM: 'highlighter',
          KeyE: 'eraser',
          KeyL: 'line',
          KeyA: 'arrow',
          KeyR: 'rect',
          KeyO: 'circle',
          Digit3: 'shape3d',
          Numpad3: 'shape3d',
          KeyS: 'sticky',
          KeyT: 'text',
        };
        const keyMap: Record<string, BoardTool> = {
          v: 'select',
          м: 'select',
          h: 'pan',
          р: 'pan',
          p: 'pen',
          з: 'pen',
          m: 'highlighter',
          ь: 'highlighter',
          e: 'eraser',
          у: 'eraser',
          l: 'line',
          д: 'line',
          a: 'arrow',
          ф: 'arrow',
          r: 'rect',
          к: 'rect',
          o: 'circle',
          щ: 'circle',
          '3': 'shape3d',
          s: 'sticky',
          ы: 'sticky',
          t: 'text',
          е: 'text',
        };
        const mapped = codeMap[e.code] ?? keyMap[e.key.toLowerCase()];
        if (mapped) {
          setActiveTool(mapped);
          if (mapped !== 'shape3d') setShape3DPopoverOpen(false);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpacePressed(false);
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [activeBoard, commitElements, handleRedo, handleUndo, showToast]);

  const getLocalCoords = (clientX: number, clientY: number) => {
    const safeX = Number.isFinite(clientX) ? clientX : 0;
    const safeY = Number.isFinite(clientY) ? clientY : 0;
    const canvas = sceneCanvasRef.current;
    if (!canvas) return { x: safeX, y: safeY };
    const rect = canvas.getBoundingClientRect();
    return {
      x: safeX - (Number.isFinite(rect.left) ? rect.left : 0),
      y: safeY - (Number.isFinite(rect.top) ? rect.top : 0),
    };
  };

  const applyZoom = useCallback(
    (targetZoom: number, focalScreen?: { x: number; y: number }) => {
      const { width, height } = canvasSizeRef.current;
      const sx = focalScreen?.x ?? width * 0.5;
      const sy = focalScreen?.y ?? height * 0.5;
      const nextVp = zoomAtPoint(viewportRef.current, sx, sy, targetZoom);
      viewportRef.current = nextVp;
      setZoomDisplay(Math.round(nextVp.zoom * 100));
      renderSceneNow();
      persistViewportDebounced(nextVp);
    },
    [persistViewportDebounced, renderSceneNow]
  );

  const handleResetZoom = useCallback(() => {
    applyZoom(1);
  }, [applyZoom]);

  const handleFitContent = useCallback(() => {
    if (!activeBoard) return;
    const { width, height } = canvasSizeRef.current;
    const nextVp = fitViewportToElements(activeBoard.elements, width, height, 84);
    viewportRef.current = nextVp;
    setZoomDisplay(Math.round(nextVp.zoom * 100));
    renderSceneNow();
    persistViewportDebounced(nextVp);
  }, [activeBoard, persistViewportDebounced, renderSceneNow]);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (editingInline) return;
    e.preventDefault();
    const local = getLocalCoords(e.clientX, e.clientY);

    if (!e.ctrlKey && !e.metaKey && (Math.abs(e.deltaX) > 2 || e.shiftKey)) {
      // Smooth pan for two-finger horizontal trackpad gesture or Shift+Wheel
      const dx = e.shiftKey && e.deltaX === 0 ? e.deltaY : e.deltaX;
      const dy = e.shiftKey && e.deltaX === 0 ? 0 : e.deltaY;
      const nextVp: BoardViewport = {
        ...viewportRef.current,
        x: viewportRef.current.x - dx,
        y: viewportRef.current.y - dy,
      };
      viewportRef.current = nextVp;
      renderSceneNow();
      persistViewportDebounced(nextVp);
      return;
    }

    const sensitivity = e.ctrlKey || e.metaKey ? 0.0045 : 0.0018;
    const factor = Math.exp(-e.deltaY * sensitivity);
    applyZoom(clampZoom(viewportRef.current.zoom * factor), local);
  };

  const handleRenameBoard = useCallback(
    (boardId: string, nextTitle: string) => {
      const trimmed = nextTitle.trim();
      if (!trimmed) return;
      updateBoard(boardId, (b) => ({ ...b, title: trimmed }));
      setRenamingBoardId(null);
      showToast(`Доска переименована: «${trimmed}»`);
    },
    [showToast, updateBoard]
  );

  const handleDuplicateBoard = useCallback(
    (source: StudyBoard) => {
      const clonedElements = source.elements.map((el) => ({
        ...el,
        id: createId('b-copy'),
      }));
      const created = createBoard(
        `${source.title} (копия)`,
        source.background,
        source.subjectId
      );
      updateBoard(created.id, (b) => ({
        ...b,
        snapToGrid: source.snapToGrid,
        viewport: { ...source.viewport },
        elements: clonedElements,
      }));
      showToast(`Создана копия: «${created.title}»`);
    },
    [createBoard, showToast, updateBoard]
  );

  const commitInlineEditing = useCallback(() => {
    const editing = editingInlineRef.current;
    if (!editing || !activeBoard) {
      setEditingInline(null);
      return;
    }
    const nextEls = activeBoard.elements.map((el) => {
      if (el.id !== editing.elementId) return el;
      if (el.type === 'sticky') {
        return { ...el, text: editing.value };
      }
      if (el.type === 'text') {
        const lines = Math.max(1, editing.value.split(/\r?\n/).length);
        const minHeight = Math.max(40, lines * Math.round((el.fontSize || 16) * 1.45) + 12);
        return { ...el, text: editing.value, height: Math.max(el.height, minHeight) };
      }
      return el;
    });
    commitElements(nextEls);
    setEditingInline(null);
  }, [activeBoard, commitElements]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activeBoard) return;
    if (editingInline) {
      commitInlineEditing();
    } else if (document.activeElement && document.activeElement !== document.body) {
      (document.activeElement as HTMLElement | null)?.blur?.();
    }
    setShape3DPopoverOpen(false);
    setBoardManagerOpen(false);
    setRenamingBoardId(null);

    const canvas = sceneCanvasRef.current;
    if (canvas && typeof canvas.setPointerCapture === 'function') {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic pointer ids in tests
      }
    }

    const screen = getLocalCoords(e.clientX, e.clientY);
    const vp = viewportRef.current;
    const rawWorld = screenToWorld(screen.x, screen.y, vp);
    const world = snapPoint(rawWorld, activeBoard.snapToGrid);

    // Middle click, Space+click, or Pan tool -> Pan
    if (e.button === 1 || spacePressed || activeTool === 'pan') {
      interactionRef.current = {
        type: 'pan',
        startScreenX: e.clientX,
        startScreenY: e.clientY,
        startViewport: { ...vp },
      };
      return;
    }

    if (typeof e.button === 'number' && e.button !== 0) return;

    const maxZ = activeBoard.elements.reduce((m, el) => Math.max(m, el.zIndex), 0);

    // Quick creation tools: Sticky & Text
    if (activeTool === 'sticky') {
      const newSticky: BoardStickyElement = {
        id: createId('b-sticky'),
        type: 'sticky',
        x: Math.round(world.x - 110),
        y: Math.round(world.y - 75),
        width: 220,
        height: 160,
        text: 'Новая заметка',
        color: stickyColor,
        zIndex: maxZ + 1,
      };
      commitElements([...activeBoard.elements, newSticky]);
      setSelectedIds([newSticky.id]);
      setActiveTool('select');
      inlineModifiedRef.current = false;
      setEditingInline({ elementId: newSticky.id, kind: 'sticky', value: newSticky.text });
      return;
    }

    if (activeTool === 'text') {
      const newText: BoardTextElement = {
        id: createId('b-text'),
        type: 'text',
        x: Math.round(world.x),
        y: Math.round(world.y - 12),
        width: 260,
        height: 44,
        text: 'Текст',
        fontSize: 16,
        color: strokeColor,
        zIndex: maxZ + 1,
      };
      commitElements([...activeBoard.elements, newText]);
      setSelectedIds([newText.id]);
      setActiveTool('select');
      inlineModifiedRef.current = false;
      setEditingInline({ elementId: newText.id, kind: 'text', value: newText.text });
      return;
    }

    // Freehand Pen / Highlighter
    if (activeTool === 'pen' || activeTool === 'highlighter') {
      interactionRef.current = {
        type: 'draw-stroke',
        tool: activeTool,
        points: [rawWorld],
      };
      renderOverlayNow();
      return;
    }

    // Eraser
    if (activeTool === 'eraser') {
      const hit = findTopElementAt(activeBoard.elements, rawWorld.x, rawWorld.y, {
        includeLocked: false,
        tolerance: 12 / vp.zoom,
      });
      const erasedIds = new Set<string>();
      if (hit) {
        erasedIds.add(hit.id);
        previewElementsRef.current = activeBoard.elements.filter((el) => !erasedIds.has(el.id));
        scheduleSceneRender();
      }
      interactionRef.current = {
        type: 'erase',
        erasedIds,
        cursorWorld: rawWorld,
      };
      renderOverlayNow();
      return;
    }

    // Vector shapes (line, arrow, rect, circle, shape3d)
    if (
      activeTool === 'line' ||
      activeTool === 'arrow' ||
      activeTool === 'rect' ||
      activeTool === 'circle' ||
      activeTool === 'shape3d'
    ) {
      interactionRef.current = {
        type: 'draw-shape',
        tool: activeTool,
        startWorld: world,
        currentWorld: world,
      };
      renderOverlayNow();
      return;
    }

    // Select tool: check active handles first (3D orbit / resize / line endpoint)
    if (selectedIds.length === 1) {
      const selEl = activeBoard.elements.find((el) => el.id === selectedIds[0]);
      if (selEl && !selEl.locked) {
        const handles = getElementHandles(selEl, vp.zoom);

        if (handles.orbitHandle && selEl.type === 'shape3d') {
          const ohScreen = worldToScreen(handles.orbitHandle.x, handles.orbitHandle.y, vp);
          if (Math.hypot(screen.x - ohScreen.x, screen.y - ohScreen.y) <= 16) {
            interactionRef.current = {
              type: 'orbit3d',
              elementId: selEl.id,
              startScreenX: e.clientX,
              startScreenY: e.clientY,
              startRotX: selEl.rotX,
              startRotY: selEl.rotY,
              baseElements: activeBoard.elements,
            };
            return;
          }
        }

        if (handles.lineHandles) {
          for (const lh of handles.lineHandles) {
            const lhScreen = worldToScreen(lh.x, lh.y, vp);
            if (Math.hypot(screen.x - lhScreen.x, screen.y - lhScreen.y) <= 12) {
              interactionRef.current = {
                type: 'resize-line',
                elementId: selEl.id,
                handle: lh.key,
                baseElements: activeBoard.elements,
              };
              return;
            }
          }
        }

        for (const rh of handles.resizeHandles) {
          const rhScreen = worldToScreen(rh.x, rh.y, vp);
          if (Math.hypot(screen.x - rhScreen.x, screen.y - rhScreen.y) <= 12) {
            const norm = normalizeBoxDimensions(
              (selEl as BoardBoxShapeElement).x,
              (selEl as BoardBoxShapeElement).y,
              (selEl as BoardBoxShapeElement).width,
              (selEl as BoardBoxShapeElement).height
            );
            interactionRef.current = {
              type: 'resize-box',
              elementId: selEl.id,
              handle: rh.key,
              startBox: norm,
              baseElements: activeBoard.elements,
            };
            return;
          }
        }
      }
    }

    // Hit-test elements under cursor
    const hit = findTopElementAt(activeBoard.elements, rawWorld.x, rawWorld.y, {
      includeLocked: true,
      tolerance: 8 / vp.zoom,
    });

    if (hit) {
      // Alt+drag directly on a 3D shape starts 3D orbit rotation
      if (e.altKey && hit.type === 'shape3d' && !hit.locked) {
        setSelectedIds([hit.id]);
        interactionRef.current = {
          type: 'orbit3d',
          elementId: hit.id,
          startScreenX: e.clientX,
          startScreenY: e.clientY,
          startRotX: hit.rotX,
          startRotY: hit.rotY,
          baseElements: activeBoard.elements,
        };
        return;
      }

      let nextSelection: string[];
      if (e.shiftKey) {
        nextSelection = selectedIds.includes(hit.id)
          ? selectedIds.filter((id) => id !== hit.id)
          : [...selectedIds, hit.id];
      } else if (selectedIds.includes(hit.id)) {
        nextSelection = selectedIds;
      } else {
        nextSelection = [hit.id];
      }
      setSelectedIds(nextSelection);

      if (!hit.locked) {
        interactionRef.current = {
          type: 'drag-elements',
          startWorld: rawWorld,
          baseElements: activeBoard.elements,
          selectedIds: new Set(nextSelection),
          moved: false,
        };
      }
      return;
    }

    // Empty canvas click -> start marquee box selection
    if (!e.shiftKey) {
      setSelectedIds([]);
    }
    interactionRef.current = {
      type: 'marquee',
      startWorld: rawWorld,
      currentWorld: rawWorld,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const mode = interactionRef.current;
    if (mode.type === 'idle' || !activeBoard) return;

    const screen = getLocalCoords(e.clientX, e.clientY);
    const vp = viewportRef.current;
    const rawWorld = screenToWorld(screen.x, screen.y, vp);
    const snappedWorld = snapPoint(rawWorld, activeBoard.snapToGrid);

    switch (mode.type) {
      case 'pan': {
        const dx = e.clientX - mode.startScreenX;
        const dy = e.clientY - mode.startScreenY;
        viewportRef.current = {
          ...mode.startViewport,
          x: mode.startViewport.x + dx,
          y: mode.startViewport.y + dy,
        };
        scheduleSceneRender();
        break;
      }
      case 'draw-stroke': {
        const prev = mode.points[mode.points.length - 1];
        const minStep = 1.5 / Math.max(0.25, vp.zoom);
        if (!prev || Math.hypot(rawWorld.x - prev.x, rawWorld.y - prev.y) >= minStep) {
          mode.points.push(rawWorld);
          renderOverlayNow();
        }
        break;
      }
      case 'draw-shape': {
        mode.currentWorld = snappedWorld;
        renderOverlayNow();
        break;
      }
      case 'erase': {
        mode.cursorWorld = rawWorld;
        const tol = 12 / Math.max(0.25, vp.zoom);
        let changed = false;
        for (const el of activeBoard.elements) {
          if (el.locked || mode.erasedIds.has(el.id)) continue;
          if (hitTestElement(el, rawWorld.x, rawWorld.y, tol)) {
            mode.erasedIds.add(el.id);
            changed = true;
          }
        }
        if (changed) {
          previewElementsRef.current = activeBoard.elements.filter(
            (el) => !mode.erasedIds.has(el.id)
          );
          scheduleSceneRender();
        }
        renderOverlayNow();
        break;
      }
      case 'drag-elements': {
        let dx = rawWorld.x - mode.startWorld.x;
        let dy = rawWorld.y - mode.startWorld.y;
        if (activeBoard.snapToGrid) {
          const snappedDelta = snapPoint({ x: dx, y: dy }, true);
          dx = snappedDelta.x;
          dy = snappedDelta.y;
        }
        if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
          mode.moved = true;
        }
        previewElementsRef.current = mode.baseElements.map((el) => {
          if (!mode.selectedIds.has(el.id) || el.locked) return el;
          return translateElement(el, dx, dy);
        });
        scheduleSceneRender();
        break;
      }
      case 'marquee': {
        mode.currentWorld = rawWorld;
        scheduleSceneRender();
        break;
      }
      case 'orbit3d': {
        const dx = e.clientX - mode.startScreenX;
        const dy = e.clientY - mode.startScreenY;
        const nextRotY = mode.startRotY + dx * 0.012;
        const nextRotX = Math.max(-Math.PI * 0.48, Math.min(Math.PI * 0.48, mode.startRotX + dy * 0.012));
        previewElementsRef.current = mode.baseElements.map((el) =>
          el.id === mode.elementId && el.type === 'shape3d'
            ? { ...el, rotX: nextRotX, rotY: nextRotY }
            : el
        );
        scheduleSceneRender();
        break;
      }
      case 'resize-line': {
        previewElementsRef.current = mode.baseElements.map((el) => {
          if (el.id !== mode.elementId || (el.type !== 'line' && el.type !== 'arrow')) return el;
          return mode.handle === 'p1'
            ? { ...el, x1: snappedWorld.x, y1: snappedWorld.y }
            : { ...el, x2: snappedWorld.x, y2: snappedWorld.y };
        });
        scheduleSceneRender();
        break;
      }
      case 'resize-box': {
        const { startBox, handle } = mode;
        let left = startBox.x;
        let top = startBox.y;
        let right = startBox.x + startBox.width;
        let bottom = startBox.y + startBox.height;

        if (handle.includes('w')) left = Math.min(right - 32, snappedWorld.x);
        if (handle.includes('e')) right = Math.max(left + 32, snappedWorld.x);
        if (handle.includes('n')) top = Math.min(bottom - 32, snappedWorld.y);
        if (handle.includes('s')) bottom = Math.max(top + 32, snappedWorld.y);

        const nextW = right - left;
        const nextH = bottom - top;

        previewElementsRef.current = mode.baseElements.map((el) => {
          if (el.id !== mode.elementId) return el;
          if (el.type === 'stroke' || el.type === 'line' || el.type === 'arrow') return el;
          return { ...el, x: left, y: top, width: nextW, height: nextH };
        });
        scheduleSceneRender();
        break;
      }
    }
  };

  const handlePointerUp = () => {
    const mode = interactionRef.current;
    if (mode.type === 'idle' || !activeBoard) return;

    interactionRef.current = { type: 'idle' };
    renderOverlayNow();

    const maxZ = activeBoard.elements.reduce((m, el) => Math.max(m, el.zIndex), 0);

    switch (mode.type) {
      case 'pan': {
        persistViewportDebounced({ ...viewportRef.current });
        break;
      }
      case 'draw-stroke': {
        if (mode.points.length > 0) {
          const isHi = mode.tool === 'highlighter';
          const width = isHi ? Math.max(14, strokeWidth * 4) : strokeWidth;
          const strokeEl: BoardStrokeElement = {
            id: createId('b-stroke'),
            type: 'stroke',
            tool: mode.tool,
            points: mode.points,
            color: strokeColor,
            width,
            opacity: isHi ? 0.34 : 1,
            bbox: computePointsBoundingBox(mode.points, 0),
            zIndex: maxZ + 1,
          };
          commitElements([...activeBoard.elements, strokeEl]);
        }
        break;
      }
      case 'draw-shape': {
        const { startWorld, currentWorld, tool } = mode;
        const dist = Math.hypot(currentWorld.x - startWorld.x, currentWorld.y - startWorld.y);

        if (tool === 'line' || tool === 'arrow') {
          const endX = dist < 8 ? startWorld.x + 140 : currentWorld.x;
          const endY = dist < 8 ? startWorld.y : currentWorld.y;
          const lineEl: BoardLineElement = {
            id: createId(`b-${tool}`),
            type: tool,
            x1: startWorld.x,
            y1: startWorld.y,
            x2: endX,
            y2: endY,
            strokeColor,
            strokeWidth,
            zIndex: maxZ + 1,
          };
          commitElements([...activeBoard.elements, lineEl]);
          setSelectedIds([lineEl.id]);
          setActiveTool('select');
        } else {
          const box =
            dist < 10
              ? {
                  x: startWorld.x - (tool === 'shape3d' ? 95 : 70),
                  y: startWorld.y - (tool === 'shape3d' ? 95 : 50),
                  width: tool === 'shape3d' ? 190 : 140,
                  height: tool === 'shape3d' ? 190 : 100,
                }
              : normalizeBoxDimensions(
                  startWorld.x,
                  startWorld.y,
                  currentWorld.x - startWorld.x,
                  currentWorld.y - startWorld.y
                );

          if (tool === 'shape3d') {
            const shape3dEl: BoardShape3DElement = {
              id: createId('b-3d'),
              type: 'shape3d',
              kind: activeShape3DKind,
              x: box.x,
              y: box.y,
              width: Math.max(80, box.width),
              height: Math.max(80, box.height),
              rotX: 0.42,
              rotY: 0.65,
              rotZ: 0,
              strokeColor,
              fillColor: `${strokeColor}22`,
              wireframeOnly: shape3DWireframe,
              showHiddenEdges: shape3DShowHidden,
              zIndex: maxZ + 1,
            };
            commitElements([...activeBoard.elements, shape3dEl]);
            setSelectedIds([shape3dEl.id]);
            setActiveTool('select');
          } else {
            const boxEl: BoardBoxShapeElement = {
              id: createId(`b-${tool}`),
              type: tool,
              x: box.x,
              y: box.y,
              width: Math.max(24, box.width),
              height: Math.max(24, box.height),
              strokeColor,
              fillColor: `${strokeColor}16`,
              strokeWidth,
              zIndex: maxZ + 1,
            };
            commitElements([...activeBoard.elements, boxEl]);
            setSelectedIds([boxEl.id]);
            setActiveTool('select');
          }
        }
        break;
      }
      case 'erase': {
        if (mode.erasedIds.size > 0 && previewElementsRef.current) {
          commitElements(previewElementsRef.current);
        }
        previewElementsRef.current = null;
        scheduleSceneRender();
        break;
      }
      case 'drag-elements': {
        if (mode.moved && previewElementsRef.current) {
          commitElements(previewElementsRef.current);
        } else {
          previewElementsRef.current = null;
          scheduleSceneRender();
        }
        break;
      }
      case 'marquee': {
        const norm = normalizeBoxDimensions(
          mode.startWorld.x,
          mode.startWorld.y,
          mode.currentWorld.x - mode.startWorld.x,
          mode.currentWorld.y - mode.startWorld.y
        );
        if (norm.width > 4 || norm.height > 4) {
          const inside = findElementsInRect(
            activeBoard.elements,
            {
              minX: norm.x,
              minY: norm.y,
              maxX: norm.x + norm.width,
              maxY: norm.y + norm.height,
            },
            { includeLocked: false }
          );
          setSelectedIds(inside.map((el) => el.id));
        }
        scheduleSceneRender();
        break;
      }
      case 'orbit3d':
      case 'resize-box':
      case 'resize-line': {
        if (previewElementsRef.current) {
          commitElements(previewElementsRef.current);
        }
        previewElementsRef.current = null;
        break;
      }
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!activeBoard || activeTool !== 'select') return;
    const screen = getLocalCoords(e.clientX, e.clientY);
    const world = screenToWorld(screen.x, screen.y, viewportRef.current);
    const hit = findTopElementAt(activeBoard.elements, world.x, world.y, {
      includeLocked: false,
      tolerance: 8 / viewportRef.current.zoom,
    });
    if (!hit) return;

    if (hit.type === 'sticky' || hit.type === 'text') {
      setSelectedIds([hit.id]);
      inlineModifiedRef.current = false;
      setEditingInline({ elementId: hit.id, kind: hit.type, value: hit.text });
    } else if (hit.type === 'doc-card') {
      setSelectedIds([hit.id]);
      setEditingDocModal(hit);
    }
  };

  // File Import Pipeline (PDF, Images, Markdown/Text)
  const runImportSources = useCallback(
    async (
      sources: Parameters<typeof importFilesToBoard>[0],
      dropWorldOrigin?: { x: number; y: number }
    ) => {
      if (!activeBoard || sources.length === 0) return;

      const { width, height } = canvasSizeRef.current;
      const vp = viewportRef.current;
      const defaultOrigin = screenToWorld(width * 0.25, height * 0.18, vp);
      const existingBounds = computeContentBoundingBox(activeBoard.elements);
      const origin =
        dropWorldOrigin ??
        (existingBounds
          ? {
              x: Math.round(existingBounds.maxX + 64),
              y: Math.round(existingBounds.minY),
            }
          : {
              x: Math.round(defaultOrigin.x),
              y: Math.round(defaultOrigin.y),
            });
      const maxZ = activeBoard.elements.reduce((m, el) => Math.max(m, el.zIndex), 0);

      try {
        const result = await importFilesToBoard(sources, {
          origin,
          startZIndex: maxZ + 1,
          pdfLayout: 'auto',
          renderScale: 1.9,
          onProgress: (prog) => setImportProgress(prog),
        });
        setImportProgress(null);

        if (result.elements.length > 0) {
          commitElements([...activeBoard.elements, ...result.elements]);
          setSelectedIds(result.elements.map((el) => el.id));
          if (!dropWorldOrigin && width > 0 && height > 0) {
            const nextVp = fitViewportToElements(result.elements, width, height, 96);
            viewportRef.current = nextVp;
            setZoomDisplay(Math.round(nextVp.zoom * 100));
            renderSceneNow();
            persistViewportDebounced(nextVp);
          }
          showToast(
            `Импортировано: ${result.elements.length} элем. (${result.importedFiles.join(', ')})`
          );
        } else if (result.errors.length > 0) {
          showToast(`Ошибка импорта: ${result.errors[0]}`);
        } else if (result.skippedFiles.length > 0) {
          showToast(`Неподдерживаемый формат: ${result.skippedFiles.join(', ')}`);
        }
      } catch (err) {
        setImportProgress(null);
        const msg = err instanceof Error ? err.message : 'Ошибка импорта файла';
        showToast(msg);
      }
    },
    [activeBoard, commitElements, persistViewportDebounced, renderSceneNow, showToast]
  );

  const handleImportClick = async () => {
    if (window.electronAPI?.openImportDialog) {
      const files = await window.electronAPI.openImportDialog();
      if (files && files.length > 0) {
        await runImportSources(files);
      }
      return;
    }
    fileInputRef.current?.click();
  };

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (fileList && fileList.length > 0) {
      await runImportSources(Array.from(fileList));
    }
    e.target.value = '';
  };

  const handleDropFiles = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length === 0) return;
    const screen = getLocalCoords(e.clientX, e.clientY);
    const world = screenToWorld(screen.x, screen.y, viewportRef.current);
    await runImportSources(files, { x: Math.round(world.x), y: Math.round(world.y) });
  };

  // Export PNG
  const handleExportPng = async () => {
    if (!activeBoard) return;
    const dataUrl = exportBoardToPngDataUrl(
      activeBoard,
      state.settings.theme,
      imageCacheRef.current
    );
    if (!dataUrl) {
      showToast('Не удалось сформировать PNG');
      return;
    }
    const fileName = `${activeBoard.title || 'atelier-board'}.png`;
    if (window.electronAPI?.savePngDialog) {
      const saved = await window.electronAPI.savePngDialog(fileName, dataUrl);
      if (saved) showToast('Доска сохранена в PNG');
      return;
    }
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('Экспорт PNG выполнен');
  };

  // Contextual Style Helpers
  const applyColorToSelection = (nextColor: string) => {
    setStrokeColor(nextColor);
    if (!activeBoard || selectedIds.length === 0) return;
    let updated = false;
    const nextEls = activeBoard.elements.map((el) => {
      if (!selectedIds.includes(el.id) || el.locked) return el;
      updated = true;
      if (el.type === 'stroke') return { ...el, color: nextColor };
      if (el.type === 'line' || el.type === 'arrow') return { ...el, strokeColor: nextColor };
      if (el.type === 'rect' || el.type === 'circle') {
        return { ...el, strokeColor: nextColor, fillColor: `${nextColor}16` };
      }
      if (el.type === 'shape3d') {
        return { ...el, strokeColor: nextColor, fillColor: `${nextColor}22` };
      }
      if (el.type === 'text') return { ...el, color: nextColor };
      return el;
    });
    if (updated) commitElements(nextEls);
  };

  const applyStickyColorToSelection = (nextColor: string) => {
    setStickyColor(nextColor);
    if (!activeBoard || selectedIds.length === 0) return;
    let updated = false;
    const nextEls = activeBoard.elements.map((el) => {
      if (!selectedIds.includes(el.id) || el.locked || el.type !== 'sticky') return el;
      updated = true;
      return { ...el, color: nextColor };
    });
    if (updated) commitElements(nextEls);
  };

  const applyWidthToSelection = (nextWidth: number) => {
    setStrokeWidth(nextWidth);
    if (!activeBoard || selectedIds.length === 0) return;
    let updated = false;
    const nextEls = activeBoard.elements.map((el) => {
      if (!selectedIds.includes(el.id) || el.locked) return el;
      if (el.type === 'stroke') {
        updated = true;
        return {
          ...el,
          width: el.tool === 'highlighter' ? Math.max(14, nextWidth * 4) : nextWidth,
        };
      }
      if (
        el.type === 'line' ||
        el.type === 'arrow' ||
        el.type === 'rect' ||
        el.type === 'circle'
      ) {
        updated = true;
        return { ...el, strokeWidth: nextWidth };
      }
      return el;
    });
    if (updated) commitElements(nextEls);
  };

  const toggleLockSelection = () => {
    if (!activeBoard || selectedIds.length === 0) return;
    const allLocked = selectedElements.every((el) => el.locked);
    const nextEls = activeBoard.elements.map((el) =>
      selectedIds.includes(el.id) ? { ...el, locked: !allLocked } : el
    );
    commitElements(nextEls);
  };

  const reorderSelection = (dir: 'front' | 'back') => {
    if (!activeBoard || selectedIds.length === 0) return;
    const minZ = activeBoard.elements.reduce((m, el) => Math.min(m, el.zIndex), 1);
    const maxZ = activeBoard.elements.reduce((m, el) => Math.max(m, el.zIndex), 0);
    let offset = 1;
    const nextEls = activeBoard.elements.map((el) => {
      if (!selectedIds.includes(el.id)) return el;
      return {
        ...el,
        zIndex: dir === 'front' ? maxZ + offset++ : minZ - offset++,
      };
    });
    commitElements(nextEls);
  };

  const deleteSelection = () => {
    if (!activeBoard || selectedIds.length === 0) return;
    const removable = new Set(
      selectedElements.filter((el) => !el.locked).map((el) => el.id)
    );
    if (removable.size === 0) {
      showToast('Сначала открепите элемент');
      return;
    }
    commitElements(activeBoard.elements.filter((el) => !removable.has(el.id)));
    setSelectedIds((prev) => prev.filter((id) => !removable.has(id)));
  };

  const updateSelectedShape3D = (patch: Partial<BoardShape3DElement>) => {
    if (!activeBoard || selectedIds.length === 0) return;
    const nextEls = activeBoard.elements.map((el) => {
      if (!selectedIds.includes(el.id) || el.type !== 'shape3d' || el.locked) return el;
      return { ...el, ...patch };
    });
    commitElements(nextEls);
  };

  // Minimap click-to-pan
  const handleMinimapClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const mCanvas = minimapCanvasRef.current;
    if (!mCanvas || !activeBoard) return;
    const rect = mCanvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const vp = viewportRef.current;
    const { width, height } = canvasSizeRef.current;

    const content = computeContentBoundingBox(effectiveElements) ?? {
      minX: -200,
      minY: -200,
      maxX: 1000,
      maxY: 800,
    };
    const pad = 120;
    const minX = Math.min(content.minX - pad, (-vp.x) / vp.zoom);
    const minY = Math.min(content.minY - pad, (-vp.y) / vp.zoom);
    const maxX = Math.max(content.maxX + pad, (width - vp.x) / vp.zoom);
    const maxY = Math.max(content.maxY + pad, (height - vp.y) / vp.zoom);
    const spanW = Math.max(100, maxX - minX);
    const spanH = Math.max(100, maxY - minY);
    const mScale = Math.min((mCanvas.width - 12) / spanW, (mCanvas.height - 12) / spanH);
    const ox = (mCanvas.width - spanW * mScale) * 0.5;
    const oy = (mCanvas.height - spanH * mScale) * 0.5;

    const targetWorldX = minX + (mx - ox) / mScale;
    const targetWorldY = minY + (my - oy) / mScale;

    const nextVp: BoardViewport = {
      zoom: vp.zoom,
      x: width * 0.5 - targetWorldX * vp.zoom,
      y: height * 0.5 - targetWorldY * vp.zoom,
    };
    viewportRef.current = nextVp;
    renderSceneNow();
    persistViewportDebounced(nextVp);
  };

  // Compute inline editor position on screen
  const editingElement = useMemo(() => {
    if (!editingInline || !activeBoard) return null;
    return activeBoard.elements.find((el) => el.id === editingInline.elementId) ?? null;
  }, [activeBoard, editingInline]);

  const inlineEditorStyle = useMemo<React.CSSProperties | null>(() => {
    if (!editingElement || (editingElement.type !== 'sticky' && editingElement.type !== 'text')) {
      return null;
    }
    const vp = viewportRef.current;
    const pos = worldToScreen(editingElement.x, editingElement.y, vp);
    const z = vp.zoom;
    if (editingElement.type === 'sticky') {
      return {
        left: pos.x + 12 * z,
        top: pos.y + 20 * z,
        width: Math.max(120, (editingElement.width - 24) * z),
        height: Math.max(70, (editingElement.height - 30) * z),
        fontSize: `${Math.max(11, 14 * z)}px`,
        lineHeight: 1.4,
        color: '#2B241E',
      };
    }
    return {
      left: pos.x,
      top: pos.y,
      width: Math.max(160, editingElement.width * z),
      height: Math.max(44, editingElement.height * z),
      fontSize: `${Math.max(11, (editingElement.fontSize || 16) * z)}px`,
      lineHeight: 1.4,
      color: 'var(--ink-primary)',
    };
  }, [editingElement, zoomDisplay]);

  const singleSelectedShape3D =
    selectedElements.length === 1 && selectedElements[0].type === 'shape3d'
      ? selectedElements[0]
      : null;

  const showContextualBar =
    selectedElements.length > 0 ||
    activeTool === 'pen' ||
    activeTool === 'highlighter' ||
    activeTool === 'line' ||
    activeTool === 'arrow' ||
    activeTool === 'rect' ||
    activeTool === 'circle' ||
    activeTool === 'shape3d' ||
    activeTool === 'sticky' ||
    activeTool === 'text';

  const cursorStyle = spacePressed || activeTool === 'pan'
    ? 'grab'
    : activeTool === 'select'
      ? 'default'
      : activeTool === 'text'
        ? 'text'
        : 'crosshair';

  const toolButtons: Array<{
    id: BoardTool;
    label: string;
    shortcut: string;
    testId: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'select', label: 'Выделение', shortcut: 'V', testId: 'board-tool-select', icon: MousePointer2 },
    { id: 'pan', label: 'Перемещение', shortcut: 'H', testId: 'board-tool-pan', icon: Hand },
    { id: 'pen', label: 'Перо', shortcut: 'P', testId: 'board-tool-pen', icon: PenTool },
    { id: 'highlighter', label: 'Маркер', shortcut: 'M', testId: 'board-tool-highlighter', icon: Highlighter },
    { id: 'eraser', label: 'Ластик', shortcut: 'E', testId: 'board-tool-eraser', icon: Eraser },
    { id: 'line', label: 'Линия', shortcut: 'L', testId: 'board-tool-line', icon: Minus },
    { id: 'arrow', label: 'Стрелка', shortcut: 'A', testId: 'board-tool-arrow', icon: ArrowUpRight },
    { id: 'rect', label: 'Прямоугольник', shortcut: 'R', testId: 'board-tool-rect', icon: Square },
    { id: 'circle', label: 'Круг / Эллипс', shortcut: 'O', testId: 'board-tool-circle', icon: Circle },
    { id: 'shape3d', label: '3D-фигура', shortcut: '3', testId: 'board-tool-shape3d', icon: Box },
    { id: 'sticky', label: 'Стикер', shortcut: 'S', testId: 'board-tool-sticky', icon: StickyNote },
    { id: 'text', label: 'Текст', shortcut: 'T', testId: 'board-tool-text', icon: Type },
  ];

  if (!activeBoard) {
    return null;
  }

  return (
    <div
      ref={containerRef}
      data-testid="board-view"
      onWheel={handleWheel}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setIsDragOver(false);
        }
      }}
      onDrop={handleDropFiles}
      className="relative w-full h-full overflow-hidden rounded-[22px] select-none"
      style={{
        backgroundColor: 'var(--board-paper)',
        border: '1px solid var(--glass-border)',
        boxShadow: 'var(--glass-shadow)',
      }}
    >
      {/* Hidden file input for PDF / Image / Markdown import */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".pdf,.png,.jpg,.jpeg,.webp,.svg,.md,.txt"
        data-testid="board-file-input"
        onChange={handleFileInputChange}
        className="hidden"
      />

      {/* Main High-DPI Scene Canvas */}
      <canvas
        ref={sceneCanvasRef}
        data-testid="board-canvas"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={handleDoubleClick}
        style={{ cursor: cursorStyle, touchAction: 'none' }}
        className="absolute inset-0 w-full h-full block"
      />

      {/* Active Stroke / Preview Overlay Canvas */}
      <canvas
        ref={overlayCanvasRef}
        className="pointer-events-none absolute inset-0 w-full h-full block"
      />

      {/* Empty Board Subtle Hint */}
      {effectiveElements.length === 0 && !editingInline && !boardManagerOpen && (
        <div
          data-testid="board-empty-hint"
          className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center px-6"
        >
          <div className="board-animate-fade glass-refract px-6 py-5 max-w-md text-center space-y-2">
            <div className="flex items-center justify-center gap-2 text-sm font-semibold">
              <Sparkles className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
              <span>Чистый холст готов к работе</span>
            </div>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
              Выберите перо, 3D-фигуру или стикер на панели слева, либо перетащите сюда PDF, изображение или конспект (.md / .txt).
            </p>
          </div>
        </div>
      )}

      {/* Inline Double-Click Text Editor Overlay */}
      {editingInline && inlineEditorStyle && (
        <textarea
          autoFocus
          value={editingInline.value}
          onChange={(e) => {
            inlineModifiedRef.current = true;
            setEditingInline((curr) => (curr ? { ...curr, value: e.target.value } : null));
          }}
          onBlur={commitInlineEditing}
          onKeyDown={(e) => {
            if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) {
              e.preventDefault();
              commitInlineEditing();
            }
          }}
          style={inlineEditorStyle}
          className="absolute z-20 bg-transparent outline-none resize-none font-medium"
        />
      )}

      {/* Top Overlay Stack: Main Top Bar + Contextual Style Bar */}
      <div className="pointer-events-none absolute top-3 left-3 right-3 z-20 flex flex-col items-center gap-2">
        {/* Top Floating Pill Bar */}
        <div
          {...topBarSpecular}
          className="pointer-events-auto glass-refract-bar glass-specular-track w-full max-w-[1120px] px-3 py-2 flex flex-wrap items-center justify-between gap-2"
        >
          {/* Board Manager + Switcher + New Board */}
          <div className="flex items-center gap-1.5">
            <GlassButton
              type="button"
              size="sm"
              variant={boardManagerOpen ? 'primary' : 'subtle'}
              data-testid="board-manager-btn"
              onClick={() => {
                setBoardManagerOpen((prev) => !prev);
                setRenamingBoardId(null);
              }}
              title="Открыть список и управление досками"
            >
              <Layers className="w-3.5 h-3.5" />
              <span className="tabular-nums">Доски ({state.boards.length})</span>
            </GlassButton>

            <select
              data-testid="board-switcher"
              aria-label="Выбор доски"
              value={activeBoard.id}
              onChange={(e) => setActiveBoard(e.target.value)}
              className="glass-input text-xs font-medium px-2.5 py-1.5 max-w-[175px] cursor-pointer"
            >
              {state.boards.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.title} ({b.elements.length})
                </option>
              ))}
            </select>

            <GlassButton
              type="button"
              size="sm"
              variant="subtle"
              data-testid="board-new-btn"
              onClick={() => {
                setNewBoardTitle('');
                setNewBoardBg(activeBoard.background);
                setNewBoardModalOpen(true);
              }}
              title="Создать новую доску"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Новая доска</span>
            </GlassButton>

            {state.boards.length > 1 && (
              <button
                type="button"
                aria-label="Удалить текущую доску"
                title="Удалить доску"
                onClick={() => deleteBoard(activeBoard.id)}
                className="p-1.5 rounded-[10px] hover:opacity-80 cursor-pointer"
                style={{ color: 'var(--ink-muted)' }}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Center Controls: Undo / Redo / Background / Snap */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="board-undo-btn"
              onClick={handleUndo}
              disabled={!canUndo(currentHistory)}
              title="Отменить (Ctrl+Z)"
              aria-label="Отменить"
              className="p-1.5 rounded-[10px] transition-opacity disabled:opacity-35 cursor-pointer"
              style={{
                backgroundColor: 'var(--glass-surface-subtle)',
                color: 'var(--ink-primary)',
                border: '1px solid var(--glass-border)',
              }}
            >
              <Undo2 className="w-4 h-4" />
            </button>

            <button
              type="button"
              data-testid="board-redo-btn"
              onClick={handleRedo}
              disabled={!canRedo(currentHistory)}
              title="Повторить (Ctrl+Y)"
              aria-label="Повторить"
              className="p-1.5 rounded-[10px] transition-opacity disabled:opacity-35 cursor-pointer"
              style={{
                backgroundColor: 'var(--glass-surface-subtle)',
                color: 'var(--ink-primary)',
                border: '1px solid var(--glass-border)',
              }}
            >
              <Redo2 className="w-4 h-4" />
            </button>

            <div className="h-4 w-px mx-0.5" style={{ backgroundColor: 'var(--glass-border)' }} />

            <div className="flex items-center gap-1.5">
              <Grid3X3 className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--ink-secondary)' }} />
              <select
                data-testid="board-bg-select"
                aria-label="Фон доски"
                value={activeBoard.background}
                onChange={(e) => {
                  const nextBg = e.target.value as BoardBackground;
                  updateBoard(activeBoard.id, (b) => ({ ...b, background: nextBg }));
                }}
                className="glass-input text-xs font-medium px-2.5 py-1.5 cursor-pointer"
              >
                {ALL_BACKGROUNDS.map((bg) => (
                  <option key={bg} value={bg}>
                    {BACKGROUND_LABELS[bg]}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              data-testid="board-snap-toggle"
              onClick={() =>
                updateBoard(activeBoard.id, (b) => ({ ...b, snapToGrid: !b.snapToGrid }))
              }
              title="Привязка к сетке"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[12px] text-xs font-medium transition-all cursor-pointer"
              style={
                activeBoard.snapToGrid
                  ? {
                      backgroundColor: 'var(--accent-soft)',
                      color: 'var(--accent-primary)',
                      border: '1px solid var(--accent-primary)',
                    }
                  : {
                      backgroundColor: 'var(--glass-surface-subtle)',
                      color: 'var(--ink-secondary)',
                      border: '1px solid var(--glass-border)',
                    }
              }
            >
              <Magnet className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Привязка</span>
            </button>
          </div>

          {/* Right Controls: Import PDF/File + Export PNG */}
          <div className="flex items-center gap-1.5">
            <GlassButton
              type="button"
              size="sm"
              variant="primary"
              data-testid="board-import-btn"
              onClick={handleImportClick}
            >
              <FileUp className="w-3.5 h-3.5" />
              <span>Импорт PDF / Файла</span>
            </GlassButton>

            <GlassButton
              type="button"
              size="sm"
              variant="subtle"
              data-testid="board-export-png"
              onClick={handleExportPng}
              title="Экспортировать доску в PNG"
            >
              <ImageDown className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Экспорт PNG</span>
            </GlassButton>
          </div>
        </div>

        {/* Board Gallery / Manager Popover Panel */}
        {boardManagerOpen && (
          <div
            data-testid="board-manager-panel"
            className="pointer-events-auto board-animate-pop glass-panel-elevated w-full max-w-[760px] p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
                <span className="text-sm font-semibold">Мои доски ({state.boards.length})</span>
                <span className="text-xs hidden sm:inline" style={{ color: 'var(--ink-muted)' }}>
                  · Нажмите на доску, чтобы переключиться
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <GlassButton
                  type="button"
                  size="sm"
                  variant="primary"
                  data-testid="board-manager-create-btn"
                  onClick={() => {
                    setBoardManagerOpen(false);
                    setNewBoardTitle('');
                    setNewBoardBg(activeBoard.background);
                    setNewBoardModalOpen(true);
                  }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Создать новую</span>
                </GlassButton>
                <button
                  type="button"
                  aria-label="Закрыть панель досок"
                  onClick={() => {
                    setBoardManagerOpen(false);
                    setRenamingBoardId(null);
                  }}
                  className="p-1.5 rounded-full hover:opacity-80 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--glass-surface-subtle)',
                    color: 'var(--ink-secondary)',
                  }}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[340px] overflow-y-auto pr-1">
              {state.boards.map((b) => {
                const isCurrent = b.id === activeBoard.id;
                const isRenaming = renamingBoardId === b.id;

                return (
                  <div
                    key={b.id}
                    data-testid={`board-manager-item-${b.id}`}
                    onClick={() => {
                      if (isRenaming) return;
                      setActiveBoard(b.id);
                      setBoardManagerOpen(false);
                    }}
                    className="group glass-specular-rim glass-interactive rounded-[16px] p-3 transition-all cursor-pointer flex flex-col justify-between gap-2.5"
                    style={{
                      backgroundColor: isCurrent
                        ? 'var(--accent-soft)'
                        : 'var(--glass-surface-subtle)',
                      border: `1px solid ${
                        isCurrent ? 'var(--accent-primary)' : 'var(--glass-border)'
                      }`,
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      {isRenaming ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            handleRenameBoard(b.id, renameDraft);
                          }}
                          onClick={(e) => e.stopPropagation()}
                          className="flex-1 flex items-center gap-1.5"
                        >
                          <input
                            type="text"
                            autoFocus
                            data-testid={`board-manager-rename-input-${b.id}`}
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') {
                                e.stopPropagation();
                                setRenamingBoardId(null);
                              }
                            }}
                            className="glass-input flex-1 px-2.5 py-1 text-xs font-medium"
                          />
                          <button
                            type="submit"
                            aria-label="Сохранить название"
                            className="p-1.5 rounded-[10px] cursor-pointer"
                            style={{
                              backgroundColor: 'var(--accent-primary)',
                              color: 'var(--accent-primary-ink)',
                            }}
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        </form>
                      ) : (
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm font-semibold truncate">{b.title}</span>
                            {isCurrent && (
                              <span
                                className="text-[10px] px-2 py-0.5 rounded-full font-medium shrink-0"
                                style={{
                                  backgroundColor: 'var(--accent-primary)',
                                  color: 'var(--accent-primary-ink)',
                                }}
                              >
                                Активна
                              </span>
                            )}
                          </div>
                          <div
                            className="flex flex-wrap items-center gap-2 mt-1 text-[11px]"
                            style={{ color: 'var(--ink-secondary)' }}
                          >
                            <span>{BACKGROUND_LABELS[b.background]}</span>
                            <span>·</span>
                            <span className="tabular-nums">{b.elements.length} элем.</span>
                            <span>·</span>
                            <span>{formatBoardUpdatedAt(b.updatedAt)}</span>
                          </div>
                        </div>
                      )}
                    </div>

                    {!isRenaming && (
                      <div
                        className="flex items-center justify-end gap-1 pt-1 border-t"
                        style={{ borderColor: 'var(--glass-border)' }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          data-testid={`board-manager-rename-${b.id}`}
                          onClick={() => {
                            setRenamingBoardId(b.id);
                            setRenameDraft(b.title);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-[9px] text-[11px] font-medium hover:opacity-85 cursor-pointer"
                          style={{
                            backgroundColor: 'var(--glass-surface)',
                            color: 'var(--ink-secondary)',
                          }}
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Переименовать</span>
                        </button>

                        <button
                          type="button"
                          data-testid={`board-manager-duplicate-${b.id}`}
                          onClick={() => handleDuplicateBoard(b)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-[9px] text-[11px] font-medium hover:opacity-85 cursor-pointer"
                          style={{
                            backgroundColor: 'var(--glass-surface)',
                            color: 'var(--ink-secondary)',
                          }}
                        >
                          <Copy className="w-3 h-3" />
                          <span>Дублировать</span>
                        </button>

                        {state.boards.length > 1 && (
                          <button
                            type="button"
                            data-testid={`board-manager-delete-${b.id}`}
                            onClick={() => deleteBoard(b.id)}
                            title="Удалить доску"
                            aria-label={`Удалить доску ${b.title}`}
                            className="p-1.5 rounded-[9px] hover:opacity-85 cursor-pointer"
                            style={{
                              backgroundColor: 'var(--semantic-danger-soft)',
                              color: 'var(--semantic-danger)',
                            }}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Contextual Floating Style Bar */}
        {showContextualBar && (
          <div
            {...contextBarSpecular}
            className="pointer-events-auto board-animate-pop glass-refract-bar glass-specular-track px-3 py-1.5 flex flex-wrap items-center gap-2 text-xs"
          >
            {/* Ink Colors */}
            <div className="flex items-center gap-1">
              {INK_SWATCHES.map((sw) => {
                const active = strokeColor.toLowerCase() === sw.value.toLowerCase();
                return (
                  <button
                    key={sw.value}
                    type="button"
                    title={sw.label}
                    aria-label={sw.label}
                    onClick={() => applyColorToSelection(sw.value)}
                    className="w-5 h-5 rounded-full transition-transform hover:scale-110 cursor-pointer flex items-center justify-center"
                    style={{
                      backgroundColor: sw.value,
                      boxShadow: active ? '0 0 0 2px var(--bg-canvas), 0 0 0 3.5px var(--accent-primary)' : 'none',
                    }}
                  />
                );
              })}
            </div>

            {/* Sticky Swatches when sticky active or selected */}
            {(activeTool === 'sticky' || selectedElements.some((el) => el.type === 'sticky')) && (
              <>
                <div className="h-4 w-px" style={{ backgroundColor: 'var(--glass-border)' }} />
                <div className="flex items-center gap-1">
                  {STICKY_SWATCHES.map((sw) => (
                    <button
                      key={sw.value}
                      type="button"
                      title={`Стикер: ${sw.label}`}
                      onClick={() => applyStickyColorToSelection(sw.value)}
                      className="w-5 h-5 rounded-[6px] border transition-transform hover:scale-110 cursor-pointer"
                      style={{
                        backgroundColor: sw.value,
                        borderColor:
                          stickyColor === sw.value ? 'var(--accent-primary)' : 'var(--glass-border-strong)',
                      }}
                    />
                  ))}
                </div>
              </>
            )}

            {/* Stroke Width */}
            {(activeTool === 'pen' ||
              activeTool === 'highlighter' ||
              activeTool === 'line' ||
              activeTool === 'arrow' ||
              activeTool === 'rect' ||
              activeTool === 'circle' ||
              selectedElements.some(
                (el) =>
                  el.type === 'stroke' ||
                  el.type === 'line' ||
                  el.type === 'arrow' ||
                  el.type === 'rect' ||
                  el.type === 'circle'
              )) && (
              <>
                <div className="h-4 w-px" style={{ backgroundColor: 'var(--glass-border)' }} />
                <label className="flex items-center gap-1.5" style={{ color: 'var(--ink-secondary)' }}>
                  <span>Толщина</span>
                  <input
                    type="range"
                    min={1.5}
                    max={12}
                    step={0.5}
                    value={strokeWidth}
                    onChange={(e) => applyWidthToSelection(Number(e.target.value))}
                    className="w-16 accent-[var(--accent-primary)] cursor-pointer"
                  />
                  <span className="tabular-nums w-6 text-right">{strokeWidth}</span>
                </label>
              </>
            )}

            {/* Selected 3D Shape Controls */}
            {singleSelectedShape3D && (
              <>
                <div className="h-4 w-px" style={{ backgroundColor: 'var(--glass-border)' }} />
                <select
                  aria-label="Тип 3D-фигуры"
                  value={singleSelectedShape3D.kind}
                  onChange={(e) =>
                    updateSelectedShape3D({ kind: e.target.value as Shape3DKind })
                  }
                  className="glass-input text-xs px-2 py-1 cursor-pointer"
                >
                  {ALL_SHAPE_3D_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {SHAPE_3D_LABELS[k]}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() =>
                    updateSelectedShape3D({ wireframeOnly: !singleSelectedShape3D.wireframeOnly })
                  }
                  className="px-2 py-1 rounded-[10px] font-medium cursor-pointer"
                  style={{
                    backgroundColor: singleSelectedShape3D.wireframeOnly
                      ? 'var(--accent-soft)'
                      : 'var(--glass-surface-subtle)',
                    color: singleSelectedShape3D.wireframeOnly
                      ? 'var(--accent-primary)'
                      : 'var(--ink-secondary)',
                  }}
                >
                  {singleSelectedShape3D.wireframeOnly ? 'Каркас' : 'Грани'}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    updateSelectedShape3D({
                      showHiddenEdges: !singleSelectedShape3D.showHiddenEdges,
                    })
                  }
                  className="px-2 py-1 rounded-[10px] font-medium cursor-pointer"
                  style={{
                    backgroundColor: singleSelectedShape3D.showHiddenEdges
                      ? 'var(--accent-soft)'
                      : 'var(--glass-surface-subtle)',
                    color: singleSelectedShape3D.showHiddenEdges
                      ? 'var(--accent-primary)'
                      : 'var(--ink-secondary)',
                  }}
                >
                  Пунктир рёбер
                </button>

                <button
                  type="button"
                  title="Сбросить ракурс (Изометрия)"
                  onClick={() =>
                    updateSelectedShape3D({ rotX: 0.42, rotY: 0.65, rotZ: 0 })
                  }
                  className="p-1 rounded-[8px] hover:opacity-80 cursor-pointer"
                  style={{ color: 'var(--ink-secondary)' }}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </>
            )}

            {/* Selection Actions: Lock, Layering, Duplicate, Delete */}
            {selectedElements.length > 0 && (
              <>
                <div className="h-4 w-px" style={{ backgroundColor: 'var(--glass-border)' }} />
                <button
                  type="button"
                  onClick={toggleLockSelection}
                  title={
                    selectedElements.every((el) => el.locked)
                      ? 'Открепить элемент'
                      : 'Закрепить элемент (удобно для PDF)'
                  }
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-[10px] font-medium cursor-pointer"
                  style={{
                    backgroundColor: selectedElements.some((el) => el.locked)
                      ? 'var(--accent-soft)'
                      : 'var(--glass-surface-subtle)',
                    color: selectedElements.some((el) => el.locked)
                      ? 'var(--accent-primary)'
                      : 'var(--ink-secondary)',
                  }}
                >
                  {selectedElements.every((el) => el.locked) ? (
                    <>
                      <Unlock className="w-3.5 h-3.5" />
                      <span>Открепить</span>
                    </>
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5" />
                      <span>Закрепить</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  title="На передний план"
                  onClick={() => reorderSelection('front')}
                  className="p-1.5 rounded-[10px] hover:opacity-80 cursor-pointer"
                  style={{ color: 'var(--ink-secondary)' }}
                >
                  <BringToFront className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  title="На задний план"
                  onClick={() => reorderSelection('back')}
                  className="p-1.5 rounded-[10px] hover:opacity-80 cursor-pointer"
                  style={{ color: 'var(--ink-secondary)' }}
                >
                  <SendToBack className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  title="Дублировать (Ctrl+D)"
                  onClick={() => {
                    const maxZ = activeBoard.elements.reduce((m, el) => Math.max(m, el.zIndex), 0);
                    let z = maxZ + 1;
                    const clones = selectedElements.map((el) => ({
                      ...translateElement(el, 24, 24),
                      id: createId('b-dup'),
                      locked: false,
                      zIndex: z++,
                    }));
                    commitElements([...activeBoard.elements, ...clones]);
                    setSelectedIds(clones.map((c) => c.id));
                  }}
                  className="p-1.5 rounded-[10px] hover:opacity-80 cursor-pointer"
                  style={{ color: 'var(--ink-secondary)' }}
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  title="Удалить выбранное (Del)"
                  onClick={deleteSelection}
                  className="p-1.5 rounded-[10px] hover:opacity-80 cursor-pointer"
                  style={{ color: 'var(--semantic-danger)' }}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* Left Floating Tool Dock */}
      <div className="absolute left-3 top-1/2 -translate-y-1/2 z-20 flex items-center gap-2">
        <div
          {...toolDockSpecular}
          className="glass-refract-dock glass-specular-track p-1.5 flex flex-col items-center gap-1"
        >
          {toolButtons.map((tool, index) => {
            const Icon = tool.icon;
            const active = activeTool === tool.id;
            const showDivider = index === 2 || index === 5 || index === 10;

            return (
              <React.Fragment key={tool.id}>
                {showDivider && (
                  <div
                    className="w-6 h-px my-0.5"
                    style={{ backgroundColor: 'var(--glass-border)' }}
                  />
                )}
                <button
                  type="button"
                  data-testid={tool.testId}
                  title={`${tool.label} (${tool.shortcut})`}
                  aria-label={tool.label}
                  aria-pressed={active}
                  onClick={() => {
                    if (tool.id === 'shape3d') {
                      setActiveTool('shape3d');
                      setShape3DPopoverOpen((prev) => !prev);
                    } else {
                      setActiveTool(tool.id);
                      setShape3DPopoverOpen(false);
    setBoardManagerOpen(false);
    setRenamingBoardId(null);
                    }
                  }}
                  className="w-9 h-9 rounded-[12px] flex items-center justify-center transition-all cursor-pointer relative"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--accent-primary)',
                          color: 'var(--accent-primary-ink)',
                          boxShadow: '0 6px 16px -4px var(--accent-ring)',
                        }
                      : {
                          backgroundColor: 'transparent',
                          color: 'var(--ink-secondary)',
                        }
                  }
                >
                  <Icon className="w-4 h-4" />
                </button>
              </React.Fragment>
            );
          })}
        </div>

        {/* 3D Shape Picker Popover */}
        {shape3DPopoverOpen && (
          <div className="board-animate-pop glass-panel-elevated p-3 w-[236px] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold flex items-center gap-1.5">
                <Shapes className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
                3D-тела и геометрия
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {ALL_SHAPE_3D_KINDS.map((kind) => {
                const selected = activeShape3DKind === kind;
                return (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => {
                      setActiveShape3DKind(kind);
                      setActiveTool('shape3d');
                    }}
                    className="flex items-center gap-2 px-2.5 py-2 rounded-[12px] text-xs font-medium text-left transition-all cursor-pointer"
                    style={
                      selected
                        ? {
                            backgroundColor: 'var(--accent-soft)',
                            color: 'var(--accent-primary)',
                            border: '1px solid var(--accent-primary)',
                          }
                        : {
                            backgroundColor: 'var(--glass-surface-subtle)',
                            color: 'var(--ink-primary)',
                            border: '1px solid var(--glass-border)',
                          }
                    }
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="w-4 h-4 shrink-0"
                    >
                      <path d={SHAPE_3D_PREVIEW_PATHS[kind]} />
                    </svg>
                    <span className="truncate">{SHAPE_3D_LABELS[kind]}</span>
                  </button>
                );
              })}
            </div>

            <div
              className="pt-2 border-t space-y-1.5 text-xs"
              style={{ borderColor: 'var(--glass-border)' }}
            >
              <button
                type="button"
                onClick={() => setShape3DWireframe((v) => !v)}
                className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-[10px] cursor-pointer"
                style={{
                  backgroundColor: 'var(--glass-surface-subtle)',
                  color: 'var(--ink-primary)',
                }}
              >
                <span>Только каркас</span>
                <span
                  className="w-4 h-4 rounded flex items-center justify-center"
                  style={{
                    backgroundColor: shape3DWireframe ? 'var(--accent-primary)' : 'transparent',
                    border: '1px solid var(--glass-border-strong)',
                    color: 'var(--accent-primary-ink)',
                  }}
                >
                  {shape3DWireframe && <Check className="w-3 h-3" />}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setShape3DShowHidden((v) => !v)}
                className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-[10px] cursor-pointer"
                style={{
                  backgroundColor: 'var(--glass-surface-subtle)',
                  color: 'var(--ink-primary)',
                }}
              >
                <span>Скрытые рёбра (пунктир)</span>
                <span
                  className="w-4 h-4 rounded flex items-center justify-center"
                  style={{
                    backgroundColor: shape3DShowHidden ? 'var(--accent-primary)' : 'transparent',
                    border: '1px solid var(--glass-border-strong)',
                    color: 'var(--accent-primary-ink)',
                  }}
                >
                  {shape3DShowHidden && <Check className="w-3 h-3" />}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom-Right Zoom Pill & Minimap */}
      <div className="absolute bottom-3 right-3 z-20 flex flex-col items-end gap-2">
        {minimapOpen && (
          <div className="board-animate-pop glass-panel-elevated p-2">
            <canvas
              ref={minimapCanvasRef}
              width={184}
              height={118}
              onClick={handleMinimapClick}
              title="Нажмите на область мини-карты для перехода"
              className="rounded-[12px] cursor-pointer block"
              style={{ border: '1px solid var(--glass-border)' }}
            />
          </div>
        )}

        <div
          {...zoomPillSpecular}
          className="glass-refract-pill glass-specular-track px-2 py-1.5 flex items-center gap-1 text-xs"
        >
          <button
            type="button"
            data-testid="board-zoom-out"
            aria-label="Уменьшить масштаб"
            onClick={() => applyZoom(viewportRef.current.zoom / 1.2)}
            className="p-1.5 rounded-[10px] hover:opacity-80 cursor-pointer"
            style={{ color: 'var(--ink-primary)' }}
          >
            <Minus className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            data-testid="board-zoom-reset"
            onClick={handleResetZoom}
            title="Сбросить масштаб к 100%"
            className="px-2 py-1 rounded-[10px] font-medium tabular-nums min-w-[50px] text-center hover:opacity-80 cursor-pointer"
            style={{
              backgroundColor: 'var(--glass-surface-subtle)',
              color: 'var(--ink-primary)',
            }}
          >
            {zoomDisplay}%
          </button>

          <button
            type="button"
            data-testid="board-zoom-in"
            aria-label="Увеличить масштаб"
            onClick={() => applyZoom(viewportRef.current.zoom * 1.2)}
            className="p-1.5 rounded-[10px] hover:opacity-80 cursor-pointer"
            style={{ color: 'var(--ink-primary)' }}
          >
            <Plus className="w-3.5 h-3.5" />
          </button>

          <div className="h-4 w-px mx-0.5" style={{ backgroundColor: 'var(--glass-border)' }} />

          <button
            type="button"
            data-testid="board-zoom-fit"
            onClick={handleFitContent}
            title="Вписать все элементы в экран"
            className="p-1.5 rounded-[10px] hover:opacity-80 cursor-pointer"
            style={{ color: 'var(--ink-secondary)' }}
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            data-testid="board-minimap-toggle"
            onClick={() => setMinimapOpen((v) => !v)}
            title="Мини-карта доски"
            className="p-1.5 rounded-[10px] transition-colors cursor-pointer"
            style={
              minimapOpen
                ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent-primary)' }
                : { color: 'var(--ink-secondary)' }
            }
          >
            <MapIcon className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* PDF Import Progress Pill */}
      {importProgress && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-30 glass-refract-pill px-4 py-2 text-xs font-medium flex items-center gap-2.5">
          <span
            className="w-2.5 h-2.5 rounded-full animate-pulse"
            style={{ backgroundColor: 'var(--accent-primary)' }}
          />
          <span>
            {importProgress.stage === 'reading'
              ? `Чтение ${importProgress.fileName}…`
              : `Импорт ${importProgress.fileName}: стр. ${importProgress.currentPage} из ${importProgress.totalPages}`}
          </span>
        </div>
      )}

      {/* Subtle Toast Pill */}
      {toastMsg && !importProgress && (
        <div
          className="absolute bottom-4 left-1/2 -translate-x-1/2 z-30 glass-refract-pill px-4 py-2 text-xs font-medium"
          style={{ color: 'var(--ink-primary)' }}
        >
          {toastMsg}
        </div>
      )}

      {/* Drag & Drop File Overlay */}
      {isDragOver && (
        <div
          className="pointer-events-none absolute inset-3 z-30 rounded-[18px] flex items-center justify-center"
          style={{
            backgroundColor: 'var(--accent-soft)',
            border: '2px dashed var(--accent-primary)',
            backdropFilter: 'blur(6px)',
          }}
        >
          <div className="glass-panel-elevated px-6 py-4 text-sm font-medium text-center">
            Отпустите PDF, изображение или конспект (.md / .txt),
            <br />
            чтобы распаковать прямо на доску
          </div>
        </div>
      )}

      {/* Create New Board Modal */}
      <GlassModal
        open={newBoardModalOpen}
        onClose={() => setNewBoardModalOpen(false)}
        title="Новая учебная доска"
        subtitle="Выберите название и тип бумажной сетки"
        maxWidth="max-w-md"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const title = newBoardTitle.trim() || `Доска ${state.boards.length + 1}`;
            createBoard(title, newBoardBg);
            setNewBoardModalOpen(false);
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ink-secondary)' }}>
              Название доски
            </label>
            <input
              type="text"
              autoFocus
              data-testid="board-new-title-input"
              value={newBoardTitle}
              onChange={(e) => setNewBoardTitle(e.target.value)}
              placeholder="Например: Стереометрия · Подготовка к зачёту"
              className="glass-input w-full px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ink-secondary)' }}>
              Разметка листа
            </label>
            <div className="grid grid-cols-3 gap-2">
              {ALL_BACKGROUNDS.map((bg) => (
                <button
                  key={bg}
                  type="button"
                  onClick={() => setNewBoardBg(bg)}
                  className="px-2.5 py-2 rounded-[12px] text-xs font-medium transition-all cursor-pointer"
                  style={
                    newBoardBg === bg
                      ? {
                          backgroundColor: 'var(--accent-soft)',
                          color: 'var(--accent-primary)',
                          border: '1px solid var(--accent-primary)',
                        }
                      : {
                          backgroundColor: 'var(--glass-surface-subtle)',
                          color: 'var(--ink-secondary)',
                          border: '1px solid var(--glass-border)',
                        }
                  }
                >
                  {BACKGROUND_LABELS[bg]}
                </button>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <GlassButton type="button" variant="ghost" onClick={() => setNewBoardModalOpen(false)}>
              Отмена
            </GlassButton>
            <GlassButton type="submit" variant="primary" data-testid="board-new-submit-btn">
              Создать доску
            </GlassButton>
          </div>
        </form>
      </GlassModal>

      {/* Doc Card Modal Editor */}
      <GlassModal
        open={Boolean(editingDocModal)}
        onClose={() => setEditingDocModal(null)}
        title="Редактирование карточки конспекта"
        maxWidth="max-w-lg"
      >
        {editingDocModal && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              commitElements(
                activeBoard.elements.map((el) =>
                  el.id === editingDocModal.id ? editingDocModal : el
                )
              );
              setEditingDocModal(null);
            }}
            className="space-y-4"
          >
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ink-secondary)' }}>
                Заголовок
              </label>
              <input
                type="text"
                value={editingDocModal.title}
                onChange={(e) =>
                  setEditingDocModal((curr) => (curr ? { ...curr, title: e.target.value } : null))
                }
                className="glass-input w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ink-secondary)' }}>
                Текст карточки
              </label>
              <textarea
                rows={7}
                value={editingDocModal.content}
                onChange={(e) =>
                  setEditingDocModal((curr) =>
                    curr ? { ...curr, content: e.target.value } : null
                  )
                }
                className="glass-input w-full px-3 py-2 text-sm resize-y"
              />
            </div>
            <div className="flex justify-end gap-2">
              <GlassButton type="button" variant="ghost" onClick={() => setEditingDocModal(null)}>
                Отмена
              </GlassButton>
              <GlassButton type="submit" variant="primary">
                Сохранить
              </GlassButton>
            </div>
          </form>
        )}
      </GlassModal>
    </div>
  );
};
