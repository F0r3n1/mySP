import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const SCREENSHOT_DIR =
  'C:/Users/f0r3n/.gemini/antigravity/brain/73ad798a-3196-4937-b7e8-11eab1a34967/scratch/e2e-screenshots';
mkdirSync(SCREENSHOT_DIR, { recursive: true });

function createValidTwoPagePdfBuffer() {
  const objects = [];
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push('2 0 obj\n<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>\nendobj\n');
  objects.push(
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 7 0 R >> >> >>\nendobj\n'
  );
  const stream1 =
    'BT /F1 24 Tf 72 740 Td (Atelier Study PDF Page 1) Tj ET\n0.58 0.40 0.27 RG 2 w 72 680 450 2 re S\n';
  objects.push(
    `4 0 obj\n<< /Length ${Buffer.byteLength(stream1, 'utf8')} >>\nstream\n${stream1}endstream\nendobj\n`
  );
  objects.push(
    '5 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 6 0 R /Resources << /Font << /F1 7 0 R >> >> >>\nendobj\n'
  );
  const stream2 =
    'BT /F1 24 Tf 72 740 Td (Geometry Theorem Page 2) Tj ET\n0.35 0.45 0.54 RG 2 w 120 520 260 120 re S\n';
  objects.push(
    `6 0 obj\n<< /Length ${Buffer.byteLength(stream2, 'utf8')} >>\nstream\n${stream2}endstream\nendobj\n`
  );
  objects.push(
    '7 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n'
  );

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefPos = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Preview server did not start at ${url}`);
}

async function run() {
  const previewPort = 4173;
  const baseUrl = `http://127.0.0.1:${previewPort}/`;
  const server = spawn(
    process.execPath,
    ['./node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(previewPort), '--strictPort'],
    {
      cwd: 'd:\\projectX',
      stdio: 'ignore',
    }
  );

  const pageErrors = [];
  const consoleErrors = [];

  let browser;
  try {
    await waitForServer(baseUrl);

    browser = await chromium.launch({
      headless: true,
      executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      args: ['--disable-gpu-sandbox'],
    });

    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();

    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });

    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    await page.getByTestId('dashboard-view').waitFor({ state: 'visible', timeout: 10000 });
    await page.waitForTimeout(550);

    // 0. Verify Clean Empty Starter State & Light Theme naming
    const initialTheme = await page.evaluate(() =>
      document.documentElement.getAttribute('data-theme')
    );
    assert.equal(initialTheme, 'light', 'Expected initial theme to be light');
    const themeToggleText = await page.getByTestId('theme-toggle').textContent();
    assert.ok(themeToggleText?.includes('Светлая тема'), `Expected "Светлая тема", got: ${themeToggleText}`);

    await page.getByText('Чистое пространство готово к работе').waitFor({ state: 'visible' });
    await page.getByText('Пока нет событий и дедлайнов').waitFor({ state: 'visible' });
    await page.getByText('Задач пока нет').waitFor({ state: 'visible' });
    await page.getByText('Конспектов пока нет').waitFor({ state: 'visible' });
    await page.getByText('Создайте первую колоду').waitFor({ state: 'visible' });
    await page.getByText('Добавьте первый предмет').waitFor({ state: 'visible' });

    const boardsCard = page.getByTestId('dashboard-boards-card');
    await boardsCard.waitFor({ state: 'visible' });
    const boardsCardText = await boardsCard.textContent();
    assert.ok(boardsCardText?.includes('Основная доска'), 'Expected Основная доска on empty start');
    assert.ok(boardsCardText?.includes('Пустое полотно'), 'Expected Пустое полотно on empty start');

    await page.screenshot({ path: join(SCREENSHOT_DIR, '00-empty-dashboard-light.png') });

    // 0b. Settings Modal: theme labels + Storage & Backup section
    await page.getByTestId('open-settings').click();
    const settingsDialog = page.getByRole('dialog');
    await settingsDialog.waitFor({ state: 'visible' });
    await settingsDialog.getByText('Светлая · тёплый бежевый').waitFor({ state: 'visible' });
    await settingsDialog.getByText('Тёмная · графитовый серый').waitFor({ state: 'visible' });
    await settingsDialog.getByText('Хранение и резервная копия').waitFor({ state: 'visible' });
    await settingsDialog.getByTestId('settings-export-json').waitFor({ state: 'visible' });
    await settingsDialog.getByTestId('settings-import-json').waitFor({ state: 'visible' });
    await settingsDialog.getByTestId('settings-load-demo').waitFor({ state: 'visible' });
    await settingsDialog.getByTestId('settings-clear-all').waitFor({ state: 'visible' });
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(SCREENSHOT_DIR, '00b-settings-light.png') });
    await settingsDialog.getByRole('button', { name: 'Закрыть' }).click();
    await settingsDialog.waitFor({ state: 'detached' });

    // 0c. Verify empty Board initial state (1 empty Основная доска + visible board-empty-hint)
    await page.getByTestId('nav-board').click();
    await page.getByTestId('board-view').waitFor({ state: 'visible' });
    await page.waitForTimeout(350);
    await page.getByTestId('board-empty-hint').waitFor({ state: 'visible' });
    const initialMgrText = await page.getByTestId('board-manager-btn').textContent();
    assert.ok(initialMgrText?.includes('Доски (1)'), `Expected "Доски (1)", got: ${initialMgrText}`);

    // 1. Calendar E2E (empty state -> mode switching -> create event)
    await page.getByTestId('nav-calendar').click();
    await page.getByTestId('calendar-view').waitFor({ state: 'visible' });
    await page.getByTestId('calendar-empty-state').waitFor({ state: 'visible' });
    await page.waitForTimeout(350);

    await page.getByTestId('calendar-mode-week').click();
    await page.waitForTimeout(200);
    await page.getByTestId('calendar-mode-day').click();
    await page.waitForTimeout(200);
    await page.getByTestId('calendar-mode-month').click();
    await page.getByTestId('calendar-add-event').click();
    const eventModal = page.getByRole('dialog');
    await eventModal.waitFor({ state: 'visible' });
    await eventModal.getByTestId('event-title-input').fill('Семинар по алгоритмам E2E');
    await eventModal.getByTestId('calendar-save-event').click();
    await eventModal.waitFor({ state: 'detached' });
    await page.getByText('Семинар по алгоритмам E2E').waitFor({ state: 'visible' });
    await page.screenshot({ path: join(SCREENSHOT_DIR, '02-calendar-light.png') });

    // 2. Focus Timer E2E (empty log -> start -> active breathing -> pause)
    await page.getByTestId('nav-focus').click();
    await page.getByTestId('focus-view').waitFor({ state: 'visible' });
    await page.getByTestId('focus-empty-log').waitFor({ state: 'visible' });
    await page.waitForTimeout(350);
    await page.getByTestId('focus-start-pause').click();
    await page.waitForTimeout(1150);
    const runningAttr = await page.getByTestId('focus-ring-container').getAttribute('data-running');
    assert.equal(runningAttr, 'true', 'Focus timer should enter active running state');
    const timerReadout = await page.getByTestId('focus-timer-display').textContent();
    assert.notEqual(timerReadout?.trim(), '25:00', 'Focus timer should count down after starting');
    await page.getByTestId('focus-start-pause').click();
    await page.screenshot({ path: join(SCREENSHOT_DIR, '03-focus-light.png') });

    // 3. Anki Flashcards E2E (empty state -> create deck -> add card -> 3D flip -> rate)
    await page.getByTestId('nav-anki').click();
    await page.getByTestId('anki-view').waitFor({ state: 'visible' });
    await page.getByTestId('anki-empty-state').waitFor({ state: 'visible' });
    await page.waitForTimeout(350);

    await page.getByTestId('anki-new-deck-btn').click();
    const deckModal = page.getByRole('dialog');
    await deckModal.waitFor({ state: 'visible' });
    await deckModal.locator('#anki-deck-title').fill('Теория графов E2E');
    await deckModal.getByRole('button', { name: 'Создать колоду' }).click();
    await deckModal.waitFor({ state: 'detached' });
    await page.getByRole('heading', { name: 'Теория графов E2E' }).waitFor({ state: 'visible' });

    await page.getByTestId('anki-add-card-btn').click();
    const cardModal = page.getByRole('dialog');
    await cardModal.waitFor({ state: 'visible' });
    await cardModal.locator('#anki-card-front').fill('Алгоритм Дейкстры');
    await cardModal.locator('#anki-card-back').fill('Поиск кратчайших путей при неотрицательных весах рёбер');
    await cardModal.getByRole('button', { name: 'Добавить карточку' }).click();
    await cardModal.waitFor({ state: 'detached' });
    await page.getByText('Алгоритм Дейкстры').waitFor({ state: 'visible' });

    await page.getByTestId('anki-study-btn').click();
    const flashcard = page.getByTestId('anki-flashcard');
    await flashcard.waitFor({ state: 'visible' });
    assert.equal(await flashcard.getAttribute('data-flipped'), 'false');
    await page.getByTestId('anki-flip-btn').click();
    await page.waitForTimeout(680);
    assert.equal(await flashcard.getAttribute('data-flipped'), 'true');
    await page.screenshot({ path: join(SCREENSHOT_DIR, '04-anki-light.png') });
    await page.getByTestId('anki-rate-good').click();
    await page.getByRole('heading', { name: 'Сессия завершена' }).waitFor({ state: 'visible' });

    // 4. Tasks & Subjects Tracker E2E (empty -> create subject -> create task -> Kanban)
    await page.getByTestId('nav-tracker').click();
    await page.getByTestId('tracker-view').waitFor({ state: 'visible' });
    await page.getByTestId('tracker-subjects-empty').waitFor({ state: 'visible' });
    await page.getByTestId('tracker-tasks-empty').waitFor({ state: 'visible' });
    await page.waitForTimeout(350);

    await page.getByTestId('tracker-add-subject').click();
    const subjectModal = page.getByRole('dialog');
    await subjectModal.waitFor({ state: 'visible' });
    await subjectModal.getByTestId('subject-name-input').fill('Алгоритмы и структуры');
    await subjectModal.getByTestId('subject-code-input').fill('АЛГ');
    await subjectModal.getByTestId('subject-save-btn').click();
    await subjectModal.waitFor({ state: 'detached' });
    await page
      .locator('[data-testid^="subject-card-"]')
      .filter({ hasText: 'АЛГ · Алгоритмы и структуры' })
      .waitFor({ state: 'visible' });

    await page.getByTestId('tracker-add-task').click();
    const taskModal = page.getByRole('dialog');
    await taskModal.waitFor({ state: 'visible' });
    await taskModal.getByTestId('task-title-input').fill('Разобрать быструю сортировку E2E');
    await taskModal.getByTestId('task-priority-select').selectOption('high');
    await taskModal.getByTestId('task-save-btn').click();
    await taskModal.waitFor({ state: 'detached' });
    await page.getByText('Разобрать быструю сортировку E2E').waitFor({ state: 'visible' });

    await page.getByTestId('tracker-mode-kanban').click();
    await page.getByTestId('tracker-kanban-view').waitFor({ state: 'visible' });
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(SCREENSHOT_DIR, '05-tracker-light.png') });
    await page.getByTestId('tracker-mode-list').click();

    // 5. Mini-Notes E2E (empty -> create Cornell note -> preview -> Send to Board)
    await page.getByTestId('nav-notes').click();
    await page.getByTestId('notes-view').waitFor({ state: 'visible' });
    await page.getByTestId('notes-sidebar-empty').waitFor({ state: 'visible' });
    await page.getByTestId('notes-empty-pane').waitFor({ state: 'visible' });
    await page.waitForTimeout(350);

    await page.getByTestId('notes-empty-create-cornell').click();
    await page.getByTestId('notes-title-input').fill('Конспект: Быстрая сортировка');
    await page.getByTestId('notes-content-editor').fill(
      '# Quicksort\n\n- Средняя сложность: **O(n log n)**\n- Худшая: `O(n^2)`'
    );
    await page.getByTestId('notes-mode-split').click();
    await page.waitForTimeout(250);
    await page.screenshot({ path: join(SCREENSHOT_DIR, '06-notes-light.png') });
    await page.getByTestId('notes-send-to-board').click();

    // 6. Whiteboard E2E: Board Manager, Create/Rename/Switch Boards, Backgrounds, Pen, 3D Shape, 2-Page PDF + Ink
    await page.getByTestId('board-view').waitFor({ state: 'visible' });
    await page.waitForTimeout(450);
    await page.getByTestId('board-empty-hint').waitFor({ state: 'detached' });

    // Open Board Manager ("Доски (1)"), create 2nd board, rename it, capture manager screenshot, switch boards
    await page.getByTestId('board-manager-btn').click();
    const mgrPanel = page.getByTestId('board-manager-panel');
    await mgrPanel.waitFor({ state: 'visible' });
    await mgrPanel.getByTestId('board-manager-item-board-main').waitFor({ state: 'visible' });

    await mgrPanel.getByTestId('board-manager-create-btn').click();
    const newBoardModal = page.getByRole('dialog');
    await newBoardModal.waitFor({ state: 'visible' });
    await newBoardModal.getByTestId('board-new-title-input').fill('Геометрия и PDF E2E');
    await newBoardModal.getByTestId('board-new-submit-btn').click();
    await newBoardModal.waitFor({ state: 'detached' });

    const secondBoardId = await page.getByTestId('board-switcher').inputValue();
    assert.notEqual(secondBoardId, 'board-main', 'New second board should become active');
    const mgrText2 = await page.getByTestId('board-manager-btn').textContent();
    assert.ok(mgrText2?.includes('Доски (2)'), `Expected "Доски (2)", got: ${mgrText2}`);
    await page.getByTestId('board-empty-hint').waitFor({ state: 'visible' });

    await page.getByTestId('board-manager-btn').click();
    await mgrPanel.waitFor({ state: 'visible' });
    await mgrPanel.getByTestId(`board-manager-rename-${secondBoardId}`).click();
    const renameInput = mgrPanel.getByTestId(`board-manager-rename-input-${secondBoardId}`);
    await renameInput.fill('Геометрия и PDF (переименована)');
    await renameInput.press('Enter');
    await mgrPanel.getByText('Геометрия и PDF (переименована)').waitFor({ state: 'visible' });
    await page.waitForTimeout(250);
    await page.screenshot({ path: join(SCREENSHOT_DIR, '08-board-manager-light.png') });

    // Switch back to Основная доска via manager panel
    await mgrPanel.getByTestId('board-manager-item-board-main').click();
    await mgrPanel.waitFor({ state: 'detached' });
    assert.equal(
      await page.getByTestId('board-switcher').inputValue(),
      'board-main',
      'Should switch back to Основная доска'
    );

    // Switch backgrounds
    await page.getByTestId('board-bg-select').selectOption('ruled');
    await page.waitForTimeout(180);
    await page.getByTestId('board-bg-select').selectOption('isometric');
    await page.waitForTimeout(180);
    await page.getByTestId('board-bg-select').selectOption('grid');
    await page.waitForTimeout(180);

    const canvas = page.getByTestId('board-canvas');
    const box = await canvas.boundingBox();
    assert.ok(box && box.width > 400 && box.height > 400, 'Board canvas has valid bounding box');

    // Add a 3D shape (drag far enough right of the 3D popover)
    await page.getByTestId('board-tool-shape3d').click();
    await page.getByText('3D-тела и геометрия').waitFor({ state: 'visible' });
    await page.mouse.move(box.x + 580, box.y + 180);
    await page.mouse.down();
    await page.mouse.move(box.x + 760, box.y + 360, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(200);

    // Draw smooth pen stroke
    await page.getByTestId('board-tool-pen').click();
    await page.mouse.move(box.x + 280, box.y + 420);
    await page.mouse.down();
    await page.mouse.move(box.x + 360, box.y + 390, { steps: 8 });
    await page.mouse.move(box.x + 450, box.y + 440, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(200);

    // Unpack a real 2-page PDF directly onto the board
    const pdfPath = join(SCREENSHOT_DIR, 'sample-lecture.pdf');
    writeFileSync(pdfPath, createValidTwoPagePdfBuffer());
    const fileInput = page.getByTestId('board-file-input');
    await fileInput.setInputFiles(pdfPath);

    await page.waitForFunction(() => {
      const raw = localStorage.getItem('atelier-study-workspace-v1');
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      const board = parsed.boards.find((b) => b.id === parsed.activeBoardId);
      return board && board.elements.filter((e) => e.type === 'pdf-page').length === 2;
    }, { timeout: 15000 });
    await page.waitForTimeout(300);

    // Draw annotation ink right on top of the unpacked PDF
    await page.getByTestId('board-tool-pen').click();
    await page.mouse.move(box.x + 520, box.y + 240);
    await page.mouse.down();
    await page.mouse.move(box.x + 640, box.y + 260, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(350);

    await page.getByTestId('board-zoom-fit').click();
    await page.waitForTimeout(350);
    await page.screenshot({ path: join(SCREENSHOT_DIR, '07-board-light.png') });

    // Verify persisted board state in localStorage
    const storedAfterPdf = await page.evaluate(() => {
      const raw = localStorage.getItem('atelier-study-workspace-v1');
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      const board = parsed.boards.find((b) => b.id === parsed.activeBoardId);
      return {
        boardsCount: parsed.boards.length,
        boardTitles: parsed.boards.map((b) => b.title),
        pdfPages: board.elements.filter((e) => e.type === 'pdf-page').length,
        strokes: board.elements.filter((e) => e.type === 'stroke').length,
        shapes3d: board.elements.filter((e) => e.type === 'shape3d').length,
        docCards: board.elements.filter((e) => e.type === 'doc-card').length,
      };
    });
    assert.ok(storedAfterPdf, 'Workspace persisted to localStorage');
    assert.equal(storedAfterPdf.boardsCount, 2, 'Expected 2 saved boards');
    assert.ok(
      storedAfterPdf.boardTitles.includes('Геометрия и PDF (переименована)'),
      'Expected renamed board title in storage'
    );
    assert.equal(storedAfterPdf.pdfPages, 2, 'Expected 2 unpacked PDF pages on board');
    assert.ok(storedAfterPdf.strokes >= 2, 'Expected at least 2 drawn strokes on board');
    assert.ok(storedAfterPdf.shapes3d >= 1, 'Expected at least 1 3D shape on board');
    assert.ok(storedAfterPdf.docCards >= 1, 'Expected sent note doc-card on board');

    // 7. Populated Dashboard in Light Theme
    await page.getByTestId('nav-dashboard').click();
    await page.getByTestId('dashboard-view').waitFor({ state: 'visible' });
    await page.waitForTimeout(600);
    await page.getByText('Семинар по алгоритмам E2E').waitFor({ state: 'visible' });
    await page.getByText('Разобрать быструю сортировку E2E').waitFor({ state: 'visible' });
    await page.getByText('Геометрия и PDF (переименована)').waitFor({ state: 'visible' });
    await page.screenshot({ path: join(SCREENSHOT_DIR, '01-dashboard-light.png') });

    // 8. Dark Theme Toggle & Verification ("Тёмная тема")
    await page.getByTestId('theme-toggle').click();
    await page.waitForTimeout(400);
    const darkTheme = await page.evaluate(() =>
      document.documentElement.getAttribute('data-theme')
    );
    assert.equal(darkTheme, 'dark', 'Theme switched to dark');
    const darkToggleText = await page.getByTestId('theme-toggle').textContent();
    assert.ok(darkToggleText?.includes('Тёмная тема'), `Expected "Тёмная тема", got: ${darkToggleText}`);
    await page.screenshot({ path: join(SCREENSHOT_DIR, '09-dashboard-dark.png') });

    await page.getByTestId('nav-board').click();
    await page.getByTestId('board-view').waitFor({ state: 'visible' });
    await page.getByTestId('board-bg-select').selectOption('ruled');
    await page.waitForTimeout(450);
    await page.screenshot({ path: join(SCREENSHOT_DIR, '10-board-dark.png') });

    // Wait for debounced workspace save before reloading
    await page.waitForTimeout(400);

    // 9. Reload persistence verification
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByTestId('dashboard-view').waitFor({ state: 'visible', timeout: 10000 });
    const persistedTheme = await page.evaluate(() =>
      document.documentElement.getAttribute('data-theme')
    );
    assert.equal(persistedTheme, 'dark', 'Dark theme persisted across page reload');

    await page.getByTestId('nav-calendar').click();
    await page.getByText('Семинар по алгоритмам E2E').waitFor({ state: 'visible' });

    await page.getByTestId('nav-anki').click();
    await page.getByRole('heading', { name: 'Теория графов E2E' }).waitFor({ state: 'visible' });

    await page.getByTestId('nav-board').click();
    const persistedMgrText = await page.getByTestId('board-manager-btn').textContent();
    assert.ok(persistedMgrText?.includes('Доски (2)'), `Expected "Доски (2)" after reload, got: ${persistedMgrText}`);

    assert.deepEqual(pageErrors, [], `Unexpected page errors: ${pageErrors.join(' | ')}`);
    assert.deepEqual(consoleErrors, [], `Unexpected console errors: ${consoleErrors.join(' | ')}`);

    console.log('E2E_SUCCESS: Empty start, all 7 tabs, board manager, 3D shape, 2-page PDF unpacking, light/dark themes, and persistence passed!');
  } finally {
    if (browser) await browser.close();
    server.kill();
  }
}

run().catch((err) => {
  console.error('E2E_FAILED:', err);
  process.exit(1);
});
