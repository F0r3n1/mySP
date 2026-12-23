import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkspaceProvider } from '../../context/WorkspaceContext';
import { BoardView } from './BoardView';
import { detectImportKind, importFilesToBoard } from './fileImporter';

vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: { workerSrc: '' },
  getDocument: vi.fn(() => ({
    promise: Promise.resolve({
      numPages: 3,
      getPage: vi.fn(async () => ({
        getViewport: ({ scale }: { scale: number }) => ({
          width: 595 * scale,
          height: 842 * scale,
        }),
        render: () => ({ promise: Promise.resolve() }),
        cleanup: vi.fn(),
      })),
      destroy: vi.fn(async () => {}),
    }),
  })),
}));

function createMockCanvasContext(): CanvasRenderingContext2D {
  const noop = vi.fn();
  return {
    fillStyle: '#fff',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'round',
    lineJoin: 'round',
    globalAlpha: 1,
    font: '12px sans-serif',
    textAlign: 'left',
    textBaseline: 'top',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetY: 0,
    save: noop,
    restore: noop,
    setTransform: noop,
    clearRect: noop,
    fillRect: noop,
    strokeRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    arc: noop,
    ellipse: noop,
    rect: noop,
    clip: noop,
    fill: noop,
    stroke: noop,
    setLineDash: noop,
    fillText: noop,
    drawImage: noop,
    measureText: (text: string) => ({ width: text.length * 7 } as TextMetrics),
  } as unknown as CanvasRenderingContext2D;
}

