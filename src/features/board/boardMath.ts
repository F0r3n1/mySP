import type {
  BoardElement,
  BoardPoint,
  BoardViewport,
  BoundingBox,
} from '../../types/domain';

export const MIN_ZOOM = 0.15;
export const MAX_ZOOM = 4.0;
export const DEFAULT_GRID_SIZE = 24;

export interface HistoryState<T> {
  past: T[];
  present: T;
  future: T[];
}

export function createHistoryState<T>(present: T): HistoryState<T> {
  return { past: [], present, future: [] };
}

export function pushHistory<T>(
  history: HistoryState<T>,
  next: T,
  maxEntries: number = 60
): HistoryState<T> {
  if (Object.is(history.present, next)) return history;
  const past = [...history.past, history.present];
  if (past.length > maxEntries) {
    past.splice(0, past.length - maxEntries);
  }
  return {
    past,
    present: next,
    future: [],
  };
}

export function undoHistory<T>(history: HistoryState<T>): HistoryState<T> {
  if (history.past.length === 0) return history;
  const previous = history.past[history.past.length - 1];
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
  };
}

export function redoHistory<T>(history: HistoryState<T>): HistoryState<T> {
  if (history.future.length === 0) return history;
  const next = history.future[0];
  return {
    past: [...history.past, history.present],
    present: next,
    future: history.future.slice(1),
  };
}

export function canUndo<T>(history: HistoryState<T>): boolean {
  return history.past.length > 0;
}

export function canRedo<T>(history: HistoryState<T>): boolean {
  return history.future.length > 0;
}

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

export function screenToWorld(
  screenX: number,
  screenY: number,
  viewport: BoardViewport
): BoardPoint {
  const z = Math.max(MIN_ZOOM, viewport.zoom || 1);
  return {
    x: (screenX - viewport.x) / z,
    y: (screenY - viewport.y) / z,
  };
}

export function worldToScreen(
  worldX: number,
  worldY: number,
  viewport: BoardViewport
): BoardPoint {
  const z = Math.max(MIN_ZOOM, viewport.zoom || 1);
  return {
    x: worldX * z + viewport.x,
    y: worldY * z + viewport.y,
  };
}

export function zoomAtPoint(
  viewport: BoardViewport,
  screenX: number,
  screenY: number,
  targetZoom: number
): BoardViewport {
  const nextZoom = clampZoom(targetZoom);
  const worldPos = screenToWorld(screenX, screenY, viewport);
  return {
    zoom: nextZoom,
    x: screenX - worldPos.x * nextZoom,
    y: screenY - worldPos.y * nextZoom,
  };
}

export function snapValue(value: number, gridSize: number = DEFAULT_GRID_SIZE): number {
  const safeStep = Math.max(1, gridSize);
  return Math.round(value / safeStep) * safeStep;
}

export function snapPoint(
  point: BoardPoint,
  enabled: boolean,
  gridSize: number = DEFAULT_GRID_SIZE
): BoardPoint {
  if (!enabled) return point;
  return {
    ...point,
    x: snapValue(point.x, gridSize),
    y: snapValue(point.y, gridSize),
  };
}

export function normalizeBoxDimensions(
  x: number,
  y: number,
  width: number,
  height: number
): { x: number; y: number; width: number; height: number } {
  const nx = width < 0 ? x + width : x;
  const ny = height < 0 ? y + height : y;
  return {
    x: nx,
    y: ny,
    width: Math.abs(width),
    height: Math.abs(height),
  };
}

export function computePointsBoundingBox(
  points: BoardPoint[],
  padding: number = 0
): BoundingBox {
  if (points.length === 0) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pt of points) {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }
  return {
    minX: minX - padding,
    minY: minY - padding,
    maxX: maxX + padding,
    maxY: maxY + padding,
  };
}

export function getElementBoundingBox(el: BoardElement): BoundingBox {
  switch (el.type) {
    case 'stroke': {
      const pad = Math.max(2, el.width * 0.5);
      if (el.bbox && Number.isFinite(el.bbox.minX)) {
        return {
          minX: el.bbox.minX - pad,
          minY: el.bbox.minY - pad,
          maxX: el.bbox.maxX + pad,
          maxY: el.bbox.maxY + pad,
        };
      }
      return computePointsBoundingBox(el.points, pad);
    }
    case 'line':
    case 'arrow': {
      const pad = Math.max(4, el.strokeWidth * 0.5 + (el.type === 'arrow' ? 8 : 2));
      return {
        minX: Math.min(el.x1, el.x2) - pad,
        minY: Math.min(el.y1, el.y2) - pad,
        maxX: Math.max(el.x1, el.x2) + pad,
        maxY: Math.max(el.y1, el.y2) + pad,
      };
    }
    case 'rect':
    case 'circle': {
      const box = normalizeBoxDimensions(el.x, el.y, el.width, el.height);
      const pad = Math.max(1, el.strokeWidth * 0.5);
      return {
        minX: box.x - pad,
        minY: box.y - pad,
        maxX: box.x + box.width + pad,
        maxY: box.y + box.height + pad,
      };
    }
    case 'shape3d':
    case 'sticky':
    case 'text':
    case 'pdf-page':
    case 'image':
    case 'doc-card': {
      const box = normalizeBoxDimensions(el.x, el.y, el.width, el.height);
      return {
        minX: box.x,
        minY: box.y,
        maxX: box.x + box.width,
        maxY: box.y + box.height,
      };
    }
  }
}

