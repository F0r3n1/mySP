import * as pdfjsLib from 'pdfjs-dist';
import { createId } from '../../context/WorkspaceContext';
import { saveBoardAsset } from '../../services/storage';
import type {
  BoardDocCardElement,
  BoardElement,
  BoardMediaElement,
  ImportedFilePayload,
} from '../../types/domain';

export type ImportFileKind = 'pdf' | 'image' | 'doc';
export type PdfLayoutMode = 'auto' | 'vertical' | 'grid';

export interface ImportProgress {
  fileName: string;
  currentPage: number;
  totalPages: number;
  stage: 'reading' | 'rendering' | 'saving';
}

export interface ImportOptions {
  origin: { x: number; y: number };
  startZIndex: number;
  pdfLayout?: PdfLayoutMode;
  renderScale?: number;
  onProgress?: (progress: ImportProgress) => void;
}

export interface ImportResult {
  elements: BoardElement[];
  importedFiles: string[];
  skippedFiles: string[];
  errors: string[];
}

export type ImportableSource = File | ImportedFilePayload;

let workerConfigured = false;

export function ensurePdfWorkerConfigured(): void {
  if (workerConfigured) return;
  workerConfigured = true;
  try {
    if (pdfjsLib.GlobalWorkerOptions) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
        'pdfjs-dist/build/pdf.worker.min.mjs',
        import.meta.url
      ).toString();
    }
  } catch {
    // Fallback for test environments without standard module URL resolution
  }
}

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'svg']);
const DOC_EXTENSIONS = new Set(['md', 'txt', 'markdown']);

function getFileExtension(name: string): string {
  const parts = name.toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

export function detectImportKind(name: string, mimeType: string): ImportFileKind | null {
  const mime = mimeType.toLowerCase();
  const ext = getFileExtension(name);

  if (mime === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (mime.startsWith('image/') || IMAGE_EXTENSIONS.has(ext)) return 'image';
  if (
    mime === 'text/markdown' ||
    mime === 'text/plain' ||
    DOC_EXTENSIONS.has(ext)
  ) {
    return 'doc';
  }
  return null;
}

export function isSupportedImportFile(name: string, mimeType: string): boolean {
  return detectImportKind(name, mimeType) !== null;
}

function isBrowserFile(source: ImportableSource): source is File {
  return typeof File !== 'undefined' && source instanceof File;
}

async function readSourceBytes(source: ImportableSource): Promise<Uint8Array> {
  if (!isBrowserFile(source)) {
    return new Uint8Array(source.bytes);
  }
  if (typeof source.arrayBuffer === 'function') {
    const buf = await source.arrayBuffer();
    return new Uint8Array(buf);
  }
  return new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(new Uint8Array(reader.result));
      } else {
        reject(new Error('Не удалось прочитать файл'));
      }
    };
    reader.onerror = () => reject(new Error('Ошибка чтения файла'));
    reader.readAsArrayBuffer(source);
  });
}

async function readSourceText(source: ImportableSource): Promise<string> {
  if (isBrowserFile(source) && typeof source.text === 'function') {
    return source.text();
  }
  const bytes = await readSourceBytes(source);
  return new TextDecoder('utf-8').decode(bytes);
}

function uint8ArrayToDataUrl(bytes: Uint8Array, mimeType: string): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return `data:${mimeType};base64,${btoa(binary)}`;
}

async function readSourceDataUrl(source: ImportableSource): Promise<string> {
  const mime = inferImageMime(source.name, isBrowserFile(source) ? source.type : source.mimeType);
  if (isBrowserFile(source) && typeof FileReader !== 'undefined') {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          resolve(reader.result);
        } else {
          reject(new Error('Не удалось декодировать изображение'));
        }
      };
      reader.onerror = () => reject(new Error('Ошибка чтения изображения'));
      reader.readAsDataURL(source);
    });
  }
  const bytes = await readSourceBytes(source);
  return uint8ArrayToDataUrl(bytes, mime);
}

function inferImageMime(name: string, mimeType: string): string {
  if (mimeType && mimeType.startsWith('image/')) return mimeType;
  const ext = getFileExtension(name);
  switch (ext) {
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'webp':
      return 'image/webp';
    case 'svg':
      return 'image/svg+xml';
    default:
      return 'image/png';
  }
}

async function measureImageSize(dataUrl: string): Promise<{ width: number; height: number }> {
  if (typeof Image === 'undefined') {
    return { width: 480, height: 340 };
  }
  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const finish = (w: number, h: number) => {
      if (settled) return;
      settled = true;
      resolve({
        width: w > 0 ? w : 480,
        height: h > 0 ? h : 340,
      });
    };
    const timer = window.setTimeout(() => finish(480, 340), 250);
    img.onload = () => {
      window.clearTimeout(timer);
      finish(img.naturalWidth, img.naturalHeight);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      finish(480, 340);
    };
    img.src = dataUrl;
  });
}

function fitBoardMediaSize(naturalWidth: number, naturalHeight: number, maxW = 560, maxH = 520) {
  const safeW = Math.max(1, naturalWidth);
  const safeH = Math.max(1, naturalHeight);
  const scale = Math.min(maxW / safeW, maxH / safeH, 1.5);
  return {
    width: Math.max(180, Math.round(safeW * scale)),
    height: Math.max(140, Math.round(safeH * scale)),
  };
}

function extractDocTitle(fileName: string, content: string): string {
  const firstHeading = content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.startsWith('# '));
  if (firstHeading) {
    const clean = firstHeading.replace(/^#+\s*/, '').trim();
    if (clean) return clean;
  }
  return fileName.replace(/\.(md|markdown|txt)$/i, '');
}