describe('BoardView & fileImporter', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('detects supported import file types cleanly', () => {
    expect(detectImportKind('lecture.pdf', 'application/pdf')).toBe('pdf');
    expect(detectImportKind('diagram.PNG', 'image/png')).toBe('image');
    expect(detectImportKind('notes.md', '')).toBe('doc');
    expect(detectImportKind('notes.txt', 'text/plain')).toBe('doc');
    expect(detectImportKind('archive.zip', 'application/zip')).toBeNull();
  });

  it('unpacks multi-page PDF into neatly laid out pdf-page elements', async () => {
    const mockCtx = createMockCanvasContext();

    const origGetContext = HTMLCanvasElement.prototype.getContext;
    const spyCtx = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockImplementation(function (this: HTMLCanvasElement, contextId: string, ...args: unknown[]) {
        if (contextId === '2d') return mockCtx;
        return origGetContext.apply(this, [contextId, ...args] as never);
      } as typeof origGetContext);
    const spyUrl = vi
      .spyOn(HTMLCanvasElement.prototype, 'toDataURL')
      .mockReturnValue('data:image/png;base64,AAAA');

    try {
      const pdfBytes = new Uint8Array([37, 80, 68, 70]);
      const result = await importFilesToBoard(
        [{ name: 'geometry-slides.pdf', mimeType: 'application/pdf', bytes: pdfBytes }],
        { origin: { x: 100, y: 100 }, startZIndex: 1, pdfLayout: 'grid' }
      );

      expect(result.errors).toEqual([]);
      expect(result.elements).toHaveLength(3);
      expect(result.elements.every((el) => el.type === 'pdf-page')).toBe(true);
      expect(result.elements[0]).toMatchObject({ pageNumber: 1, totalPages: 3, x: 100, y: 100 });
      // Second page in 2-col grid is shifted horizontally
      expect((result.elements[1] as { x: number }).x).toBeGreaterThan(100);
      // Third page wraps to second row
      expect((result.elements[2] as { y: number }).y).toBeGreaterThan(100);
    } finally {
      spyCtx.mockRestore();
      spyUrl.mockRestore();
    }
  });

  it('renders BoardView controls, switches background, and supports sticky creation + undo/redo', async () => {
    const mockCtx = createMockCanvasContext();
    const spyCtx = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(mockCtx);

    try {
      render(
        <WorkspaceProvider>
          <div style={{ width: 1200, height: 800 }}>
            <BoardView />
          </div>
        </WorkspaceProvider>
      );

      expect(screen.getByTestId('board-view')).toBeInTheDocument();
      expect(screen.getByTestId('board-canvas')).toBeInTheDocument();
      expect(screen.getByTestId('board-tool-select')).toBeInTheDocument();
      expect(screen.getByTestId('board-tool-pen')).toBeInTheDocument();
      expect(screen.getByTestId('board-tool-line')).toBeInTheDocument();
      expect(screen.getByTestId('board-tool-rect')).toBeInTheDocument();
      expect(screen.getByTestId('board-tool-shape3d')).toBeInTheDocument();
      expect(screen.getByTestId('board-tool-sticky')).toBeInTheDocument();
      expect(screen.getByTestId('board-tool-eraser')).toBeInTheDocument();
      expect(screen.getByTestId('board-import-btn')).toBeInTheDocument();
      expect(screen.getByTestId('board-export-png')).toBeInTheDocument();

      const bgSelect = screen.getByTestId('board-bg-select') as HTMLSelectElement;
      fireEvent.change(bgSelect, { target: { value: 'isometric' } });
      expect(bgSelect.value).toBe('isometric');

      // Create a sticky note and test Undo/Redo
      const switcher = screen.getByTestId('board-switcher') as HTMLSelectElement;
      const initialOptionText = switcher.selectedOptions[0].textContent ?? '';

      fireEvent.click(screen.getByTestId('board-tool-sticky'));
      fireEvent.pointerDown(screen.getByTestId('board-canvas'), {
        button: 0,
        clientX: 300,
        clientY: 250,
      });
      fireEvent.pointerUp(screen.getByTestId('board-canvas'));

      await waitFor(() => {
        expect(switcher.selectedOptions[0].textContent).not.toBe(initialOptionText);
      });
      const afterAddText = switcher.selectedOptions[0].textContent ?? '';

      const undoBtn = screen.getByTestId('board-undo-btn');
      const redoBtn = screen.getByTestId('board-redo-btn');
      expect(undoBtn).not.toBeDisabled();

      fireEvent.click(undoBtn);
      await waitFor(() => {
        expect(switcher.selectedOptions[0].textContent).toBe(initialOptionText);
      });

      expect(redoBtn).not.toBeDisabled();
      fireEvent.click(redoBtn);
      await waitFor(() => {
        expect(switcher.selectedOptions[0].textContent).toBe(afterAddText);
      });

      // Import markdown file via file input
      const mdFile = new File(['# Формулы\n\nE = mc^2'], 'physics.md', {
        type: 'text/markdown',
      });
      const fileInput = screen.getByTestId('board-file-input') as HTMLInputElement;
      fireEvent.change(fileInput, { target: { files: [mdFile] } });

      await waitFor(() => {
        expect(switcher.selectedOptions[0].textContent).not.toBe(afterAddText);
      });
    } finally {
      spyCtx.mockRestore();
    }
  });

  it('manages old boards via board gallery (create, rename, duplicate, switch) and toggles empty hint', async () => {
    const mockCtx = createMockCanvasContext();
    const spyCtx = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(mockCtx);

    try {
      render(
        <WorkspaceProvider>
          <div style={{ width: 1200, height: 800 }}>
            <BoardView />
          </div>
        </WorkspaceProvider>
      );

      const switcher = screen.getByTestId('board-switcher') as HTMLSelectElement;
      const firstBoardId = switcher.value;

      // Create a fresh empty board via New Board modal
      fireEvent.click(screen.getByTestId('board-new-btn'));
      fireEvent.change(screen.getByTestId('board-new-title-input'), {
        target: { value: 'Алгебра' },
      });
      fireEvent.click(screen.getByTestId('board-new-submit-btn'));

      await waitFor(() => {
        expect(switcher.selectedOptions[0].textContent).toContain('Алгебра');
      });
      const secondBoardId = switcher.value;
      expect(secondBoardId).not.toBe(firstBoardId);

      // Empty board shows hint; adding an element hides it
      expect(screen.getByTestId('board-empty-hint')).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('board-tool-sticky'));
      fireEvent.pointerDown(screen.getByTestId('board-canvas'), {
        button: 0,
        clientX: 320,
        clientY: 260,
      });
      fireEvent.pointerUp(screen.getByTestId('board-canvas'));

      await waitFor(() => {
        expect(screen.queryByTestId('board-empty-hint')).not.toBeInTheDocument();
      });

      // Open Board Manager gallery
      const managerBtn = screen.getByTestId('board-manager-btn');
      fireEvent.click(managerBtn);
      expect(screen.getByTestId('board-manager-panel')).toBeInTheDocument();
      expect(screen.getByTestId(`board-manager-item-${firstBoardId}`)).toBeInTheDocument();
      expect(screen.getByTestId(`board-manager-item-${secondBoardId}`)).toBeInTheDocument();

      // Rename the older first board
      fireEvent.click(screen.getByTestId(`board-manager-rename-${firstBoardId}`));
      const renameInput = screen.getByTestId(`board-manager-rename-input-${firstBoardId}`);
      fireEvent.change(renameInput, { target: { value: 'Архив лекций' } });
      fireEvent.submit(renameInput.closest('form')!);

      await waitFor(() => {
        expect(screen.getByTestId(`board-manager-item-${firstBoardId}`).textContent).toContain(
          'Архив лекций'
        );
      });

      // Duplicate the second board
      const countBeforeDup = switcher.options.length;
      fireEvent.click(screen.getByTestId(`board-manager-duplicate-${secondBoardId}`));
      await waitFor(() => {
        expect(switcher.options.length).toBe(countBeforeDup + 1);
      });

      // Switch back to the older renamed board by clicking its card
      fireEvent.click(screen.getByTestId(`board-manager-item-${firstBoardId}`));
      await waitFor(() => {
        expect(switcher.value).toBe(firstBoardId);
        expect(screen.queryByTestId('board-manager-panel')).not.toBeInTheDocument();
      });
    } finally {
      spyCtx.mockRestore();
    }
  });

  it('supports Ctrl+Z undo and Ctrl+Shift+Z redo (including Russian layout and unmodified inline sticky)', async () => {
    const mockCtx = createMockCanvasContext();
    const spyCtx = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(mockCtx);

    try {
      render(
        <WorkspaceProvider>
          <div style={{ width: 1200, height: 800 }}>
            <BoardView />
          </div>
        </WorkspaceProvider>
      );

      const switcher = screen.getByTestId('board-switcher') as HTMLSelectElement;
      const initialOptionText = switcher.selectedOptions[0].textContent ?? '';

      // Place a sticky note (which opens unmodified inline textarea)
      fireEvent.click(screen.getByTestId('board-tool-sticky'));
      fireEvent.pointerDown(screen.getByTestId('board-canvas'), {
        button: 0,
        clientX: 300,
        clientY: 250,
      });
      fireEvent.pointerUp(screen.getByTestId('board-canvas'));

      await waitFor(() => {
        expect(switcher.selectedOptions[0].textContent).not.toBe(initialOptionText);
      });
      const afterAddText = switcher.selectedOptions[0].textContent ?? '';

      // Ctrl+Z on the active unmodified inline textarea should undo placing the sticky
      const textarea = document.querySelector('textarea') as HTMLTextAreaElement;
      expect(textarea).toBeTruthy();
      fireEvent.keyDown(textarea, { key: 'z', code: 'KeyZ', ctrlKey: true });

      await waitFor(() => {
        expect(switcher.selectedOptions[0].textContent).toBe(initialOptionText);
      });

      // Ctrl+Shift+Z on window should redo
      fireEvent.keyDown(window, { key: 'Z', code: 'KeyZ', ctrlKey: true, shiftKey: true });
      await waitFor(() => {
        expect(switcher.selectedOptions[0].textContent).toBe(afterAddText);
      });

      // Russian layout Ctrl+я should also undo
      fireEvent.keyDown(window, { key: 'я', code: 'KeyZ', ctrlKey: true });
      await waitFor(() => {
        expect(switcher.selectedOptions[0].textContent).toBe(initialOptionText);
      });
    } finally {
      spyCtx.mockRestore();
    }
  });
});
