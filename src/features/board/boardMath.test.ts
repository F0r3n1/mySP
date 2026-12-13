import { describe, expect, it } from 'vitest';
import type {
  BoardBoxShapeElement,
  BoardLineElement,
  BoardMediaElement,
  BoardStrokeElement,
  BoardViewport,
} from '../../types/domain';
import {
  canRedo,
  canUndo,
  computePointsBoundingBox,
  createHistoryState,
  findElementsInRect,
  findTopElementAt,
  fitViewportToElements,
  getElementBoundingBox,
  hitTestElement,
  interpolateCatmullRom,
  isBoxVisible,
  pushHistory,
  redoHistory,
  screenToWorld,
  snapPoint,
  snapValue,
  translateElement,
  undoHistory,
  worldToScreen,
  zoomAtPoint,
} from './boardMath';

describe('boardMath', () => {
  it('converts coordinates between screen and world and anchors zoom under cursor', () => {
    const vp: BoardViewport = { x: 120, y: 80, zoom: 1.5 };
    const world = screenToWorld(420, 380, vp);
    expect(world.x).toBeCloseTo(200, 6);
    expect(world.y).toBeCloseTo(200, 6);

    const screen = worldToScreen(world.x, world.y, vp);
    expect(screen.x).toBeCloseTo(420, 6);
    expect(screen.y).toBeCloseTo(380, 6);

    const zoomed = zoomAtPoint(vp, 420, 380, 2.5);
    expect(zoomed.zoom).toBe(2.5);
    const worldAfter = screenToWorld(420, 380, zoomed);
    expect(worldAfter.x).toBeCloseTo(world.x, 6);
    expect(worldAfter.y).toBeCloseTo(world.y, 6);
  });

  it('performs accurate viewport culling via isBoxVisible', () => {
    const vp: BoardViewport = { x: 0, y: 0, zoom: 1 };
    const canvasW = 1000;
    const canvasH = 700;

    expect(
      isBoxVisible({ minX: 100, minY: 100, maxX: 250, maxY: 220 }, vp, canvasW, canvasH, 0)
    ).toBe(true);
    expect(
      isBoxVisible({ minX: -50, minY: 50, maxX: 20, maxY: 120 }, vp, canvasW, canvasH, 0)
    ).toBe(true);
    expect(
      isBoxVisible({ minX: 1200, minY: 100, maxX: 1400, maxY: 250 }, vp, canvasW, canvasH, 0)
    ).toBe(false);
    expect(
      isBoxVisible({ minX: -500, minY: -500, maxX: -100, maxY: -100 }, vp, canvasW, canvasH, 10)
    ).toBe(false);
    expect(isBoxVisible({ minX: 0, minY: 0, maxX: 10, maxY: 10 }, vp, 0, 700)).toBe(false);
  });

  it('computes bounding boxes for strokes and shapes including negative dimensions', () => {
    const strokeBox = computePointsBoundingBox(
      [
        { x: 10, y: 40 },
        { x: 80, y: 15 },
        { x: 35, y: 95 },
      ],
      4
    );
    expect(strokeBox).toEqual({ minX: 6, minY: 11, maxX: 84, maxY: 99 });

    const reversedRect: BoardBoxShapeElement = {
      id: 'r1',
      type: 'rect',
      x: 200,
      y: 200,
      width: -100,
      height: -50,
      strokeColor: '#000',
      fillColor: 'transparent',
      strokeWidth: 2,
      zIndex: 1,
    };
    const rBox = getElementBoundingBox(reversedRect);
    expect(rBox.minX).toBe(99);
    expect(rBox.minY).toBe(149);
    expect(rBox.maxX).toBe(201);
    expect(rBox.maxY).toBe(201);
  });

  it('hit-tests strokes, lines, ellipses, and respects locked elements', () => {
    const stroke: BoardStrokeElement = {
      id: 's1',
      type: 'stroke',
      tool: 'pen',
      points: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ],
      color: '#2B241E',
      width: 4,
      opacity: 1,
      bbox: { minX: 0, minY: 0, maxX: 100, maxY: 0 },
      zIndex: 5,
    };
    expect(hitTestElement(stroke, 50, 3, 6)).toBe(true);
    expect(hitTestElement(stroke, 50, 40, 6)).toBe(false);

    const arrow: BoardLineElement = {
      id: 'a1',
      type: 'arrow',
      x1: 10,
      y1: 10,
      x2: 110,
      y2: 110,
      strokeColor: '#946646',
      strokeWidth: 2,
      zIndex: 2,
    };
    expect(hitTestElement(arrow, 60, 60, 6)).toBe(true);
    expect(hitTestElement(arrow, 60, 20, 6)).toBe(false);

    const circle: BoardBoxShapeElement = {
      id: 'c1',
      type: 'circle',
      x: 100,
      y: 100,
      width: 100,
      height: 100,
      strokeColor: '#58748A',
      fillColor: 'transparent',
      strokeWidth: 2,
      zIndex: 3,
    };
    expect(hitTestElement(circle, 150, 150, 2)).toBe(true);
    // Top-left corner of bounding box is outside the inscribed circle
    expect(hitTestElement(circle, 102, 102, 2)).toBe(false);

    // Locked PDF under unlocked stroke: unlocked stroke wins even if zIndex check prefers unlocked
    const lockedPdf: BoardMediaElement = {
      id: 'pdf-1',
      type: 'pdf-page',
      x: -50,
      y: -50,
      width: 400,
      height: 500,
      assetId: 'asset-1',
      fileName: 'lecture.pdf',
      pageNumber: 1,
      totalPages: 1,
      locked: true,
      zIndex: 10,
    };
    const topUnlocked = findTopElementAt([lockedPdf, stroke], 50, 0, { includeLocked: true });
    expect(topUnlocked?.id).toBe('s1');

    const marqueeHits = findElementsInRect([lockedPdf, stroke], {
      minX: -10,
      minY: -10,
      maxX: 120,
      maxY: 20,
    });
    expect(marqueeHits.map((e) => e.id)).toEqual(['s1']);
  });

  it('snaps coordinates to grid, translates elements, and interpolates smooth splines', () => {
    expect(snapValue(23, 24)).toBe(24);
    expect(snapValue(37, 24)).toBe(48);
    expect(snapPoint({ x: 13, y: 35 }, true, 24)).toEqual({ x: 24, y: 24 });
    expect(snapPoint({ x: 13, y: 35 }, false, 24)).toEqual({ x: 13, y: 35 });

    const line: BoardLineElement = {
      id: 'l1',
      type: 'line',
      x1: 10,
      y1: 20,
      x2: 50,
      y2: 60,
      strokeColor: '#000',
      strokeWidth: 2,
      zIndex: 1,
    };
    const moved = translateElement(line, 15, -5) as BoardLineElement;
    expect(moved.x1).toBe(25);
    expect(moved.y1).toBe(15);
    expect(moved.x2).toBe(65);
    expect(moved.y2).toBe(55);

    const smooth = interpolateCatmullRom(
      [
        { x: 0, y: 0 },
        { x: 20, y: 30 },
        { x: 50, y: 10 },
      ],
      4
    );
    expect(smooth.length).toBeGreaterThan(3);
    expect(smooth[0]).toEqual({ x: 0, y: 0 });
    expect(smooth[smooth.length - 1]).toEqual({ x: 50, y: 10 });
  });

  it('manages undo/redo history and fits viewport to content', () => {
    let hist = createHistoryState<number[]>([1]);
    expect(canUndo(hist)).toBe(false);
    expect(canRedo(hist)).toBe(false);

    hist = pushHistory(hist, [1, 2]);
    hist = pushHistory(hist, [1, 2, 3]);
    expect(canUndo(hist)).toBe(true);

    hist = undoHistory(hist);
    expect(hist.present).toEqual([1, 2]);
    expect(canRedo(hist)).toBe(true);

    // Branching clears future
    hist = pushHistory(hist, [1, 2, 99]);
    expect(canRedo(hist)).toBe(false);
    expect(hist.present).toEqual([1, 2, 99]);

    hist = undoHistory(hist);
    hist = redoHistory(hist);
    expect(hist.present).toEqual([1, 2, 99]);

    const box: BoardBoxShapeElement = {
      id: 'b1',
      type: 'rect',
      x: 400,
      y: 300,
      width: 200,
      height: 100,
      strokeColor: '#000',
      fillColor: 'transparent',
      strokeWidth: 2,
      zIndex: 1,
    };
    const fitted = fitViewportToElements([box], 1000, 700);
    expect(fitted.zoom).toBeGreaterThan(0.15);
    expect(fitted.zoom).toBeLessThanOrEqual(1.35);
  });
});
