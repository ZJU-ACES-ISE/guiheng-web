// Uses the original model and data pages against the live backend; no response mocks.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readFile, writeFile, mkdir, unlink } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { basename, resolve } from 'node:path';
import { chromium } from 'playwright';

const base = process.env.BASE_URL || 'http://127.0.0.1:3000';
const directory = resolve(process.env.QA_OUTPUT || '/tmp/guiheng-files-ui');
const accessKey = (process.env.GUIHENG_ACCESS_KEY_STDIN ? readFileSync(0, 'utf8') : await readFile(process.env.GUIHENG_ACCESS_KEY_FILE, 'utf8')).trim();
assert(accessKey);
await mkdir(directory, { recursive: true });
const load = name => readFile(resolve(directory, name), 'utf8').then(JSON.parse);
const state = await load('state.json').catch(() => ({ suffix: randomUUID().slice(0, 8), done: [], data: {} }));
const report = await load('report.json').catch(() => ({ mode: 'original-pages-real-file-upload', operations: {}, checks: [], issues: [], executions: [] }));
const execution = { id: randomUUID(), startedAt: new Date().toISOString(), browserErrors: [] }; report.executions.push(execution);
const persist = async () => { await writeFile(resolve(directory, 'state.json'), JSON.stringify(state, null, 2), { mode: 0o600 }); await writeFile(resolve(directory, 'report.json'), JSON.stringify(report, null, 2)); };
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const current = JSON.parse(await readFile('docs/gateway-openapi-added-20261118.json', 'utf8'));
const previous = JSON.parse(await readFile('docs/gateway-openapi-20261117.json', 'utf8'));
const operations = Object.entries(current.paths).flatMap(([path, item]) => Object.keys(item).filter(method => ['get','put','post','patch','delete'].includes(method) && !previous.paths[path]?.[method]).map(method => ({ key: method.toUpperCase() + ' ' + path, method: method.toUpperCase(), pattern: new RegExp('^' + path.replace(/\{[^}]+\}/g, '[^/]+') + '$') }))).sort((a,b) => b.pattern.source.length - a.pattern.source.length);
assert.equal(operations.length, 12);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true, args: ['--no-sandbox'] });
const context = await browser.newContext({ viewport: { width: 1512, height: 1100 }, acceptDownloads: true });
const page = await context.newPage(); page.setDefaultTimeout(30_000);
page.on('pageerror', error => execution.browserErrors.push({ message: error.message, url: page.url() }));
page.on('response', response => {
  const op = operations.find(op => op.method === response.request().method() && op.pattern.test(new URL(response.url()).pathname));
  if (op && response.ok()) report.operations[op.key] = { status: response.status(), page: new URL(page.url()).pathname, at: new Date().toISOString() };
});
const f = () => page.frameLocator('iframe.prototype-document');
const button = name => f().getByRole('button', { name, exact: true });
const label = name => f().getByLabel(name, { exact: true });
const go = async (path, values = {}) => { await page.goto(base + path + '?' + new URLSearchParams(values), { waitUntil: 'domcontentloaded' }); await f().locator('.gateway-app .gw-content').waitFor(); };
const idle = () => f().locator('[data-action-busy=true]').first().waitFor({ state: 'hidden', timeout: 600_000 });
const perform = async (locator, method, match) => {
  const waiting = page.waitForResponse(response => response.request().method() === method && (typeof match === 'string' ? new URL(response.url()).pathname === match : match.test(new URL(response.url()).pathname)), { timeout: 600_000 });
  const [, response] = await Promise.all([locator.click(), waiting]); await idle();
  if (!response.ok()) throw new Error(`${method} ${new URL(response.url()).pathname}: ${response.status()} ${await response.text().catch(() => 'response unavailable')}`);
  // Chromium can evict an inspector response after a large binary request.
  // Confirm the persisted receipt through the asset read API after the real UI PUT.
  const assetPath = new URL(response.url()).pathname.match(/^(\/api\/v1\/file-assets\/[^/]+)\/content$/)?.[1];
  return assetPath ? (await get(assetPath)).json() : response.json();
};
const step = async (name, task) => {
  if (state.done.includes(name)) return;
  try { await task(); state.done.push(name); report.checks.push({ name, at: new Date().toISOString() }); await persist(); console.log('PASS', name); }
  catch (error) { report.issues.push({ name, message: error.message, at: new Date().toISOString() }); await page.screenshot({ path: resolve(directory, 'failure.png'), fullPage: true }); await writeFile(resolve(directory, 'failure-dom.txt'), await f().locator('body').innerText().catch(() => page.locator('body').innerText())); await persist(); throw error; }
};
const get = async path => { const response = await context.request.get(base + path, { timeout: 300_000 }); assert(response.ok(), `${path} ${response.status()}`); return response; };
const all = async path => { const items = []; for (let n = 1; ; n++) { const part = await (await get(path + `?page=${n}&pageSize=100`)).json(); items.push(...part.items); if (n * part.pageSize >= part.total) return items; } };
const upload = async (kind, fileName, bytes) => {
  await label('上传文件类型').selectOption(kind);
  const pending = f().getByRole('row').filter({ hasText: fileName }).filter({ hasText: '等待上传内容' });
  if (await pending.count()) { await pending.first().getByRole('button', { name: '选择原文件续传', exact: true }).click(); await idle(); }
  // Playwright caps in-memory file payloads at 50 MB; use an actual local file
  // for the real reference model, and remove that temporary copy afterwards.
  const temporary = resolve(directory, basename(fileName)); await writeFile(temporary, bytes, { mode: 0o600 });
  let result;
  try { await label('选择真实文件').setInputFiles(temporary); result = await perform(button(await button('继续上传原文件').count() ? '继续上传原文件' : '上传真实文件'), 'PUT', /\/api\/v1\/file-assets\/[^/]+\/content$/); }
  finally { await unlink(temporary).catch(() => undefined); }
  assert.equal(result.status, 'stored'); assert.equal(result.sha256, hash(bytes)); assert.equal(result.sizeBytes, bytes.length);
  return result;
};
try {
  await page.goto(base + '/login'); await page.getByLabel('开发访问密钥', { exact: true }).fill(accessKey); await page.getByLabel('会话身份', { exact: true }).selectOption('owner'); await page.getByRole('button', { name: '进入真实工作台', exact: true }).click();
  await f().getByRole('heading', { name: '工作台', exact: true }).waitFor();
  const boot = await (await get('/integration/bootstrap')).json(), project = boot.engineeringRunExample.projectId;
  const original = await (await get(`/api/v1/drafts/${boot.engineeringRunExample.draftId}`)).json();
  const bindings = await all(`/api/v1/projects/${project}/runtime-bindings`), source = bindings.find(item => item.modelVersionId === original.model && item.reuseAllowed && !item.disabled);
  assert(source);
  const files = await all(`/api/v1/projects/${project}/file-assets`);
  const referenceModel = files.find(item => item.kind === 'model' && item.status === 'stored' && 'sha256:' + item.sha256 === source.modelIdentity);
  const referenceAnnotation = files.find(item => item.kind === 'annotation' && item.status === 'stored' && item.fileName === 'twelve-real-images.json' && item.validation?.annotations?.sampleCount === 12);
  assert(referenceModel && referenceAnnotation);
  const annotationBytes = await (await get(`/api/v1/file-assets/${referenceAnnotation.assetId}/download`)).body(); assert.equal(hash(annotationBytes), referenceAnnotation.sha256);
  const referenceImage = files.find(item => item.kind === 'image' && item.status === 'stored' && annotationBytes.includes(Buffer.from(item.assetId))); assert(referenceImage);
  await step('register-real-identity-model-through-original-page', async () => {
    await go('/models', { project }); await button('＋ 登记模型').click();
    await label('模型名称').fill('原页面真实文件验收 ' + state.suffix); await label('模型说明').fill('独立版本验证运行复用、真实文件上传及真实预运行。'); await label('版本标签').fill('page-reuse-v1'); await label('模型身份 SHA-256（可选）').fill(source.modelIdentity);
    state.data.model = await perform(button('确认登记'), 'POST', `/api/v1/projects/${project}/models`); await persist();
  });
  const modelId = state.data.model.id, reuseId = state.data.model.latestVersion.id;
  await step('runtime-reuse-with-explicit-protocol-confirmation', async () => {
    await go('/models', { project, modelId, versionId: reuseId }); await label('来源运行协议').selectOption(source.bindingId);
    await label('协议确认').check(); state.data.reuse = await perform(button('确认复用运行绑定'), 'POST', `/api/v1/model-versions/${reuseId}/runtime-reuses`); await persist();
    assert.equal(state.data.reuse.modelVersionId, reuseId); assert.equal(state.data.reuse.formalAcceptance, false);
    await perform(button('查看绑定证据'), 'GET', `/api/v1/runtime-bindings/${state.data.reuse.bindingId}`);
    await f().getByText('此版本已选择运行协议。如需改用另一种接入方式，请登记新的模型版本。', { exact: true }).waitFor();
  });
  await step('register-separate-version-for-real-file-binding', async () => {
    await go('/models', { project, modelId }); await button('＋ 登记新版本').click(); await label('版本标签').fill('page-files-v2'); await label('模型身份 SHA-256（可选）').fill(source.modelIdentity);
    state.data.version = await perform(button('确认登记'), 'POST', `/api/v1/models/${modelId}/versions`); await persist();
  });
  const versionId = state.data.version.id;
  await step('upload-real-model-content-and-read-verified-file-detail', async () => {
    const bytes = await (await get(`/api/v1/file-assets/${referenceModel.assetId}/download`)).body(); assert.equal(hash(bytes), referenceModel.sha256);
    await go('/models', { project, modelId, versionId });
    state.data.modelAsset = await upload('model', `page-${state.suffix}-${referenceModel.fileName}`, bytes); await persist();
    await f().locator(`[data-file-id="${state.data.modelAsset.assetId}"]`).getByRole('button', { name: '文件详情', exact: true }).click(); await idle();
  });
  await step('upload-real-image-preview-and-hash-verified-browser-download', async () => {
    const bytes = await (await get(`/api/v1/file-assets/${referenceImage.assetId}/download`)).body(); assert.equal(hash(bytes), referenceImage.sha256);
    await go('/testing', { project }); state.data.imageAsset = await upload('image', `page-${state.suffix}-${referenceImage.fileName}`, bytes); await persist();
    const row = f().locator(`[data-file-id="${state.data.imageAsset.assetId}"]`);
    await row.getByRole('button', { name: '预览图片', exact: true }).click(); await f().getByAltText('真实图片预览：' + state.data.imageAsset.fileName).waitFor(); await idle();
    const waiting = page.waitForEvent('download'); await row.getByRole('button', { name: '下载原文件', exact: true }).click(); const downloaded = await waiting; assert.equal(await downloaded.failure(), null);
    assert.equal(hash(await readFile(await downloaded.path())), state.data.imageAsset.sha256);
    await page.screenshot({ path: resolve(directory, 'original-real-image-upload.png'), fullPage: true });
  });
  await step('upload-annotations-referencing-real-image-and-read-normalized-boxes', async () => {
    await go('/testing', { project }); const bytes = Buffer.from(annotationBytes.toString('utf8').replaceAll(referenceImage.assetId, state.data.imageAsset.assetId));
    state.data.annotationAsset = await upload('annotation', `page-${state.suffix}-${referenceAnnotation.fileName}`, bytes); await persist();
    const normalized = await perform(f().locator(`[data-file-id="${state.data.annotationAsset.assetId}"]`).getByRole('button', { name: '查看标注', exact: true }), 'GET', `/api/v1/file-assets/${state.data.annotationAsset.assetId}/annotations`); assert(normalized && typeof normalized === 'object');
  });
  await step('bind-uploaded-model-images-and-annotations-through-original-page', async () => {
    await go('/models', { project, modelId, versionId }); await label('运行接入方式').selectOption('files'); await label('来源运行协议').selectOption(source.bindingId);
    await label('本版本模型文件').selectOption(state.data.modelAsset.assetId); await label('数据集标注文件').selectOption(state.data.annotationAsset.assetId);
    await label('文件数据集名称').fill('原页面真实上传数据 ' + state.suffix); await label('文件数据集版本').fill('page-files-v1'); await label('协议确认').check();
    state.data.binding = await perform(button('确认从文件建立绑定'), 'POST', `/api/v1/model-versions/${versionId}/file-runtime-bindings`); await persist(); assert.equal(state.data.binding.sampleCount, 12);
  });
  await step('real-model-pre-run-with-immutable-server-evidence', async () => {
    await go('/models', { project, modelId, versionId }); state.data.probe = await perform(button('执行真实预运行'), 'POST', `/api/v1/runtime-bindings/${state.data.binding.bindingId}/pre-runs`); await persist();
    assert.equal(state.data.probe.valid, true, JSON.stringify(state.data.probe.facts)); await f().getByText('真实预运行：通过', { exact: true }).waitFor();
    await f().getByText('真实推理、样本数量与预运行证据', { exact: true }).click(); await page.screenshot({ path: resolve(directory, 'original-uploaded-files-pre-run.png'), fullPage: true });
  });
  await step('uploaded-files-complete-original-configuration-to-twelve-image-real-run', async () => {
    if (!state.data.fullDraft) {
      await go('/configuration', { project }); await label('配置名称').fill('原页面上传文件完整执行 ' + state.suffix);
      state.data.fullDraft = await perform(button('从内部样例新建配置'), 'POST', /\/api\/v1\/configurations\/[^/]+\/copies$/); await persist();
    }
    const draftId = state.data.fullDraft.draftId;
    if (!state.data.fullReceipt) {
      await go('/configuration', { project, draftId }); await button('2. 模型与数据').click();
      await label('模型与适配版本').selectOption(versionId + ':' + state.data.binding.adapterVersionId);
      await label('数据集版本').selectOption(state.data.binding.datasetVersionId);
      await f().getByLabel('我已核对类别映射', { exact: true }).check(); await idle();
      state.data.fullDraft = await perform(button('保存测试配置'), 'PATCH', `/api/v1/drafts/${draftId}`); await persist();
      await button('4. 输入校验').click(); const input = await perform(button('检查输入数据'), 'POST', `/api/v1/drafts/${draftId}/input-checks`); assert(input.valid); assert.equal(input.facts.sampleCount, 12);
      await button('5. 检查与运行').click(); const preflight = await perform(button('执行前检查'), 'POST', `/api/v1/drafts/${draftId}/preflight`); assert(preflight.valid);
      state.data.fullReceipt = await perform(button('确认启动内部测试'), 'POST', `/api/v1/drafts/${draftId}/runs`); await persist();
    } else await go('/execution', { project, draftId, runId: state.data.fullReceipt.runId });
    await f().getByRole('heading', { name: '运行状态 · 执行成功', exact: true }).waitFor({ timeout: 240_000 });
    assert((await f().locator('.gw-content').innerText()).includes('真实模型推理：true'));
    state.data.fullRun = await (await get(`/api/v1/runs/${state.data.fullReceipt.runId}`)).json(); await persist();
    await page.screenshot({ path: resolve(directory, 'original-uploaded-files-full-run.png'), fullPage: true });
  });
  await step('file-pages-mobile-layout-and-readonly-permissions', async () => {
    await page.setViewportSize({ width: 390, height: 844 }); await go('/testing', { project });
    assert(await f().locator('html').evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'mobile file page overflows');
    await page.screenshot({ path: resolve(directory, 'original-file-page-mobile.png'), fullPage: true });
    await context.request.delete(base + '/integration/session'); await page.goto(base + '/login'); await page.getByLabel('开发访问密钥', { exact: true }).fill(accessKey); await page.getByLabel('会话身份', { exact: true }).selectOption('viewer'); await page.getByRole('button', { name: '进入真实工作台', exact: true }).click();
    await f().getByRole('heading', { name: '工作台', exact: true }).waitFor(); await go('/models', { project, modelId, versionId });
    assert.equal(await button('上传真实文件').count(), 0); assert(await button('执行真实预运行').isDisabled());
  });
  assert.deepEqual(operations.filter(op => !report.operations[op.key]).map(op => op.key), []);
  assert.deepEqual(execution.browserErrors, []);
  report.complete = true;
  console.log('REAL FILE PAGE COVERAGE', Object.keys(report.operations).length + '/' + operations.length);
} finally {
  execution.finishedAt = new Date().toISOString(); await persist(); await context.request.delete(base + '/integration/session').catch(() => undefined); await browser.close();
}
