// Verifies the Android WebView migration on the built web bundle:
//   1. phone-width layout uses the bottom navigation bar,
//   2. theme switching syncs native status/navigation bar colors,
//   3. language switching keeps the /<lang> URL convention,
//   4. receipt PNG and PDF exports reach the Android bridge with valid bytes,
//   5. without the bridge, the browser download path still works.
const { chromium } = require('playwright');
const fs = require('fs');
const http = require('http');
const path = require('path');

const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const distRoot = path.resolve('dist');
  let file = path.resolve(distRoot, '.' + p);
  if (!file.startsWith(distRoot) || !fs.existsSync(file)) {
    file = path.join(distRoot, 'index.html');
  }
  if (!fs.existsSync(file)) {
    res.writeHead(404);
    res.end('not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

(async () => {
  await new Promise((r) => server.listen(5617, r));
  const browser = await chromium.launch({ channel: 'msedge' });
  let failures = 0;
  const check = (name, ok, detail) => {
    console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`);
    if (!ok) failures++;
  };

  const createOrderAndOpenReceipt = async (page) => {
    await page.locator('.mobile-nav .nav-btn').nth(1).click();
    await page.locator('.add-actions .btn').click();
    await page.locator('.item-table .note-input').first().fill('Android test');
    await page.locator('.page-head-actions .btn.primary').click();
    await page.waitForTimeout(300);
    await page.locator('.mobile-nav .nav-btn').nth(3).click();
    await page.waitForTimeout(300);
    await page.locator('.order-head .link').first().click();
    await page.locator('.order-actions .btn.small').nth(1).click();
    await page.waitForSelector('.receipt-preview img', { timeout: 15000 });
  };

  // --- Pass 1: Android bridge present ---
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    window.__bridgeCalls = [];
    window.GreatPrintBridge = {
      getPlatform: () => 'android',
      setChromeColor: (dark) => window.__bridgeCalls.push({ method: 'setChromeColor', dark }),
      toast: (msg) => window.__bridgeCalls.push({ method: 'toast', msg }),
      saveFile: (base64, name, mime) =>
        window.__bridgeCalls.push({ method: 'saveFile', base64, name, mime }),
    };
  });
  await page.goto('http://localhost:5617/');
  await page.waitForTimeout(800);

  const layout = await page.evaluate(() => ({
    mobileNav: getComputedStyle(document.querySelector('.mobile-nav')).display,
    sidebar: getComputedStyle(document.querySelector('.sidebar')).display,
    overflow: document.documentElement.scrollWidth - window.innerWidth,
  }));
  check('phone bottom nav visible', layout.mobileNav === 'flex', layout.mobileNav);
  check('desktop sidebar hidden', layout.sidebar === 'none', layout.sidebar);
  check('no horizontal page overflow', layout.overflow <= 1, `${layout.overflow}px`);
  const insets = await page.evaluate(() => ({
    flag: document.documentElement.dataset.nativeInsets,
    safeBottom: getComputedStyle(document.documentElement).getPropertyValue('--safe-bottom').trim(),
  }));
  check('native insets handled once', insets.flag === 'true' && insets.safeBottom === '0px', JSON.stringify(insets));

  const initialCalls = await page.evaluate(() => window.__bridgeCalls);
  check('initial dark-mode sync', initialCalls.some((c) => c.method === 'setChromeColor'));

  // Open the "more" sheet and switch to dark + English.
  await page.locator('.mobile-nav .nav-btn').nth(5).click();
  await page.locator('.mobile-sheet .theme-row .btn').nth(1).click();
  const theme = await page.evaluate(() => document.documentElement.dataset.theme);
  check('dark theme applied', theme === 'dark', theme);
  await page.locator('.mobile-sheet .dd-control').click();
  await page.locator('.dd-item', { hasText: 'English' }).click();
  await page.waitForTimeout(200);
  check('language URL synced', new URL(page.url()).pathname === '/en', page.url());

  await createOrderAndOpenReceipt(page);
  await page.locator('.modal .row .btn').nth(0).click();
  await page.locator('.modal .row .btn').nth(1).click();
  await page.waitForTimeout(500);

  const saved = await page.evaluate(() => window.__bridgeCalls.filter((c) => c.method === 'saveFile'));
  const png = saved.find((c) => c.mime === 'image/png');
  const pdf = saved.find((c) => c.mime === 'application/pdf');
  check('PNG sent to Android bridge', !!png && Buffer.from(png.base64, 'base64').subarray(1, 4).toString() === 'PNG');
  check('PDF sent to Android bridge', !!pdf && Buffer.from(pdf.base64, 'base64').subarray(0, 5).toString() === '%PDF-');
  check('no uncaught page errors', errors.length === 0, errors.join(' | ').slice(0, 200));
  await page.close();

  // --- Pass 2: browser fallback (no bridge) ---
  const browserPage = await browser.newPage({ acceptDownloads: true, viewport: { width: 1280, height: 900 } });
  await browserPage.goto('http://localhost:5617/');
  await browserPage.waitForTimeout(600);
  await browserPage.locator('.sidebar .nav-btn').nth(1).click();
  await browserPage.locator('.add-actions .btn').click();
  await browserPage.locator('.page-head-actions .btn.primary').click();
  await browserPage.waitForTimeout(300);
  await browserPage.locator('.sidebar .nav-btn').nth(3).click();
  await browserPage.waitForTimeout(300);
  await browserPage.locator('.order-head .link').first().click();
  await browserPage.locator('.order-actions .btn.small').nth(1).click();
  await browserPage.waitForSelector('.receipt-preview img', { timeout: 15000 });
  const pdfDownload = browserPage.waitForEvent('download');
  await browserPage.locator('.modal .row .btn').nth(1).click();
  const dl = await pdfDownload;
  const buf = fs.readFileSync(await dl.path());
  check('browser PDF download fallback', buf.subarray(0, 5).toString() === '%PDF-', `${buf.length} bytes`);
  await browserPage.close();

  await browser.close();
  server.close();
  console.log(failures === 0 ? '\nALL ANDROID MIGRATION CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => {
  console.error('TEST FAILED:', e);
  server.close();
  process.exit(1);
});
