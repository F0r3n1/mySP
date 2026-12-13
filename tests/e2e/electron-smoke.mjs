import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { _electron as electron } from 'playwright';

const SCREENSHOT_DIR =
  'C:/Users/f0r3n/.gemini/antigravity/brain/73ad798a-3196-4937-b7e8-11eab1a34967/scratch/e2e-screenshots';
mkdirSync(SCREENSHOT_DIR, { recursive: true });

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
  const app = await electron.launch({
    executablePath: 'd:\\projectX\\node_modules\\electron\\dist\\electron.exe',
    args: ['d:\\projectX'],
    timeout: 20000,
    env: {
      ...process.env,
      NODE_ENV: 'production',
    },
  });

  try {
    const win = await app.firstWindow();
    const errors = [];
    win.on('pageerror', (err) => errors.push(err.message));

    await win.getByTestId('dashboard-view').waitFor({ state: 'visible', timeout: 15000 });
    const bridgeInfo = await win.evaluate(() => ({
      isDesktop: window.electronAPI?.isDesktop ?? false,
      platform: window.electronAPI?.platform ?? 'unknown',
      theme: document.documentElement.getAttribute('data-theme'),
    }));

    assert.equal(bridgeInfo.isDesktop, true, 'Electron preload bridge is injected');

    await win.waitForTimeout(450);
    await win.screenshot({ path: join(SCREENSHOT_DIR, 'electron-desktop-light.png') });

    // Switch to Board inside Electron and unpack a PDF over file://
    await win.getByTestId('nav-board').click();
    await win.getByTestId('board-view').waitFor({ state: 'visible' });
    const pdfPath = join(SCREENSHOT_DIR, 'electron-test.pdf');
    writeFileSync(pdfPath, createValidPdfBuffer());
    await win.getByTestId('board-file-input').setInputFiles(pdfPath);
    await win.getByText(/Импортировано: 1 элем\./).waitFor({ state: 'visible', timeout: 10000 });

    // Switch back to Dark Theme and capture
    await win.getByTestId('theme-toggle').click();
    await win.waitForTimeout(350);
    await win.screenshot({ path: join(SCREENSHOT_DIR, 'electron-desktop-dark.png') });

    // Reset to clean demo data so userData starts pristine for the user
    await win.getByTestId('open-settings').click();
    await win.getByRole('button', { name: /Сбросить/i }).click();
    await win.waitForTimeout(350);

    assert.deepEqual(errors, [], `Unexpected Electron renderer errors: ${errors.join(' | ')}`);
    console.log('ELECTRON_SMOKE_SUCCESS:', JSON.stringify(bridgeInfo));
  } finally {
    await app.close();
  }
}

run().catch((err) => {
  console.error('ELECTRON_SMOKE_FAILED:', err);
  process.exit(1);
});