export function boxesIntersect(a: BoundingBox, b: BoundingBox): boolean {
  return a.maxX >= b.minX && a.minX <= b.maxX && a.maxY >= b.minY && a.minY <= b.maxY;
}

export function getViewportWorldBounds(
  viewport: BoardViewport,
  canvasWidth: number,
  canvasHeight: number,
  screenMargin: number = 0
): BoundingBox {
  const z = Math.max(MIN_ZOOM, viewport.zoom || 1);
  return {
    minX: (-viewport.x - screenMargin) / z,
    minY: (-viewport.y - screenMargin) / z,
    maxX: (canvasWidth - viewport.x + screenMargin) / z,
    maxY: (canvasHeight - viewport.y + screenMargin) / z,
  };
}

export function isBoxVisible(
  bbox: BoundingBox,
  viewport: BoardViewport,
  canvasWidth: number,
  canvasHeight: number,
  screenMargin: number = 32
): boolean {
  if (canvasWidth <= 0 || canvasHeight <= 0) return false;
  const viewBox = getViewportWorldBounds(viewport, canvasWidth, canvasHeight, screenMargin);
  return boxesIntersect(bbox, viewBox);
}

export function pointToSegmentDistance(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-9) {
    return Math.hypot(px - x1, py - y1);
  }
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  return Math.hypot(px - projX, py - projY);
}

export function hitTestElement(
  el: BoardElement,
  worldX: number,
  worldY: number,
  tolerance: number = 8
): boolean {
  switch (el.type) {
    case 'stroke': {
      const bbox = getElementBoundingBox(el);
      const effTol = Math.max(tolerance, el.width * 0.5 + 4);
      if (
        worldX < bbox.minX - effTol ||
        worldX > bbox.maxX + effTol ||
        worldY < bbox.minY - effTol ||
        worldY > bbox.maxY + effTol
      ) {
        return false;
      }
      if (el.points.length === 0) return false;
      if (el.points.length === 1) {
        return Math.hypot(worldX - el.points[0].x, worldY - el.points[0].y) <= effTol;
      }
      for (let i = 1; i < el.points.length; i++) {
        const prev = el.points[i - 1];
        const curr = el.points[i];
        if (pointToSegmentDistance(worldX, worldY, prev.x, prev.y, curr.x, curr.y) <= effTol) {
          return true;
        }
      }
      return false;
    }
    case 'line':
    case 'arrow': {
      const effTol = Math.max(tolerance, el.strokeWidth * 0.5 + 6);
      return pointToSegmentDistance(worldX, worldY, el.x1, el.y1, el.x2, el.y2) <= effTol;
    }
    case 'circle': {
      const box = normalizeBoxDimensions(el.x, el.y, el.width, el.height);
      const rx = box.width * 0.5 + tolerance;
      const ry = box.height * 0.5 + tolerance;
      if (rx <= 0 || ry <= 0) return false;
      const cx = box.x + box.width * 0.5;
      const cy = box.y + box.height * 0.5;
      const nx = (worldX - cx) / rx;
      const ny = (worldY - cy) / ry;
      return nx * nx + ny * ny <= 1;
    }
    case 'rect':
    case 'shape3d':
    case 'sticky':
    case 'text':
    case 'pdf-page':
    case 'image':
    case 'doc-card': {
      const box = normalizeBoxDimensions(el.x, el.y, el.width, el.height);
      return (
        worldX >= box.x - tolerance &&
        worldX <= box.x + box.width + tolerance &&
        worldY >= box.y - tolerance &&
        worldY <= box.y + box.height + tolerance
      );
    }
  }
}

export function findTopElementAt(
  elements: BoardElement[],
  worldX: number,
  worldY: number,
  options?: { includeLocked?: boolean; tolerance?: number }
): BoardElement | null {
  const includeLocked = options?.includeLocked ?? true;
  const tolerance = options?.tolerance ?? 8;
  const sortedDesc = [...elements].sort((a, b) => b.zIndex - a.zIndex);

  if (!includeLocked) {
    for (const el of sortedDesc) {
      if (el.locked) continue;
      if (hitTestElement(el, worldX, worldY, tolerance)) {
        return el;
      }
    }
    return null;
  }

  // Prefer unlocked elements first so strokes on top of locked PDFs are always hit first
  for (const el of sortedDesc) {
    if (el.locked) continue;
    if (hitTestElement(el, worldX, worldY, tolerance)) {
      return el;
    }
  }
  for (const el of sortedDesc) {
    if (!el.locked) continue;
    if (hitTestElement(el, worldX, worldY, tolerance)) {
      return el;
    }
  }
  return null;
}