async function unpackPdfToElements(
  fileName: string,
  bytes: Uint8Array,
  origin: { x: number; y: number },
  startZIndex: number,
  options: ImportOptions
): Promise<BoardMediaElement[]> {
  ensurePdfWorkerConfigured();

  const renderScale = options.renderScale ?? 1.9;
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(bytes),
  });
  const pdfDoc = await loadingTask.promise;
  const totalPages = pdfDoc.numPages;

  const layoutMode: 'vertical' | 'grid' =
    options.pdfLayout === 'vertical'
      ? 'vertical'
      : options.pdfLayout === 'grid'
        ? 'grid'
        : totalPages >= 3
          ? 'grid'
          : 'vertical';

  const columns = layoutMode === 'grid' ? (totalPages >= 7 ? 3 : 2) : 1;
  const gap = 36;
  const elements: BoardMediaElement[] = [];

  let cursorY = origin.y;
  let rowMaxHeight = 0;
  let colIndex = 0;
  let zIndex = startZIndex;
  const colSlotWidth = 580;

  try {
    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
      options.onProgress?.({
        fileName,
        currentPage: pageNum,
        totalPages,
        stage: 'rendering',
      });

      const page = await pdfDoc.getPage(pageNum);
      const baseViewport = page.getViewport({ scale: 1 });
      const maxDim = Math.max(baseViewport.width, baseViewport.height, 1);
      const effectiveScale = Math.min(renderScale, 2400 / maxDim);
      const viewport = page.getViewport({ scale: Math.max(1.2, effectiveScale) });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        page.cleanup();
        throw new Error('Canvas 2D контекст недоступен для рендера PDF');
      }

      // Crisp opaque white paper base
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport }).promise;
      page.cleanup();

      options.onProgress?.({
        fileName,
        currentPage: pageNum,
        totalPages,
        stage: 'saving',
      });

      const dataUrl = canvas.toDataURL('image/png');
      const assetId = createId('asset-pdf');
      await saveBoardAsset(assetId, dataUrl);

      const boardWidth = Math.min(580, Math.max(420, Math.round(baseViewport.width * 0.9)));
      const boardHeight = Math.round(
        boardWidth * (baseViewport.height / Math.max(1, baseViewport.width))
      );

      const posX = origin.x + colIndex * (colSlotWidth + gap);
      const posY = cursorY;

      elements.push({
        id: createId('b-pdf'),
        type: 'pdf-page',
        x: posX,
        y: posY,
        width: boardWidth,
        height: boardHeight,
        assetId,
        dataUrl,
        fileName,
        pageNumber: pageNum,
        totalPages,
        zIndex: zIndex++,
      });

      rowMaxHeight = Math.max(rowMaxHeight, boardHeight);
      colIndex += 1;
      if (colIndex >= columns) {
        colIndex = 0;
        cursorY += rowMaxHeight + gap;
        rowMaxHeight = 0;
      }
    }
  } finally {
    await pdfDoc.destroy();
  }

  return elements;
}

export async function importFilesToBoard(
  sources: ImportableSource[],
  options: ImportOptions
): Promise<ImportResult> {
  const elements: BoardElement[] = [];
  const importedFiles: string[] = [];
  const skippedFiles: string[] = [];
  const errors: string[] = [];

  let nextZ = options.startZIndex;
  let offsetX = options.origin.x;
  let offsetY = options.origin.y;

  for (const source of sources) {
    const fileName = source.name;
    const mimeType = isBrowserFile(source) ? source.type : source.mimeType;
    const kind = detectImportKind(fileName, mimeType);

    if (!kind) {
      skippedFiles.push(fileName);
      continue;
    }

    try {
      if (kind === 'pdf') {
        options.onProgress?.({
          fileName,
          currentPage: 0,
          totalPages: 1,
          stage: 'reading',
        });
        const bytes = await readSourceBytes(source);
        const pages = await unpackPdfToElements(
          fileName,
          bytes,
          { x: offsetX, y: offsetY },
          nextZ,
          options
        );
        elements.push(...pages);
        nextZ += pages.length;
        if (pages.length > 0) {
          const maxBottom = Math.max(...pages.map((p) => p.y + p.height));
          offsetY = maxBottom + 48;
        }
        importedFiles.push(fileName);
      } else if (kind === 'image') {
        const dataUrl = await readSourceDataUrl(source);
        const dims = await measureImageSize(dataUrl);
        const fitted = fitBoardMediaSize(dims.width, dims.height);
        const assetId = createId('asset-img');
        await saveBoardAsset(assetId, dataUrl);

        const imgEl: BoardMediaElement = {
          id: createId('b-img'),
          type: 'image',
          x: offsetX,
          y: offsetY,
          width: fitted.width,
          height: fitted.height,
          assetId,
          dataUrl,
          fileName,
          zIndex: nextZ++,
        };
        elements.push(imgEl);
        offsetX += 42;
        offsetY += 42;
        importedFiles.push(fileName);
      } else if (kind === 'doc') {
        const rawText = await readSourceText(source);
        const title = extractDocTitle(fileName, rawText);
        const lineCount = rawText.split(/\r?\n/).length;
        const cardEl: BoardDocCardElement = {
          id: createId('b-doc'),
          type: 'doc-card',
          x: offsetX,
          y: offsetY,
          width: 360,
          height: Math.min(460, Math.max(220, 120 + lineCount * 18)),
          title,
          content: rawText.trim(),
          fileName,
          zIndex: nextZ++,
        };
        elements.push(cardEl);
        offsetX += 42;
        offsetY += 42;
        importedFiles.push(fileName);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Неизвестная ошибка импорта';
      errors.push(`${fileName}: ${msg}`);
    }
  }

  return { elements, importedFiles, skippedFiles, errors };
}
