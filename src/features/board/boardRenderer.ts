import {
  computeContentBoundingBox,
  drawSmoothStroke,
  getViewportWorldBounds,
  normalizeBoxDimensions,
  worldToScreen,
} from './boardMath';
import { drawShape3D } from './geometry3d';
import type {
  BoardBackground,
  BoardBoxShapeElement,
  BoardDocCardElement,
  BoardElement,
  BoardLineElement,
  BoardMediaElement,
  BoardStickyElement,
  BoardTextElement,
  BoardViewport,
  StudyBoard,
  ThemeMode,
} from '../../types/domain';

export interface BoardPalette {
  paper: string;
  gridMinor: string;
  gridMajor: string;
  marginLine: string;
  inkDefault: string;
  inkSecondary: string;
  inkMuted: string;
  accent: string;
  accentSoft: string;
  cardSurface: string;
  cardBorder: string;
}

export const BACKGROUND_LABELS: Record<BoardBackground, string> = {
  blank: 'Чистый лист',
  dots: 'Точки',
  grid: 'Клетка',
  ruled: 'Линейка',
  isometric: 'Изометрия',
  cornell: 'Корнелл',
};

export const ALL_BACKGROUNDS: BoardBackground[] = [
  'blank',
  'dots',
  'grid',
  'ruled',
  'isometric',
  'cornell',
];

export function resolveBoardPalette(theme: ThemeMode): BoardPalette {
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const styles = getComputedStyle(document.documentElement);
    const getVar = (name: string, fallback: string) => {
      const val = styles.getPropertyValue(name).trim();
      return val || fallback;
    };
    if (theme === 'dark') {
      return {
        paper: getVar('--board-paper', '#1e2024'),
        gridMinor: getVar('--board-grid-minor', 'rgba(255, 255, 255, 0.06)'),
        gridMajor: getVar('--board-grid-major', 'rgba(255, 255, 255, 0.12)'),
        marginLine: getVar('--board-margin-line', 'rgba(207, 118, 110, 0.32)'),
        inkDefault: getVar('--board-ink-default', '#ececef'),
        inkSecondary: getVar('--ink-secondary', '#a1a4ab'),
        inkMuted: getVar('--ink-muted', '#6f737c'),
        accent: getVar('--accent-primary', '#c8cbd2'),
        accentSoft: getVar('--accent-soft', 'rgba(212, 216, 224, 0.12)'),
        cardSurface: 'rgba(42, 44, 50, 0.94)',
        cardBorder: 'rgba(255, 255, 255, 0.14)',
      };
    }
    return {
      paper: getVar('--board-paper', '#fcfaf6'),
      gridMinor: getVar('--board-grid-minor', 'rgba(138, 118, 96, 0.11)'),
      gridMajor: getVar('--board-grid-major', 'rgba(138, 118, 96, 0.2)'),
      marginLine: getVar('--board-margin-line', 'rgba(186, 108, 96, 0.34)'),
      inkDefault: getVar('--board-ink-default', '#2b241e'),
      inkSecondary: getVar('--ink-secondary', '#685c51'),
      inkMuted: getVar('--ink-muted', '#988b7e'),
      accent: getVar('--accent-primary', '#946646'),
      accentSoft: getVar('--accent-soft', 'rgba(148, 102, 70, 0.12)'),
      cardSurface: 'rgba(255, 252, 247, 0.95)',
      cardBorder: 'rgba(132, 110, 86, 0.20)',
    };
  }

  return theme === 'dark'
    ? {
        paper: '#1e2024',
        gridMinor: 'rgba(255, 255, 255, 0.06)',
        gridMajor: 'rgba(255, 255, 255, 0.12)',
        marginLine: 'rgba(207, 118, 110, 0.32)',
        inkDefault: '#ececef',
        inkSecondary: '#a1a4ab',
        inkMuted: '#6f737c',
        accent: '#c8cbd2',
        accentSoft: 'rgba(212, 216, 224, 0.12)',
        cardSurface: 'rgba(42, 44, 50, 0.94)',
        cardBorder: 'rgba(255, 255, 255, 0.14)',
      }
    : {
        paper: '#fcfaf6',
        gridMinor: 'rgba(138, 118, 96, 0.11)',
        gridMajor: 'rgba(138, 118, 96, 0.2)',
        marginLine: 'rgba(186, 108, 96, 0.34)',
        inkDefault: '#2b241e',
        inkSecondary: '#685c51',
        inkMuted: '#988b7e',
        accent: '#946646',
        accentSoft: 'rgba(148, 102, 70, 0.12)',
        cardSurface: 'rgba(255, 252, 247, 0.95)',
        cardBorder: 'rgba(132, 110, 86, 0.20)',
      };
}

