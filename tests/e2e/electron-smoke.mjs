import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { _electron as electron } from 'playwright';

const SCREENSHOT_DIR =
  'C:/Users/f0r3n/.gemini/antigravity/brain/73ad798a-3196-4937-b7e8-11eab1a34967/scratch/e2e-screenshots';
mkdirSync(SCREENSHOT_DIR, { recursive: true });

function cleanUserDataArtifacts(userDataDir) {
  if (!userDataDir || !existsSync(userDataDir)) return;
  const workspaceFile = join(userDataDir, 'atelier-workspace.json');
  if (existsSync(workspaceFile)) {
    rmSync(workspaceFile, { force: true });
  }
  const tmpFile = `${workspaceFile}.tmp`;
  if (existsSync(tmpFile)) {
    rmSync(tmpFile, { force: true });
  }
  const assetsDir = join(userDataDir, 'board-assets');
  if (existsSync(assetsDir)) {
    for (const entry of readdirSync(assetsDir)) {
      rmSync(join(assetsDir, entry), { recursive: true, force: true });
    }
  }
}

function createValidPdfBuffer() {
  const objects = [];
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');
  objects.push(
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n'
  );
  const stream = 'BT /F1 24 Tf 72 740 Td (Electron Desktop PDF OK) Tj ET\n';
  objects.push(
    `4 0 obj\n<< /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}endstream\nendobj\n`
  );
  objects.push('5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n');

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefPos = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}

async function run() {
  const defaultAppDataDir = process.env.APPDATA ? join(process.env.APPDATA, 'atelier-study') : '';
  // Ensure clean start before launching Electron so we test empty starter state & empty board
  cleanUserDataArtifacts(defaultAppDataDir);

  const app = await electron.launch({
    executablePath: 'd:\\projectX\\node_modules\\electron\\dist\\electron.exe',
    args: ['d:\\projectX'],
    timeout: 20000,
    env: {
      ...process.env,
      NODE_ENV: 'production',
    },
  });

  let resolvedUserDataPath = defaultAppDataDir;
  let closed = false;

  try {
    const win = await app.firstWindow();
    const errors = [];
    win.on('pageerror', (err) => errors.push(err.message));

    await win.getByTestId('dashboard-view').waitFor({ state: 'visible', timeout: 15000 });
    const bridgeInfo = await win.evaluate(async () => {
      const api = window.electronAPI;
      const userDataPath = api?.getUserDataPath ? await api.getUserDataPath() : '';
      return {
        isDesktop: api?.isDesktop ?? false,
        platform: api?.platform ?? 'unknown',
        hasGetUserDataPath: typeof api?.getUserDataPath === 'function',
        hasOpenUserDataFolder: typeof api?.openUserDataFolder === 'function',
        userDataPath,
        theme: document.documentElement.getAttribute('data-theme'),
      };
    });

    assert.equal(bridgeInfo.isDesktop, true, 'Electron preload bridge is injected');
    assert.equal(bridgeInfo.hasGetUserDataPath, true, 'getUserDataPath bridge method exists');
    assert.equal(bridgeInfo.hasOpenUserDataFolder, true, 'openUserDataFolder bridge method exists');
    assert.ok(
      bridgeInfo.userDataPath && bridgeInfo.userDataPath.toLowerCase().includes('atelier-study'),
      `Expected userDataPath to point to atelier-study, got: ${bridgeInfo.userDataPath}`
    );
    assert.equal(bridgeInfo.theme, 'light', 'Expected clean Electron starter theme to be light');
    resolvedUserDataPath = bridgeInfo.userDataPath;

    await win.getByText('Чистое пространство готово к работе').waitFor({ state: 'visible' });
    await win.waitForTimeout(450);
    await win.screenshot({ path: join(SCREENSHOT_DIR, 'electron-desktop-light.png') });

    // Switch to empty Board inside Electron, verify empty hint, and unpack a PDF over file://
    await win.getByTestId('nav-board').click();
    await win.getByTestId('board-view').waitFor({ state: 'visible' });
    await win.getByTestId('board-empty-hint').waitFor({ state: 'visible' });
    const pdfPath = join(SCREENSHOT_DIR, 'electron-test.pdf');
    writeFileSync(pdfPath, createValidPdfBuffer());
    await win.getByTestId('board-file-input').setInputFiles(pdfPath);
    await win.getByText(/Импортировано: 1 элем\./).waitFor({ state: 'visible', timeout: 10000 });
    await win.getByTestId('board-empty-hint').waitFor({ state: 'detached' });

    // Switch to Dark Theme and capture
    await win.getByTestId('theme-toggle').click();
    await win.waitForTimeout(350);
    assert.equal(
      await win.evaluate(() => document.documentElement.getAttribute('data-theme')),
      'dark',
      'Electron theme switched to dark'
    );
    await win.screenshot({ path: join(SCREENSHOT_DIR, 'electron-desktop-dark.png') });

    // Open Settings, verify storage path display, and run "Очистить всё"
    await win.getByTestId('open-settings').click();
    const settingsDialog = win.getByRole('dialog');
    await settingsDialog.waitFor({ state: 'visible' });
    const displayedPath = await settingsDialog.getByTestId('settings-storage-path').textContent();
    assert.equal(
      displayedPath?.trim(),
      resolvedUserDataPath,
      'Settings modal displays exact Electron userData path'
    );
    await settingsDialog.getByTestId('settings-clear-all').click();
    await settingsDialog.getByTestId('settings-confirm-clear').click();
    await settingsDialog
      .getByText('Все данные очищены. Стартовое пространство пустое')
      .waitFor({ state: 'visible' });
    await win.waitForTimeout(450);

    // Verify cleared workspace persisted on disk as clean empty state
    const workspaceFile = join(resolvedUserDataPath, 'atelier-workspace.json');
    assert.ok(existsSync(workspaceFile), 'Cleared workspace file should exist before final cleanup');
    const savedAfterClear = JSON.parse(readFileSync(workspaceFile, 'utf-8'));
    assert.equal(savedAfterClear.settings.theme, 'light');
    assert.equal(savedAfterClear.subjects.length, 0);
    assert.equal(savedAfterClear.tasks.length, 0);
    assert.equal(savedAfterClear.events.length, 0);
    assert.equal(savedAfterClear.cards.length, 0);
    assert.equal(savedAfterClear.notes.length, 0);
    assert.equal(savedAfterClear.boards.length, 1);
    assert.equal(savedAfterClear.boards[0].elements.length, 0);

    assert.deepEqual(errors, [], `Unexpected Electron renderer errors: ${errors.join(' | ')}`);
    await app.close();
    closed = true;

    // Remove test workspace/asset files so %APPDATA%/atelier-study stays completely pristine
    cleanUserDataArtifacts(resolvedUserDataPath);

    console.log('ELECTRON_SMOKE_SUCCESS:', JSON.stringify(bridgeInfo));
  } finally {
    if (!closed) {
      await app.close();
    }
    cleanUserDataArtifacts(resolvedUserDataPath);
  }
}

run().catch((err) => {
  console.error('ELECTRON_SMOKE_FAILED:', err);
  process.exit(1);
});
