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
    await page.waitForTimeout(450);

    // Verify Light Theme (Warm Beige Liquid Glass)
    const initialTheme = await page.evaluate(() =>
      document.documentElement.getAttribute('data-theme')
    );
    assert.equal(initialTheme, 'light', 'Expected initial theme to be light');
    await page.screenshot({ path: join(SCREENSHOT_DIR, '01-dashboard-light.png') });

    // 2. Calendar E2E
    await page.getByTestId('nav-calendar').click();
    await page.getByTestId('calendar-view').waitFor({ state: 'visible' });
    await page.waitForTimeout(350);
    await page.screenshot({ path: join(SCREENSHOT_DIR, '02-calendar-light.png') });

    await page.getByTestId('calendar-mode-week').click();
    await page.waitForTimeout(200);
    await page.getByTestId('calendar-mode-month').click();
    await page.getByTestId('calendar-add-event').click();
    const modal = page.getByRole('dialog');
    await modal.waitFor({ state: 'visible' });
    await modal.locator('input[type="text"]').first().fill('Семинар по алгоритмам E2E');
    await modal.getByRole('button', { name: /Сохранить|Создать/i }).click();
    await page.getByText('Семинар по алгоритмам E2E').waitFor({ state: 'visible' });

    // 3. Focus Timer E2E
    await page.getByTestId('nav-focus').click();
    await page.getByTestId('focus-view').waitFor({ state: 'visible' });
    await page.waitForTimeout(350);
    await page.getByTestId('focus-start-pause').click();
    await page.waitForTimeout(1150);
    await page.getByTestId('focus-start-pause').click();
    await page.screenshot({ path: join(SCREENSHOT_DIR, '03-focus-light.png') });

    // 4. Anki Flashcards E2E
    await page.getByTestId('nav-anki').click();
    await page.getByTestId('anki-view').waitFor({ state: 'visible' });
    await page.waitForTimeout(350);
    const studyBtn = page.getByTestId('anki-study-btn');
    if (await studyBtn.isVisible()) {
      await studyBtn.click();
    }
    await page.getByTestId('anki-flashcard').waitFor({ state: 'visible' });
    await page.getByTestId('anki-flip-btn').click();
    await page.waitForTimeout(550);
    await page.screenshot({ path: join(SCREENSHOT_DIR, '04-anki-light.png') });
    await page.getByTestId('anki-rate-good').click();
    await page.waitForTimeout(250);

    // 5. Tasks & Subjects Tracker E2E
    await page.getByTestId('nav-tracker').click();
    await page.getByTestId('tracker-view').waitFor({ state: 'visible' });
    await page.waitForTimeout(350);
    await page.getByTestId('tracker-mode-kanban').click();
    await page.waitForTimeout(250);
    await page.screenshot({ path: join(SCREENSHOT_DIR, '05-tracker-light.png') });
    await page.getByTestId('tracker-mode-list').click();

    // 6. Mini-Notes E2E + Send to Board
    await page.getByTestId('nav-notes').click();
    await page.getByTestId('notes-view').waitFor({ state: 'visible' });
    await page.waitForTimeout(350);
    await page.screenshot({ path: join(SCREENSHOT_DIR, '06-notes-light.png') });
    await page.getByTestId('notes-send-to-board').click();

    // 7. Whiteboard E2E: Backgrounds, Smooth Pen Drawing, 3D Shapes, PDF Unpacking
    await page.getByTestId('board-view').waitFor({ state: 'visible' });
    await page.waitForTimeout(450);

    // Verify background switching
    await page.getByTestId('board-bg-select').selectOption('ruled');
    await page.waitForTimeout(200);
    await page.getByTestId('board-bg-select').selectOption('isometric');
    await page.waitForTimeout(200);
    await page.getByTestId('board-bg-select').selectOption('grid');
    await page.waitForTimeout(200);

    // Draw smooth stroke on canvas
    await page.getByTestId('board-tool-pen').click();
    const canvas = page.getByTestId('board-canvas');
    const box = await canvas.boundingBox();
    assert.ok(box && box.width > 400 && box.height > 400, 'Board canvas has valid bounding box');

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

    // Wait for PDF.js unpacking & canvas rendering
    await page.waitForTimeout(2200);

    // Draw annotation ink right on top of the board after PDF import
    await page.getByTestId('board-tool-pen').click();
    await page.mouse.move(box.x + 520, box.y + 240);
    await page.mouse.down();
    await page.mouse.move(box.x + 640, box.y + 260, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(250);

    await page.getByTestId('board-zoom-fit').click();
    await page.waitForTimeout(350);
    await page.screenshot({ path: join(SCREENSHOT_DIR, '07-board-light.png') });

    // Verify workspace saved PDF pages in storage
    const storedAfterPdf = await page.evaluate(() => {
      const raw = localStorage.getItem('atelier-study-workspace-v1');
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      const board = parsed.boards.find((b) => b.id === parsed.activeBoardId);
      return {
        pdfPages: board.elements.filter((e) => e.type === 'pdf-page').length,
        strokes: board.elements.filter((e) => e.type === 'stroke').length,
        docCards: board.elements.filter((e) => e.type === 'doc-card').length,
      };
    });
    assert.ok(storedAfterPdf, 'Workspace persisted to localStorage');
    assert.equal(storedAfterPdf.pdfPages, 2, 'Expected 2 unpacked PDF pages on board');
    assert.ok(storedAfterPdf.strokes >= 2, 'Expected at least 2 drawn strokes on board');
    assert.ok(storedAfterPdf.docCards >= 1, 'Expected sent note doc-card on board');

    // 8. Dark Theme (Gray Liquid Glass) Verification
    await page.getByTestId('theme-toggle').click();
    await page.waitForTimeout(400);
    const darkTheme = await page.evaluate(() =>
      document.documentElement.getAttribute('data-theme')
    );
    assert.equal(darkTheme, 'dark', 'Theme switched to dark');

    await page.getByTestId('board-bg-select').selectOption('ruled');
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(SCREENSHOT_DIR, '08-board-dark.png') });

    await page.getByTestId('nav-dashboard').click();
    await page.waitForTimeout(650);
    await page.screenshot({ path: join(SCREENSHOT_DIR, '09-dashboard-dark.png') });

    await page.getByTestId('nav-anki').click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(SCREENSHOT_DIR, '10-anki-dark.png') });

    // 9. Reload persistence verification
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByTestId('anki-view').waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});
    await page.getByTestId('dashboard-view').waitFor({ state: 'visible', timeout: 10000 });
    const persistedTheme = await page.evaluate(() =>
      document.documentElement.getAttribute('data-theme')
    );
    assert.equal(persistedTheme, 'dark', 'Dark theme persisted across page reload');

    await page.getByTestId('nav-calendar').click();
    await page.getByText('Семинар по алгоритмам E2E').waitFor({ state: 'visible' });

    assert.deepEqual(pageErrors, [], `Unexpected page errors: ${pageErrors.join(' | ')}`);
    assert.deepEqual(consoleErrors, [], `Unexpected console errors: ${consoleErrors.join(' | ')}`);

    console.log('E2E_SUCCESS: All 7 tabs, light/dark themes, 2-page PDF unpacking, smooth ink, and persistence passed!');
  } finally {
    if (browser) await browser.close();
    server.kill();
  }
}

run().catch((err) => {
  console.error('E2E_FAILED:', err);
  process.exit(1);
});