export function adaptInkColor(color: string, theme: ThemeMode, palette: BoardPalette): string {
  const norm = color.trim().toLowerCase();
  if (theme === 'dark') {
    if (norm === '#2b241e' || norm === '#1f1a16' || norm === '#000000') {
      return palette.inkDefault;
    }
    if (norm === '#685c51') {
      return palette.inkSecondary;
    }
  } else {
    if (norm === '#ececef' || norm === '#ffffff') {
      return palette.inkDefault;
    }
  }
  return color;
}

export function drawBoardBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  viewport: BoardViewport,
  background: BoardBackground,
  palette: BoardPalette
): void {
  ctx.save();
  ctx.fillStyle = palette.paper;
  ctx.fillRect(0, 0, width, height);

  if (background === 'blank') {
    ctx.restore();
    return;
  }

  const world = getViewportWorldBounds(viewport, width, height, 24);
  const zoom = viewport.zoom;

  if (background === 'dots') {
    const baseStep = 24;
    const step = baseStep * zoom < 10 ? baseStep * 2 : baseStep;
    const startX = Math.floor(world.minX / step) * step;
    const startY = Math.floor(world.minY / step) * step;
    const r = Math.min(2.1, Math.max(0.85, 1.15 * Math.sqrt(zoom)));

    ctx.fillStyle = palette.gridMajor;
    ctx.beginPath();
    for (let wx = startX; wx <= world.maxX; wx += step) {
      const sx = wx * zoom + viewport.x;
      for (let wy = startY; wy <= world.maxY; wy += step) {
        const sy = wy * zoom + viewport.y;
        ctx.moveTo(sx + r, sy);
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
      }
    }
    ctx.fill();
    ctx.restore();
    return;
  }

  if (background === 'grid') {
    const minorStep = 24;
    const majorStep = 120;

    if (minorStep * zoom >= 8) {
      ctx.strokeStyle = palette.gridMinor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      const startX = Math.floor(world.minX / minorStep) * minorStep;
      const startY = Math.floor(world.minY / minorStep) * minorStep;
      for (let wx = startX; wx <= world.maxX; wx += minorStep) {
        if (Math.abs(wx % majorStep) < 1e-3) continue;
        const sx = Math.round(wx * zoom + viewport.x) + 0.5;
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, height);
      }
      for (let wy = startY; wy <= world.maxY; wy += minorStep) {
        if (Math.abs(wy % majorStep) < 1e-3) continue;
        const sy = Math.round(wy * zoom + viewport.y) + 0.5;
        ctx.moveTo(0, sy);
        ctx.lineTo(width, sy);
      }
      ctx.stroke();
    }

    ctx.strokeStyle = palette.gridMajor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    const startMX = Math.floor(world.minX / majorStep) * majorStep;
    const startMY = Math.floor(world.minY / majorStep) * majorStep;
    for (let wx = startMX; wx <= world.maxX; wx += majorStep) {
      const sx = Math.round(wx * zoom + viewport.x) + 0.5;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, height);
    }
    for (let wy = startMY; wy <= world.maxY; wy += majorStep) {
      const sy = Math.round(wy * zoom + viewport.y) + 0.5;
      ctx.moveTo(0, sy);
      ctx.lineTo(width, sy);
    }
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (background === 'ruled') {
    const lineStep = 32 * (32 * zoom < 9 ? 2 : 1);
    const startY = Math.floor(world.minY / lineStep) * lineStep;

    ctx.strokeStyle = palette.gridMinor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let wy = startY; wy <= world.maxY; wy += lineStep) {
      const sy = Math.round(wy * zoom + viewport.y) + 0.5;
      ctx.moveTo(0, sy);
      ctx.lineTo(width, sy);
    }
    ctx.stroke();

    // Classic vertical left notebook margin line
    const marginScreenX = Math.round(84 * zoom + viewport.x) + 0.5;
    if (marginScreenX >= -10 && marginScreenX <= width + 10) {
      ctx.strokeStyle = palette.marginLine;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(marginScreenX, 0);
      ctx.lineTo(marginScreenX, height);
      ctx.moveTo(marginScreenX + 4, 0);
      ctx.lineTo(marginScreenX + 4, height);
      ctx.stroke();
    }

    ctx.restore();
    return;
  }

  if (background === 'isometric') {
    const baseStep = 34;
    const step = baseStep * zoom < 12 ? baseStep * 2 : baseStep;
    const sqrt3 = Math.sqrt(3);
    const dy = (2 * step) / sqrt3;

    ctx.strokeStyle = palette.gridMinor;
    ctx.lineWidth = 1;
    ctx.beginPath();

    // 1. Vertical lines
    const startX = Math.floor(world.minX / step) * step;
    for (let wx = startX; wx <= world.maxX; wx += step) {
      const sx = wx * zoom + viewport.x;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, height);
    }

    // 2. +30 deg lines: y = x / sqrt3 + m * dy
    const mMin = Math.floor((world.minY - world.maxX / sqrt3) / dy) - 1;
    const mMax = Math.ceil((world.maxY - world.minX / sqrt3) / dy) + 1;
    for (let m = mMin; m <= mMax; m++) {
      const c = m * dy;
      const p1 = worldToScreen(world.minX, world.minX / sqrt3 + c, viewport);
      const p2 = worldToScreen(world.maxX, world.maxX / sqrt3 + c, viewport);
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
    }

    // 3. -30 deg lines: y = -x / sqrt3 + n * dy
    const nMin = Math.floor((world.minY + world.minX / sqrt3) / dy) - 1;
    const nMax = Math.ceil((world.maxY + world.maxX / sqrt3) / dy) + 1;
    for (let n = nMin; n <= nMax; n++) {
      const c = n * dy;
      const p1 = worldToScreen(world.minX, -world.minX / sqrt3 + c, viewport);
      const p2 = worldToScreen(world.maxX, -world.maxX / sqrt3 + c, viewport);
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
    }

    ctx.stroke();
    ctx.restore();
    return;
  }

  // 'cornell' — structured Cornell note-taking page guide
  const headerY = 92;
  const cueX = 240;
  const summaryY = 760;
  const lineStep = 32 * (32 * zoom < 9 ? 2 : 1);

  // Subtle ruled lines in the main notes area (y > headerY)
  ctx.strokeStyle = palette.gridMinor;
  ctx.lineWidth = 1;
  ctx.beginPath();
  const startY = Math.max(headerY + lineStep, Math.floor(world.minY / lineStep) * lineStep);
  const maxRuledY = Math.min(world.maxY, summaryY - 8);
  const notesStartX = Math.max(0, cueX * zoom + viewport.x);
  for (let wy = startY; wy <= maxRuledY; wy += lineStep) {
    const sy = Math.round(wy * zoom + viewport.y) + 0.5;
    ctx.moveTo(notesStartX, sy);
    ctx.lineTo(width, sy);
  }
  ctx.stroke();

  // Header & Summary horizontal structural rules
  ctx.strokeStyle = palette.gridMajor;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  const headerSy = Math.round(headerY * zoom + viewport.y) + 0.5;
  if (headerSy >= -10 && headerSy <= height + 10) {
    ctx.moveTo(0, headerSy);
    ctx.lineTo(width, headerSy);
  }
  const summarySy = Math.round(summaryY * zoom + viewport.y) + 0.5;
  if (summarySy >= -10 && summarySy <= height + 10) {
    ctx.moveTo(0, summarySy);
    ctx.lineTo(width, summarySy);
  }
  ctx.stroke();

  // Cue vertical margin line
  const cueSx = Math.round(cueX * zoom + viewport.x) + 0.5;
  if (cueSx >= -10 && cueSx <= width + 10) {
    ctx.strokeStyle = palette.marginLine;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cueSx, Math.max(0, headerSy));
    ctx.lineTo(cueSx, Math.min(height, summarySy));
    ctx.stroke();
  }

  // Subtle Cornell section labels
  if (zoom >= 0.45) {
    ctx.fillStyle = palette.inkMuted;
    ctx.globalAlpha = 0.65;
    const labelSize = Math.max(10, Math.round(11 * Math.min(zoom, 1.2)));
    ctx.font = `600 ${labelSize}px Inter, system-ui, sans-serif`;
    const pHeader = worldToScreen(24, 34, viewport);
    const pCue = worldToScreen(24, headerY + 26, viewport);
    const pNotes = worldToScreen(cueX + 24, headerY + 26, viewport);
    const pSummary = worldToScreen(24, summaryY + 28, viewport);

    ctx.fillText('ТЕМА И ДАТА', pHeader.x, pHeader.y);
    ctx.fillText('КЛЮЧЕВЫЕ ТЕЗИСЫ', pCue.x, pCue.y);
    ctx.fillText('ОСНОВНОЙ КОНСПЕКТ И СХЕМЫ', pNotes.x, pNotes.y);
    ctx.fillText('ИТОГ / ГЛАВНАЯ МЫСЛЬ', pSummary.x, pSummary.y);
  }

  ctx.restore();
}

