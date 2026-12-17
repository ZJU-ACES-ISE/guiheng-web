import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
const require = createRequire(import.meta.url);
const playwrightRequire = createRequire(require.resolve('playwright'));
const { PNG } = require(join(dirname(playwrightRequire.resolve('playwright-core/package.json')), 'lib/utilsBundle.js'));
function compareScreenshots(actual, expected) {
  const a = PNG.sync.read(actual), b = PNG.sync.read(expected);
  assert.equal(a.width, b.width); assert.equal(a.height, b.height);
  let maxChannelDelta = 0, changedPixels = 0, significantPixels = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    let delta = 0;
    for (let c = 0; c < 3; c++) delta = Math.max(delta, Math.abs(a.data[i+c] - b.data[i+c]));
    maxChannelDelta = Math.max(maxChannelDelta, delta);
    if (delta) changedPixels++;
    // Chromium can round composited shadow/anti-alias channels differently
    // for an isolated document. The supplied CSS and element geometry must match.
    if (delta > 12) significantPixels++;
  }
  return { pixelIdentical: !changedPixels, maxChannelDelta, changedPixels, significantPixels };
}

const base = process.env.BASE_URL || 'http://127.0.0.1:5174';
const output = process.env.QA_OUTPUT || '/tmp/guiheng-v2-qa';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  args: ['--no-sandbox'],
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
});
const result = { version: 'V2.0', date: '2026-10-26', isolatedContexts: true, visual: [], passed: [], failed: [] };
const pages = [
  ['home', '/home', 'home.html'],
  ['workspace', '/workspace?role=lead', 'workspace.html?view=hall&role=lead'],
  ['project-setup', '/projects?project=PRJ-DEMO-106&view=setup&role=lead', 'projects.html?project=PRJ-DEMO-106&view=setup&role=lead'],
  ['project-cases', '/projects?project=PRJ-DEMO-106&view=cases&role=lead', 'projects.html?project=PRJ-DEMO-106&view=cases&role=lead'],
  ['models', '/models?project=PRJ-DEMO-106&role=lead', 'models.html?project=PRJ-DEMO-106&role=lead'],
  ['knowledge', '/knowledge', 'knowledge.html'],
  ['reports', '/reports?project=PRJ-DEMO-106&role=lead', 'reports.html?project=PRJ-DEMO-106&role=lead'],
  ['system', '/system', 'system.html'],
  ['legacy-execution', '/execution', 'execution.html'],
  ['legacy-configuration', '/configuration?project=PRJ-DEMO-106&role=lead', 'configuration.html?project=PRJ-DEMO-106&role=lead'],
  ['dataset-results', '/testing?run=RUN-SHOW-106&view=results&role=lead', 'testing.html?run=RUN-SHOW-106&view=results&role=lead'],
  ['dataset-diagnosis', '/testing?run=RUN-SHOW-106&view=diagnosis&role=lead', 'testing.html?run=RUN-SHOW-106&view=diagnosis&role=lead'],
  ['dataset-running', '/testing?run=RUN-SHOW-103&view=run&role=lead', 'testing.html?run=RUN-SHOW-103&view=run&role=lead'],
  ['simulation-running', '/testing?run=RUN-SHOW-104&view=run&role=lead', 'testing.html?run=RUN-SHOW-104&view=run&role=lead'],
  ['simulation-replay', '/testing?run=RUN-SHOW-104&view=diagnosis&role=lead', 'testing.html?run=RUN-SHOW-104&view=diagnosis&role=lead'],
];
async function context(viewport = { width: 1440, height: 1000 }) {
  const ctx = await browser.newContext({ viewport, locale: 'zh-CN', timezoneId: 'Asia/Shanghai', reducedMotion: 'reduce', acceptDownloads: true });
  await ctx.addInitScript(() => {
    // Freeze media only in the comparison contexts, so both pages decode the same frame.
    HTMLMediaElement.prototype.play = function () { return Promise.resolve(); };
    const NativeDate = Date;
    const fixed = new NativeDate('2026-10-26T07:00:00+08:00').getTime();
    window.Date = class extends NativeDate {
      constructor(...args) { super(...(args.length ? args : [fixed])); }
      static now() { return fixed; }
    };
  });
  return ctx;
}
function child(page) { return page.frames().find(f => f.parentFrame() === page.mainFrame()); }
async function open(page, route) {
  await page.goto(base + route, { waitUntil: 'networkidle' });
  await page.waitForURL(u => u.pathname === '/login');
  if (new URL(page.url()).pathname === '/login') {
    await page.getByRole('tab', { name: '界面演示', exact: true }).click();
    await page.getByLabel('邮箱', { exact: true }).fill('v2-qa@example.com');
    await page.getByLabel('密码', { exact: true }).fill('v2-isolated-qa');
    await page.locator('button[type=submit]').click();
  }
  await page.locator('iframe').waitFor();
  await page.frameLocator('iframe').locator('#main').waitFor();
  await page.locator('.prototype-host-loading').waitFor({ state: 'hidden' });
  await page.locator('.ant-message-notice').waitFor({ state: 'hidden' });
  return child(page);
}
async function settle(page, frame = page.mainFrame()) {
  await frame.evaluate(async () => {
    await document.fonts.ready;
    document.activeElement?.blur();
    await Promise.all([...document.querySelectorAll('video')].map(async video => {
      video.pause();
      if (!video.currentSrc && !video.src) return;
      if (video.readyState < 2) await new Promise(resolve => {
        video.addEventListener('loadeddata', resolve, { once: true }); setTimeout(resolve, 3000);
      });
      if (video.readyState >= 2) await new Promise(resolve => {
        video.addEventListener('seeked', resolve, { once: true });
        video.currentTime = Math.min(0.25, video.duration / 2); setTimeout(resolve, 1500);
      });
    }));
  });
  await page.mouse.move(page.viewportSize().width - 2, page.viewportSize().height - 2);
  await page.waitForTimeout(200);
}
async function check(name, fn, viewport) {
  if (process.env.TEST_FILTER && !new RegExp(process.env.TEST_FILTER).test(name)) return;
  const ctx = await context(viewport), page = await ctx.newPage(), errors = [];
  page.setDefaultTimeout(20000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => {
    // Fresh demo contexts have no gateway Cookie; the initial session probe must
    // return 401. Every other local HTTP error still fails this regression.
    if (r.request().method() === 'GET' && new URL(r.url()).pathname === '/integration/bootstrap' && r.status() === 401) {
      (result.expectedUnauthenticatedSessionChecks ||= []).push(name);
    } else if (r.status() >= 400 && r.url().startsWith(base)) errors.push(`${r.status()} ${r.url()}`);
  });
  try {
    await fn(page, ctx);
    assert.deepEqual(errors, [], 'No page exceptions or local HTTP errors');
    result.passed.push(name); console.log('PASS', name);
  } catch (error) {
    result.failed.push({ name, error: error.stack, pageURL: page.url(), frameURL: child(page)?.url() }); console.error('FAIL', name, error.message);
    await page.screenshot({ path: `${output}/${name}-failure.png` }).catch(() => {});
    await writeFile(`${output}/${name}-failure.txt`, (await child(page)?.locator('body').innerText().catch(() => '')) || await page.locator('body').innerText());
  } finally { await ctx.close(); }
}
try {
  for (const width of [1440, 390]) {
    for (const [name, route, source] of pages) {
      await check(`${name}-${width}`, async page => {
        const frame = await open(page, route);
        const text = await frame.locator('#main').innerText();
        assert(text.trim().length > 5, 'Main content rendered');
        const broken = await frame.locator('img').evaluateAll(images => images.filter(i => i.getBoundingClientRect().width && (!i.complete || !i.naturalWidth)).map(i => i.src));
        assert.deepEqual(broken, [], 'No broken images');
        const referenceContext = await context({ width, height: 1000 });
        try {
          const reference = await referenceContext.newPage();
          await reference.goto(base + '/prototypes/' + source, { waitUntil: 'networkidle' });
          await settle(page, frame); await settle(reference);
          const videos = await frame.locator('video').count();
          assert.equal(videos, await reference.locator('video').count(), 'Same media elements');
          const actual = await page.screenshot({ animations: 'disabled', mask: [frame.locator('video')] });
          const expected = await reference.screenshot({ animations: 'disabled', mask: [reference.locator('video')] });
          await writeFile(`${output}/${name}-${width}-actual.png`, actual);
          await writeFile(`${output}/${name}-${width}-reference.png`, expected);
          const comparison = compareScreenshots(actual, expected);
          const geometry = await frame.locator('.app-header').evaluate(e => ({ width: e.getBoundingClientRect().width, height: e.getBoundingClientRect().height }));
          const referenceGeometry = await reference.locator('.app-header').evaluate(e => ({ width: e.getBoundingClientRect().width, height: e.getBoundingClientRect().height }));
          assert.deepEqual(geometry, referenceGeometry, 'Header matches the source at the same viewport');
          result.visual.push({ name, width, ...comparison, geometry, maskedDynamicVideos: videos });
          assert.equal(comparison.significantPixels, 0, 'No visible pixel differences from the supplied source');
        } finally { await referenceContext.close(); }
      }, { width, height: 1000 });
    }
  }
  await check('navigation-and-history', async page => {
    await open(page, '/workspace?role=lead');
    await page.frameLocator('iframe').getByRole('button', { name: '知识库', exact: true }).click();
    await page.waitForURL(u => u.pathname === '/knowledge');
    await page.frameLocator('iframe').getByRole('button', { name: '系统管理', exact: true }).click();
    await page.waitForURL(u => u.pathname === '/system');
    await page.evaluate(() => history.back()); await page.waitForURL(u => u.pathname === '/knowledge');
    await page.frameLocator('iframe').locator('body.knowledge-page').waitFor();
    await page.evaluate(() => history.back()); await page.waitForURL(u => u.pathname === '/workspace');
    await page.evaluate(() => history.forward()); await page.waitForURL(u => u.pathname === '/knowledge');
    assert(!page.url().includes('/prototypes/'), 'Outer URL stays on the application route');
  });
  await check('project-create-and-shared-data', async page => {
    await open(page, '/workspace?role=lead');
    let f = page.frameLocator('iframe');
    await f.locator('#newTask').click();
    await f.locator('#newProjectDialog[open]').waitFor();
    assert.equal(await f.locator('#newProjectKnowledgeLibrary').inputValue(), 'eu-ai-act');
    await f.locator('#newProjectName').fill('V2 隔离验收项目');
    await f.locator('#newProjectOrganization').fill('验收责任单位');
    await f.locator('[data-new-project-case]').first().check();
    await f.locator('#createProjectConfirm').click();
    await page.waitForURL(u => u.pathname === '/projects' && u.searchParams.get('project')?.startsWith('PRJ-'));
    await f.locator('#main').getByText('V2 隔离验收项目', { exact: false }).first().waitFor();
    const id = new URL(page.url()).searchParams.get('project');
    assert(id && id !== 'PRJ-DEMO-106');
    assert(await child(page).evaluate(id => !!JSON.parse(localStorage.getItem('reggauge-projects-v1')).projects.find(p => p.id === id), id));
  });
  await check('run-tabs-review-and-download', async page => {
    await open(page, '/testing?run=RUN-SHOW-106&view=results&role=lead');
    const f = page.frameLocator('iframe');
    assert.deepEqual(await f.locator('.workspace-tabs [role=tab]').allTextContents(), ['样本诊断', '执行过程', '结果概览']);
    await f.locator('#reviewResults').click();
    await f.locator('#reviewNote').waitFor();
    await f.locator('#reviewNote').fill('V2 浏览器隔离验收：确认示例指标及结果。');
    await f.locator('#saveReview').click();
    await f.getByText('V2 浏览器隔离验收：确认示例指标及结果。', { exact: true }).waitFor();
    await f.locator('.workspace-downloads summary').click();
    const downloaded = page.waitForEvent('download');
    await f.locator('#exportSnapshot').click();
    const download = await downloaded;
    assert(download.suggestedFilename().includes('RUN-SHOW-106'));
    await download.saveAs(`${output}/run-config-and-results.json`);
    await f.getByRole('tab', { name: '样本诊断', exact: true }).click();
    await page.waitForURL(u => u.pathname === '/testing' && u.searchParams.get('view') === 'diagnosis');
  });
  await check('viewer-permissions', async page => {
    await open(page, '/workspace?role=viewer');
    assert(await page.frameLocator('iframe').locator('#newTask').isDisabled());
    await page.frameLocator('iframe').locator('.title-user-toggle').click();
    await page.frameLocator('iframe').locator('#demoRole').selectOption('lead');
    await page.frameLocator('iframe').locator('#newTask:not(:disabled)').waitFor();
    assert(await page.frameLocator('iframe').locator('#newTask').isEnabled());
  });
} finally {
  await browser.close();
  await writeFile(`${output}/results.json`, JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ passed: result.passed.length, failed: result.failed.length, visual: result.visual.length }));
  if (result.failed.length) process.exitCode = 1;
}