export function findElementsInRect(
  elements: BoardElement[],
  rect: BoundingBox,
  options?: { includeLocked?: boolean }
): BoardElement[] {
  const includeLocked = options?.includeLocked ?? false;
  return elements.filter((el) => {
    if (!includeLocked && el.locked) return false;
    return boxesIntersect(getElementBoundingBox(el), rect);
  });
}

export function computeContentBoundingBox(elements: BoardElement[]): BoundingBox | null {
  if (elements.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const el of elements) {
    const box = getElementBoundingBox(el);
    if (box.minX < minX) minX = box.minX;
    if (box.minY < minY) minY = box.minY;
    if (box.maxX > maxX) maxX = box.maxX;
    if (box.maxY > maxY) maxY = box.maxY;
  }
  return { minX, minY, maxX, maxY };
}

export function fitViewportToElements(
  elements: BoardElement[],
  canvasWidth: number,
  canvasHeight: number,
  padding: number = 80
): BoardViewport {
  const safeW = Math.max(120, canvasWidth);
  const safeH = Math.max(120, canvasHeight);
  const content = computeContentBoundingBox(elements);
  if (!content) {
    return { x: Math.round(safeW * 0.1), y: Math.round(safeH * 0.1), zoom: 1 };
  }
  const contentW = Math.max(60, content.maxX - content.minX);
  const contentH = Math.max(60, content.maxY - content.minY);
  const availW = Math.max(80, safeW - padding * 2);
  const availH = Math.max(80, safeH - padding * 2);
  const zoom = clampZoom(Math.min(availW / contentW, availH / contentH, 1.35));
  const cx = (content.minX + content.maxX) * 0.5;
  const cy = (content.minY + content.maxY) * 0.5;

  return {
    zoom,
    x: safeW * 0.5 - cx * zoom,
    y: safeH * 0.5 - cy * zoom,
  };
}

/**
 * Generates smooth interpolated stroke points via Centripetal Catmull-Rom spline
 * for crisp natural handwriting & geometric analysis.
 */
export function interpolateCatmullRom(
  points: BoardPoint[],
  subdivisions: number = 4
): BoardPoint[] {
  if (points.length <= 2) return [...points];
  const result: BoardPoint[] = [points[0]];
  const steps = Math.max(2, subdivisions);

  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];

    for (let step = 1; step <= steps; step++) {
      const t = step / steps;
      const t2 = t * t;
      const t3 = t2 * t;

      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y =
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      result.push({ x, y });
    }
  }
  return result;
}

/**
 * Draws a smooth freehand ink stroke using quadratic Bezier midpoint interpolation.
 */
export function drawSmoothStroke(
  ctx: CanvasRenderingContext2D,
  points: BoardPoint[],
  color: string,
  width: number,
  opacity: number
): void {
  if (points.length === 0) return;

  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (points.length === 1) {
    ctx.beginPath();
    ctx.arc(points[0].x, points[0].y, Math.max(1, width * 0.5), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);

  if (points.length === 2) {
    ctx.lineTo(points[1].x, points[1].y);
    ctx.stroke();
    ctx.restore();
    return;
  }

  for (let i = 1; i < points.length - 1; i++) {
    const midX = (points[i].x + points[i + 1].x) * 0.5;
    const midY = (points[i].y + points[i + 1].y) * 0.5;
    ctx.quadraticCurveTo(points[i].x, points[i].y, midX, midY);
  }

  const last = points[points.length - 1];
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
  ctx.restore();
}

export function translateElement(el: BoardElement, dx: number, dy: number): BoardElement {
  switch (el.type) {
    case 'stroke':
      return {
        ...el,
        points: el.points.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })),
        bbox: {
          minX: el.bbox.minX + dx,
          minY: el.bbox.minY + dy,
          maxX: el.bbox.maxX + dx,
          maxY: el.bbox.maxY + dy,
        },
      };
    case 'line':
    case 'arrow':
      return {
        ...el,
        x1: el.x1 + dx,
        y1: el.y1 + dy,
        x2: el.x2 + dx,
        y2: el.y2 + dy,
      };
    case 'rect':
    case 'circle':
    case 'shape3d':
    case 'sticky':
    case 'text':
    case 'pdf-page':
    case 'image':
    case 'doc-card':
      return {
        ...el,
        x: el.x + dx,
        y: el.y + dy,
      };
  }
}