export function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const safeMax = Math.max(24, maxWidth);
  const paragraphs = text.split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    if (para === '') {
      lines.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let current = '';

    for (const word of words) {
      if (!current) {
        if (ctx.measureText(word).width <= safeMax) {
          current = word;
        } else {
          // Break very long token cleanly
          let chunk = '';
          for (const ch of word) {
            if (ctx.measureText(chunk + ch).width > safeMax && chunk) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          current = chunk;
        }
        continue;
      }

      const candidate = `${current} ${word}`;
      if (ctx.measureText(candidate).width <= safeMax) {
        current = candidate;
      } else {
        lines.push(current);
        if (ctx.measureText(word).width <= safeMax) {
          current = word;
        } else {
          let chunk = '';
          for (const ch of word) {
            if (ctx.measureText(chunk + ch).width > safeMax && chunk) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          current = chunk;
        }
      }
    }
    if (current) lines.push(current);
  }

  return lines;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawLineOrArrow(
  ctx: CanvasRenderingContext2D,
  el: BoardLineElement,
  theme: ThemeMode,
  palette: BoardPalette
): void {
  const color = adaptInkColor(el.strokeColor, theme, palette);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = el.strokeWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.beginPath();
  ctx.moveTo(el.x1, el.y1);
  ctx.lineTo(el.x2, el.y2);
  ctx.stroke();

  if (el.type === 'arrow') {
    const angle = Math.atan2(el.y2 - el.y1, el.x2 - el.x1);
    const headLen = Math.max(10, el.strokeWidth * 3.8);
    const spread = Math.PI / 6.5;
    ctx.beginPath();
    ctx.moveTo(el.x2, el.y2);
    ctx.lineTo(
      el.x2 - headLen * Math.cos(angle - spread),
      el.y2 - headLen * Math.sin(angle - spread)
    );
    ctx.lineTo(
      el.x2 - headLen * Math.cos(angle + spread),
      el.y2 - headLen * Math.sin(angle + spread)
    );
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawBoxShape(
  ctx: CanvasRenderingContext2D,
  el: BoardBoxShapeElement,
  theme: ThemeMode,
  palette: BoardPalette
): void {
  const box = normalizeBoxDimensions(el.x, el.y, el.width, el.height);
  const stroke = adaptInkColor(el.strokeColor, theme, palette);
  ctx.save();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = el.strokeWidth;
  ctx.lineJoin = 'round';

  if (el.type === 'rect') {
    drawRoundedRectPath(ctx, box.x, box.y, box.width, box.height, 8);
    if (el.fillColor && el.fillColor !== 'transparent') {
      ctx.fillStyle = el.fillColor;
      ctx.fill();
    }
    ctx.stroke();
  } else {
    const cx = box.x + box.width * 0.5;
    const cy = box.y + box.height * 0.5;
    ctx.beginPath();
    ctx.ellipse(
      cx,
      cy,
      Math.max(1, box.width * 0.5),
      Math.max(1, box.height * 0.5),
      0,
      0,
      Math.PI * 2
    );
    if (el.fillColor && el.fillColor !== 'transparent') {
      ctx.fillStyle = el.fillColor;
      ctx.fill();
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawStickyNote(
  ctx: CanvasRenderingContext2D,
  el: BoardStickyElement,
  isEditing: boolean
): void {
  const box = normalizeBoxDimensions(el.x, el.y, el.width, el.height);
  ctx.save();
  ctx.shadowColor = 'rgba(40, 30, 18, 0.14)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 6;

  drawRoundedRectPath(ctx, box.x, box.y, box.width, box.height, 14);
  ctx.fillStyle = el.color || '#F3E3C3';
  ctx.fill();

  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = 'rgba(104, 86, 62, 0.22)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Subtle top accent strip
  ctx.fillStyle = 'rgba(148, 102, 70, 0.14)';
  drawRoundedRectPath(ctx, box.x + 12, box.y + 10, Math.max(24, box.width - 24), 4, 2);
  ctx.fill();

  if (!isEditing && el.text) {
    ctx.fillStyle = '#2B241E';
    ctx.font = '500 14px Inter, system-ui, sans-serif';
    ctx.textBaseline = 'top';
    const paddingX = 16;
    const paddingY = 24;
    const lineHeight = 20;
    const lines = wrapTextLines(ctx, el.text, box.width - paddingX * 2);

    ctx.beginPath();
    ctx.rect(box.x + 8, box.y + 18, Math.max(10, box.width - 16), Math.max(10, box.height - 26));
    ctx.clip();

    lines.forEach((line, idx) => {
      const ly = box.y + paddingY + idx * lineHeight;
      if (ly + lineHeight <= box.y + box.height - 8) {
        ctx.fillText(line, box.x + paddingX, ly);
      }
    });
  }
  ctx.restore();
}

function drawTextElement(
  ctx: CanvasRenderingContext2D,
  el: BoardTextElement,
  theme: ThemeMode,
  palette: BoardPalette,
  isEditing: boolean
): void {
  if (isEditing || !el.text) return;
  const box = normalizeBoxDimensions(el.x, el.y, el.width, el.height);
  const color = adaptInkColor(el.color, theme, palette);
  const fontSize = Math.max(11, el.fontSize || 16);
  const lineHeight = Math.round(fontSize * 1.4);

  ctx.save();
  ctx.fillStyle = color;
  ctx.font = `500 ${fontSize}px Inter, system-ui, sans-serif`;
  ctx.textBaseline = 'top';
  const lines = wrapTextLines(ctx, el.text, Math.max(80, box.width));
  lines.forEach((line, idx) => {
    ctx.fillText(line, box.x, box.y + idx * lineHeight);
  });
  ctx.restore();
}

function drawMediaElement(
  ctx: CanvasRenderingContext2D,
  el: BoardMediaElement,
  palette: BoardPalette,
  imageCache: Map<string, HTMLImageElement>
): void {
  const box = normalizeBoxDimensions(el.x, el.y, el.width, el.height);
  ctx.save();
  ctx.shadowColor = 'rgba(20, 16, 12, 0.13)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;

  drawRoundedRectPath(ctx, box.x, box.y, box.width, box.height, 10);
  ctx.fillStyle = el.type === 'pdf-page' ? '#FFFFFF' : palette.cardSurface;
  ctx.fill();

  ctx.shadowColor = 'transparent';
  const cachedImg = imageCache.get(el.assetId);

  if (cachedImg && cachedImg.complete && cachedImg.naturalWidth > 0) {
    ctx.save();
    drawRoundedRectPath(ctx, box.x, box.y, box.width, box.height, 10);
    ctx.clip();
    ctx.drawImage(cachedImg, box.x, box.y, box.width, box.height);
    ctx.restore();
  } else {
    ctx.fillStyle = palette.inkMuted;
    ctx.font = '500 13px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label =
      el.type === 'pdf-page' && el.pageNumber
        ? `Загрузка стр. ${el.pageNumber}…`
        : `Загрузка ${el.fileName}…`;
    ctx.fillText(label, box.x + box.width * 0.5, box.y + box.height * 0.5);
  }

  // Border
  drawRoundedRectPath(ctx, box.x, box.y, box.width, box.height, 10);
  ctx.strokeStyle = palette.cardBorder;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Page badge for PDF pages
  if (el.type === 'pdf-page' && el.pageNumber) {
    const badgeText = el.totalPages
      ? `${el.fileName.replace(/\.pdf$/i, '')} · ${el.pageNumber}/${el.totalPages}`
      : `Стр. ${el.pageNumber}`;
    ctx.font = '600 10px Inter, system-ui, sans-serif';
    const textW = Math.min(box.width - 24, ctx.measureText(badgeText).width + 14);
    const bx = box.x + 10;
    const by = box.y + box.height - 28;
    drawRoundedRectPath(ctx, bx, by, textW, 20, 8);
    ctx.fillStyle = 'rgba(28, 24, 20, 0.72)';
    ctx.fill();
    ctx.fillStyle = '#F8F5F0';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, bx + 7, by + 10, textW - 14);
  }

  ctx.restore();
}

function drawDocCardElement(
  ctx: CanvasRenderingContext2D,
  el: BoardDocCardElement,
  palette: BoardPalette
): void {
  const box = normalizeBoxDimensions(el.x, el.y, el.width, el.height);
  ctx.save();
  ctx.shadowColor = 'rgba(24, 18, 12, 0.12)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;

  drawRoundedRectPath(ctx, box.x, box.y, box.width, box.height, 16);
  ctx.fillStyle = palette.cardSurface;
  ctx.fill();

  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = palette.cardBorder;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Header divider
  ctx.strokeStyle = palette.gridMajor;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(box.x + 16, box.y + 44);
  ctx.lineTo(box.x + box.width - 16, box.y + 44);
  ctx.stroke();

  ctx.save();
  drawRoundedRectPath(ctx, box.x, box.y, box.width, box.height, 16);
  ctx.clip();

  // Title
  ctx.fillStyle = palette.inkDefault;
  ctx.font = '600 14px Inter, system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(el.title || 'Конспект', box.x + 16, box.y + 24, box.width - 32);

  // Content body
  ctx.fillStyle = palette.inkSecondary;
  ctx.font = '400 12.5px Inter, system-ui, sans-serif';
  ctx.textBaseline = 'top';
  const cleanContent = el.content.replace(/^#+\s*/gm, '').replace(/\*\*/g, '');
  const lines = wrapTextLines(ctx, cleanContent, box.width - 32);
  const lineHeight = 18;
  lines.forEach((line, idx) => {
    const ly = box.y + 54 + idx * lineHeight;
    if (ly + lineHeight <= box.y + box.height - 10) {
      ctx.fillText(line, box.x + 16, ly);
    }
  });

  ctx.restore();
  ctx.restore();
}

export interface ElementRenderOptions {
  theme: ThemeMode;
  palette: BoardPalette;
  imageCache: Map<string, HTMLImageElement>;
  editingElementId?: string | null;
}

export function drawBoardElement(
  ctx: CanvasRenderingContext2D,
  el: BoardElement,
  options: ElementRenderOptions
): void {
  const { theme, palette, imageCache, editingElementId } = options;
  const isEditing = editingElementId === el.id;

  switch (el.type) {
    case 'stroke': {
      const color = adaptInkColor(el.color, theme, palette);
      drawSmoothStroke(ctx, el.points, color, el.width, el.opacity);
      break;
    }
    case 'line':
    case 'arrow':
      drawLineOrArrow(ctx, el, theme, palette);
      break;
    case 'rect':
    case 'circle':
      drawBoxShape(ctx, el, theme, palette);
      break;
    case 'shape3d': {
      const adaptedColor = adaptInkColor(el.strokeColor, theme, palette);
      drawShape3D(ctx, { ...el, strokeColor: adaptedColor }, theme);
      break;
    }
    case 'sticky':
      drawStickyNote(ctx, el, isEditing);
      break;
    case 'text':
      drawTextElement(ctx, el, theme, palette, isEditing);
      break;
    case 'pdf-page':
    case 'image':
      drawMediaElement(ctx, el, palette, imageCache);
      break;
    case 'doc-card':
      drawDocCardElement(ctx, el, palette);
      break;
  }
}

export interface HandlePositions {
  resizeHandles: Array<{ key: 'nw' | 'ne' | 'se' | 'sw'; x: number; y: number }>;
  orbitHandle?: { x: number; y: number };
  lineHandles?: Array<{ key: 'p1' | 'p2'; x: number; y: number }>;
}

export function getElementHandles(el: BoardElement, zoom: number): HandlePositions {
  if (el.locked) return { resizeHandles: [] };
  switch (el.type) {
    case 'line':
    case 'arrow':
      return {
        resizeHandles: [],
        lineHandles: [
          { key: 'p1', x: el.x1, y: el.y1 },
          { key: 'p2', x: el.x2, y: el.y2 },
        ],
      };
    case 'stroke':
      return { resizeHandles: [] };
    case 'rect':
    case 'circle':
    case 'shape3d':
    case 'sticky':
    case 'text':
    case 'pdf-page':
    case 'image':
    case 'doc-card': {
      const box = normalizeBoxDimensions(el.x, el.y, el.width, el.height);
      const resizeHandles: HandlePositions['resizeHandles'] = [
        { key: 'nw', x: box.x, y: box.y },
        { key: 'ne', x: box.x + box.width, y: box.y },
        { key: 'se', x: box.x + box.width, y: box.y + box.height },
        { key: 'sw', x: box.x, y: box.y + box.height },
      ];

      const orbitHandle =
        el.type === 'shape3d'
          ? {
              x: box.x + box.width * 0.5,
              y: box.y - 28 / Math.max(0.25, zoom),
            }
          : undefined;

      return { resizeHandles, orbitHandle };
    }
  }
}

export function drawSelectionChrome(
  ctx: CanvasRenderingContext2D,
  selectedElements: BoardElement[],
  viewport: BoardViewport,
  palette: BoardPalette,
  marqueeRect: { x: number; y: number; width: number; height: number } | null
): void {
  const z = Math.max(0.15, viewport.zoom);
  ctx.save();

  for (const el of selectedElements) {
    const pad = 4 / z;
    if (el.type === 'line' || el.type === 'arrow') {
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 1.5 / z;
      ctx.setLineDash(el.locked ? [4 / z, 4 / z] : []);
      ctx.beginPath();
      ctx.moveTo(el.x1, el.y1);
      ctx.lineTo(el.x2, el.y2);
      ctx.stroke();
    } else {
      let box: { x: number; y: number; width: number; height: number };
      if (el.type === 'stroke') {
        const padS = Math.max(2, el.width * 0.5);
        box = {
          x: el.bbox.minX - padS,
          y: el.bbox.minY - padS,
          width: el.bbox.maxX - el.bbox.minX + padS * 2,
          height: el.bbox.maxY - el.bbox.minY + padS * 2,
        };
      } else {
        switch (el.type) {
          case 'rect':
          case 'circle':
          case 'shape3d':
          case 'sticky':
          case 'text':
          case 'pdf-page':
          case 'image':
          case 'doc-card':
            box = normalizeBoxDimensions(el.x, el.y, el.width, el.height);
            break;
        }
      }

      ctx.strokeStyle = el.locked ? palette.inkMuted : palette.accent;
      ctx.lineWidth = 1.6 / z;
      ctx.setLineDash(el.locked ? [5 / z, 4 / z] : []);
      ctx.strokeRect(box.x - pad, box.y - pad, box.width + pad * 2, box.height + pad * 2);

      if (el.locked) {
        const badgeR = 10 / z;
        const bx = box.x + box.width - 12 / z;
        const by = box.y + 12 / z;
        ctx.setLineDash([]);
        ctx.fillStyle = palette.paper;
        ctx.beginPath();
        ctx.arc(bx, by, badgeR, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = palette.inkMuted;
        ctx.lineWidth = 1.2 / z;
        ctx.stroke();
        ctx.fillStyle = palette.inkSecondary;
        ctx.font = `${10 / z}px Inter, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('🔒', bx, by);
      }
    }
  }

  // Draw interactive handles when exactly 1 unlocked element is selected
  if (selectedElements.length === 1 && !selectedElements[0].locked) {
    const el = selectedElements[0];
    const handles = getElementHandles(el, z);
    const hr = 5 / z;

    ctx.setLineDash([]);
    ctx.lineWidth = 1.6 / z;

    for (const h of handles.resizeHandles) {
      ctx.fillStyle = palette.paper;
      ctx.strokeStyle = palette.accent;
      ctx.beginPath();
      ctx.rect(h.x - hr, h.y - hr, hr * 2, hr * 2);
      ctx.fill();
      ctx.stroke();
    }

    if (handles.lineHandles) {
      for (const lh of handles.lineHandles) {
        ctx.fillStyle = palette.paper;
        ctx.strokeStyle = palette.accent;
        ctx.beginPath();
        ctx.arc(lh.x, lh.y, hr * 1.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    if (handles.orbitHandle && el.type === 'shape3d') {
      const box = normalizeBoxDimensions(el.x, el.y, el.width, el.height);
      const topCenter = { x: box.x + box.width * 0.5, y: box.y };
      const oh = handles.orbitHandle;

      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 1.3 / z;
      ctx.setLineDash([3 / z, 3 / z]);
      ctx.beginPath();
      ctx.moveTo(topCenter.x, topCenter.y);
      ctx.lineTo(oh.x, oh.y);
      ctx.stroke();

      ctx.setLineDash([]);
      const r = 11 / z;
      ctx.fillStyle = palette.accent;
      ctx.beginPath();
      ctx.arc(oh.x, oh.y, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = palette.paper;
      ctx.lineWidth = 1.5 / z;
      ctx.beginPath();
      ctx.arc(oh.x, oh.y, r * 0.52, 0.25, Math.PI * 1.65);
      ctx.stroke();
    }
  }

  // Marquee selection box
  if (marqueeRect) {
    const norm = normalizeBoxDimensions(
      marqueeRect.x,
      marqueeRect.y,
      marqueeRect.width,
      marqueeRect.height
    );
    ctx.setLineDash([5 / z, 4 / z]);
    ctx.fillStyle = palette.accentSoft;
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 1.4 / z;
    ctx.fillRect(norm.x, norm.y, norm.width, norm.height);
    ctx.strokeRect(norm.x, norm.y, norm.width, norm.height);
  }

  ctx.restore();
}

export function exportBoardToPngDataUrl(
  board: StudyBoard,
  theme: ThemeMode,
  imageCache: Map<string, HTMLImageElement>
): string | null {
  const palette = resolveBoardPalette(theme);
  const contentBox = computeContentBoundingBox(board.elements) ?? {
    minX: 0,
    minY: 0,
    maxX: 1120,
    maxY: 720,
  };
  const padding = 64;
  const worldW = Math.max(320, contentBox.maxX - contentBox.minX + padding * 2);
  const worldH = Math.max(240, contentBox.maxY - contentBox.minY + padding * 2);

  const maxPixelDim = 3600;
  const scale = Math.min(2, maxPixelDim / Math.max(worldW, worldH));

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(worldW * scale));
  canvas.height = Math.max(1, Math.round(worldH * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const exportViewport: BoardViewport = {
    x: -(contentBox.minX - padding) * scale,
    y: -(contentBox.minY - padding) * scale,
    zoom: scale,
  };

  drawBoardBackground(
    ctx,
    canvas.width,
    canvas.height,
    exportViewport,
    board.background,
    palette
  );

  ctx.save();
  ctx.setTransform(scale, 0, 0, scale, exportViewport.x, exportViewport.y);
  const sorted = [...board.elements].sort((a, b) => a.zIndex - b.zIndex);
  for (const el of sorted) {
    drawBoardElement(ctx, el, {
      theme,
      palette,
      imageCache,
      editingElementId: null,
    });
  }
  ctx.restore();

  return canvas.toDataURL('image/png');
}
