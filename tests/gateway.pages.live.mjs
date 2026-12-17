// Real UI acceptance of the original page routes. No response mocking or demo stores.
// Resume with the same QA_OUTPUT; credentials stay in memory and are never recorded.
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const base = process.env.BASE_URL || 'http://127.0.0.1:3000';
const directory = resolve(process.env.QA_OUTPUT || '/tmp/guiheng-gateway-pages-ui');
const accessKey = (process.env.GUIHENG_ACCESS_KEY_STDIN ? readFileSync(0, 'utf8') : await readFile(process.env.GUIHENG_ACCESS_KEY_FILE, 'utf8')).trim();
assert(accessKey);
await mkdir(directory, { recursive: true });
const read = name => readFile(resolve(directory, name), 'utf8').then(JSON.parse);
const state = await read('state.json').catch(() => ({ suffix: randomUUID().slice(0, 8), done: [], data: {} }));
const report = await read('report.json').catch(() => ({ mode: 'original-pages-real-backend', startedAt: new Date().toISOString(), operations: {}, checks: [], issues: [], browserErrors: [] }));
const persist = async () => { await writeFile(resolve(directory, 'state.json'), JSON.stringify(state, null, 2), { mode: 0o600 }); await writeFile(resolve(directory, 'report.json'), JSON.stringify(report, null, 2)); };
const schema = JSON.parse(await readFile('docs/gateway-openapi-20261117.json', 'utf8'));
const operations = Object.entries(schema.paths).flatMap(([path, item]) => Object.keys(item).filter(method => ['get','put','post','patch','delete'].includes(method)).map(method => ({ key: method.toUpperCase() + ' ' + path, method: method.toUpperCase(), pattern: new RegExp('^' + path.replace(/\{[^}]+\}/g, '[^/]+') + '$') }))).sort((a,b) => b.pattern.source.length - a.pattern.source.length);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true, args: ['--no-sandbox'] });
const context = await browser.newContext({ viewport: { width: 1512, height: 1100 }, acceptDownloads: true });
const page = await context.newPage(); page.setDefaultTimeout(20_000);
page.on('pageerror', error => { report.browserErrors.push({ message: error.message, url: page.url(), at: new Date().toISOString() }); });
page.on('response', response => {
  const op = operations.find(op => op.method === response.request().method() && op.pattern.test(new URL(response.url()).pathname));
  if (op && response.status() >= 200 && response.status() < 300) report.operations[op.key] = { status: response.status(), page: new URL(page.url()).pathname, at: new Date().toISOString() };
});
const f = () => page.frameLocator('iframe.prototype-document');
const button = name => f().getByRole('button', { name, exact: true });
const label = name => f().getByLabel(name, { exact: true });
const go = async (path, values = {}) => {
  const params = new URLSearchParams(values); await page.goto(base + path + (params.size ? '?' + params : ''), { waitUntil: 'domcontentloaded' });
  await f().locator('.gateway-app .gw-content').waitFor();
};
const perform = async (locator, method, match, json = true) => {
  const waiting = page.waitForResponse(response => response.request().method() === method && (typeof match === 'string' ? new URL(response.url()).pathname === match : match.test(new URL(response.url()).pathname)), { timeout: 90_000 });
  const [, response] = await Promise.all([locator.click(), waiting]);
  await f().locator('[data-action-busy=true]').first().waitFor({ state: 'hidden' });
  assert(response.ok(), `${method} ${new URL(response.url()).pathname}: ${response.status()} ${await response.text()}`);
  return json ? response.json() : response;
};
const downloadUI = async locator => {
  const waiting = page.waitForEvent('download', { timeout: 90_000 }); await locator.click(); const download = await waiting;
  await f().locator('[data-action-busy=true]').first().waitFor({ state: 'hidden' });
  assert.equal(await download.failure(), null); const file = await download.path(); const bytes = await readFile(file);
  report.checks.push({ name: 'browser-download', fileName: download.suggestedFilename(), size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
  return bytes;
};
const step = async (name, task) => {
  if (state.done.includes(name)) return;
  try { await task(); state.done.push(name); report.checks.push({ name, at: new Date().toISOString() }); await persist(); console.log('PASS', name); }
  catch (error) { report.issues.push({ name, message: error.message, at: new Date().toISOString() }); await page.screenshot({ path: resolve(directory, 'failure.png'), fullPage: true }); await writeFile(resolve(directory, 'failure-dom.txt'), await f().locator('body').innerText().catch(() => page.locator('body').innerText())); await persist(); throw error; }
};
const login = async (target, profile) => {
  await target.goto(base + '/login'); await target.getByLabel('开发访问密钥', { exact: true }).fill(accessKey);
  await target.getByLabel('会话身份', { exact: true }).selectOption(profile);
  await target.getByRole('button', { name: '进入真实工作台', exact: true }).click();
  await target.frameLocator('iframe.prototype-document').getByRole('heading', { name: '工作台', exact: true }).waitFor();
};
try {
  await login(page, 'owner');
  await step('original-workbench-create-project', async () => {
    await button('＋ 新建项目').click(); await label('项目名称').fill('原页面联调验收项目 ' + state.suffix); await label('项目编号').fill('PAGE-QA-' + state.suffix);
    state.data.project = await perform(button('创建项目'), 'POST', '/api/v1/projects'); await persist();
    await f().getByRole('heading', { name: state.data.project.name, exact: true }).waitFor();
  });
  const project = state.data.project.id;
  await step('project-case-catalog-versions-and-save-scope', async () => {
    await go('/projects', { project }); await label('按编号查找用例').fill('TC-ACC-02'); await perform(button('按编号查找'), 'GET', '/api/v1/test-cases/by-code/TC-ACC-02');
    await button('选择这个版本').first().click(); await perform(button('读取全局版本目录'), 'GET', /\/api\/v1\/test-case-versions$/);
    state.data.plan = await perform(button('保存项目用例范围'), 'PUT', `/api/v1/projects/${project}/test-cases`);
    assert.equal(state.data.plan.items.length, 1);
  });
  await step('register-model-and-versions-in-original-page', async () => {
    await go('/models', { project }); await button('＋ 登记模型').click();
    await label('模型名称').fill('原页面验收模型 ' + state.suffix); await label('模型说明').fill('独立联调资源，仅登记元数据。'); await label('版本标签').fill('page-v1');
    state.data.identity = 'sha256:' + createHash('sha256').update('metadata-only page QA ' + state.suffix).digest('hex');
    await label('模型身份 SHA-256（可选）').fill(state.data.identity);
    state.data.model = await perform(button('确认登记'), 'POST', `/api/v1/projects/${project}/models`); await persist();
    await button('＋ 登记新版本').waitFor(); await button('＋ 登记新版本').click(); await label('版本标签').fill('page-v2');
    state.data.version = await perform(button('确认登记'), 'POST', `/api/v1/models/${state.data.model.id}/versions`); await persist();
    await f().getByRole('heading', { name: '模型契约 · page-v2', exact: true }).waitFor();
  });
  const version = state.data.version.id;
  await step('contract-form-save-freeze-two-versions-compare-export-import', async () => {
    await go('/models', { project, modelId: state.data.model.id, versionId: version });
    await label('容器镜像').fill('frontend-page-qa/metadata-only:1'); await label('镜像摘要 sha256:').fill('sha256:' + 'a'.repeat(64));
    await label('输入形状').fill('1,3,300,300'); await label('类别映射 JSON').fill('{"0":"car"}'); await label('启动参数（每行一项）').fill('/metadata-only');
    await perform(button('保存契约草稿'), 'PUT', `/api/v1/model-versions/${version}/contract-draft`);
    state.data.frozen1 = await perform(button('冻结已保存契约'), 'POST', `/api/v1/model-versions/${version}/revisions`); await persist();
    await label('超时秒数').fill('121'); await perform(button('保存契约草稿'), 'PUT', `/api/v1/model-versions/${version}/contract-draft`);
    state.data.frozen2 = await perform(button('冻结已保存契约'), 'POST', `/api/v1/model-versions/${version}/revisions`); await persist();
    await perform(button('查看声明').first(), 'GET', new RegExp(`/api/v1/model-versions/${version}/revisions/[^/]+$`));
    const bytes = await downloadUI(button('导出 JSON').first()); state.data.contractExport = JSON.parse(bytes.toString('utf8'));
    await label('对比版本 A').selectOption(state.data.frozen1.id); await label('对比版本 B').selectOption(state.data.frozen2.id);
    const diff = await perform(button('对比声明差异'), 'GET', `/api/v1/model-versions/${version}/revision-comparison`); assert(diff.changes.some(item => item.path.includes('timeout')));
    await label('适配契约 JSON').fill(JSON.stringify(state.data.contractExport)); await perform(button('导入到当前草稿'), 'POST', `/api/v1/model-versions/${version}/contract-imports`);
  });
  await step('dataset-template-import-list-detail-samples-export', async () => {
    await go('/testing', { project }); const template = JSON.parse((await downloadUI(button('下载 JSON 模板'))).toString('utf8'));
    template.datasetKey = 'page-qa-' + state.suffix; template.name = '原页面清单 ' + state.suffix; template.version = 'page-v1';
    await label('数据清单内容').fill(JSON.stringify(template)); state.data.manifest = await perform(button('确认登记清单'), 'POST', `/api/v1/projects/${project}/dataset-manifests`); await persist();
    await f().getByRole('heading', { name: template.name, exact: true }).waitFor();
    const exported = JSON.parse((await downloadUI(button('导出清单'))).toString('utf8')); assert.deepEqual(exported.samples, template.samples);
  });
  await step('new-empty-configuration-copy-and-archive', async () => {
    await go('/configuration', { project }); await label('配置名称').fill('原页面空白配置 ' + state.suffix);
    state.data.emptyDraft = await perform(button('创建空白配置'), 'POST', `/api/v1/projects/${project}/drafts`); await persist();
    await go('/tasks', { project }); await button('复制').first().click(); await label('新配置名称').fill('原页面待归档副本 ' + state.suffix);
    state.data.archivedCopy = await perform(button('确认复制'), 'POST', new RegExp(`/api/v1/configurations/${state.data.emptyDraft.draftId}/copies$`)); await persist();
    await go('/tasks', { project }); const row = f().getByRole('row').filter({ hasText: '原页面待归档副本 ' + state.suffix }); await row.getByRole('button', { name: '归档', exact: true }).click();
    await perform(button('确认归档'), 'DELETE', `/api/v1/drafts/${state.data.archivedCopy.draftId}`);
  });
  await step('copy-existing-executable-example-into-new-configuration', async () => {
    await go('/configuration', { project }); await label('配置名称').fill('原页面真实执行验收 ' + state.suffix);
    state.data.draft = await perform(button('从内部样例新建配置'), 'POST', /\/api\/v1\/configurations\/[^/]+\/copies$/); await persist();
    assert.notEqual(state.data.draft.project, project); state.data.engineeringProject = state.data.draft.project;
    await button('1. 基础信息').click(); await label('配置备注').fill('原页面入口验收；保留独立配置，不修改原样例。');
    state.data.draft = await perform(button('保存测试配置'), 'PATCH', `/api/v1/drafts/${state.data.draft.draftId}`); await persist();
  });
  const engineeringProject = state.data.engineeringProject, draftId = state.data.draft.draftId;
  await step('original-five-step-form-input-preflight-real-run', async () => {
    await go('/configuration', { project: engineeringProject, draftId }); await button('2. 模型与数据').click();
    await perform(button('查看模型就绪证据'), 'GET', /\/api\/v1\/model-versions\/[^/]+\/readiness$/);
    await button('3. 用例与参数').click(); await f().getByText('TC-ACC-02 · 评价协议与指标', { exact: true }).waitFor();
    // Labels are provided by the actual parameter schema, not a test-side mock.
    const numeric = f().locator('fieldset input[type=number]').first(); await numeric.fill('0.55');
    await perform(button('保存测试配置'), 'PUT', `/api/v1/drafts/${draftId}/cases/TC-ACC-02`);
    await button('4. 输入校验').click(); const input = await perform(button('检查输入数据'), 'POST', `/api/v1/drafts/${draftId}/input-checks`); assert.equal(input.valid, true); assert.equal(input.facts.sampleCount, 12);
    await perform(button('最近检查记录'), 'GET', `/api/v1/drafts/${draftId}/input-checks/latest`);
    await button('5. 检查与运行').click(); const preflight = await perform(button('执行前检查'), 'POST', `/api/v1/drafts/${draftId}/preflight`); assert(preflight.valid); state.data.preflight = preflight; await persist();
    state.data.receipt = await perform(button('确认启动内部测试'), 'POST', `/api/v1/drafts/${draftId}/runs`); await persist();
    await f().getByRole('heading', { name: '运行状态 · 执行成功', exact: true }).waitFor({ timeout: 180_000 });
    assert((await f().locator('.gw-content').innerText()).includes('真实模型推理：true'));
    await downloadUI(button('校验后下载').nth(0)); await downloadUI(button('校验后下载').nth(1)); await downloadUI(button('校验后下载').nth(2));
    await page.screenshot({ path: resolve(directory, 'original-real-run.png'), fullPage: true });
  });
  await step('resume-exact-command-after-accepted-run-and-page-refresh', async () => {
    const receipt = state.data.receipt;
    // Reproduce a browser reload after acceptance but before receipt processing.
    await page.evaluate(({ id, receipt, fingerprint }) => sessionStorage.setItem('guiheng.integration.pending.' + id, JSON.stringify({ draftId: id, body: { requestId: receipt.requestId, expectedRevision: receipt.draftRevision, preflightFingerprint: fingerprint } })), { id: draftId, receipt, fingerprint: state.data.preflight.fingerprint });
    await go('/configuration', { project: engineeringProject, draftId }); await button('5. 检查与运行').click();
    const replay = await perform(button('查询或重试原运行请求'), 'GET', `/api/v1/commands/${receipt.requestId}`); assert.equal(replay.runId, receipt.runId);
  });
  await step('second-real-run-and-server-side-history-comparison', async () => {
    await go('/configuration', { project: engineeringProject, draftId }); await button('5. 检查与运行').click(); await perform(button('执行前检查'), 'POST', `/api/v1/drafts/${draftId}/preflight`);
    state.data.receipt2 = await perform(button('确认启动内部测试'), 'POST', `/api/v1/drafts/${draftId}/runs`); await persist();
    await f().getByRole('heading', { name: '运行状态 · 执行成功', exact: true }).waitFor({ timeout: 180_000 });
    await go('/history', { project: engineeringProject, draftId }); const checkboxes = f().locator('.gw-table input[type=checkbox]'); await checkboxes.nth(0).check(); await checkboxes.nth(1).check();
    const compared = await perform(button('对比所选两个运行'), 'POST', '/api/v1/run-comparisons'); assert(compared.rows.some(row => row.comparable && row.delta === 0));
    await page.screenshot({ path: resolve(directory, 'original-history-comparison.png'), fullPage: true });
  });
  await step('rule-form-save-submit-confirm-trial-download-withdraw', async () => {
    const runId = state.data.receipt.runId; await go('/testing', { project: engineeringProject, tab: 'rules', runId }); await button('＋ 新建规则').click();
    await label('规则名称').fill('原页面内部试算规则 ' + state.suffix); await label('规则说明').fill('0.21仅为独立验收输入，不是项目批准门槛。');
    await label('测试用例').selectOption('TC-ACC-02'); await label('评价 IoU 阈值').fill('0.55');
    await f().getByLabel(/Precision.*门槛|精确率.*门槛/i).fill('0.21');
    state.data.rule = await perform(button('保存规则草稿'), 'POST', `/api/v1/projects/${engineeringProject}/decision-rules`); await persist();
    await label('规则说明').fill('原页面明确填写的独立规则验收；仅用于内部试算。');
    state.data.rule = await perform(button('保存规则草稿'), 'PUT', `/api/v1/decision-rule-versions/${state.data.rule.ruleVersionId}`); await persist();
    await go('/testing', { project: engineeringProject, tab: 'rules', runId }); const row = f().getByRole('row').filter({ hasText: '原页面内部试算规则 ' + state.suffix }); await perform(row.getByRole('button', { name: '打开规则版本' }), 'GET', `/api/v1/decision-rule-versions/${state.data.rule.ruleVersionId}`);
    await perform(button('提交此版本待确认'), 'POST', `/api/v1/decision-rule-versions/${state.data.rule.ruleVersionId}/submit`);
    await label('规则确认依据').fill(`独立页面验收，真实运行 ${runId}；不作为正式合格结论。`); await perform(button('确认这个规则版本'), 'POST', `/api/v1/decision-rule-versions/${state.data.rule.ruleVersionId}/confirm`);
    await label('选择试算规则版本').selectOption(state.data.rule.ruleVersionId); state.data.trial = await perform(button('运行内部试算'), 'POST', `/api/v1/runs/${runId}/rule-trials`); await persist();
    await perform(button('查看试算').last(), 'GET', `/api/v1/rule-trials/${state.data.trial.trialId}`);
    for (const artifact of state.data.trial.artifacts) await downloadUI(button('下载 ' + (artifact.fileName || artifact.role)));
    await label('撤回原因').fill('独立页面验收完成，保留原运行及试算记录。'); await perform(button('撤回此规则版本'), 'POST', `/api/v1/decision-rule-versions/${state.data.rule.ruleVersionId}/withdraw`);
  });
  await step('original-run-review-and-separate-comment', async () => {
    const runId = state.data.receipt.runId; await go('/execution', { project: engineeringProject, runId });
    await label('复核意见').selectOption('confirmed'); await label('复核说明').fill('独立页面验收：已核对真实推理、12张输入、冻结配置和下载文件；仅确认内部结果来源。');
    await perform(button('提交复核记录'), 'POST', `/api/v1/runs/${runId}/cases/TC-ACC-02/reviews`);
    await label('独立工程说明').fill('独立说明，不修改指标，不代替正式验收。'); await perform(button('添加工程说明'), 'POST', `/api/v1/runs/${runId}/cases/TC-ACC-02/comments`);
  });
  await step('report-source-check-create-version-preview-files-index', async () => {
    const runId = state.data.receipt.runId; await go('/reports', { project: engineeringProject, runId });
    await label('报告标题').fill('原页面内部结果报告 ' + state.suffix); await label('报告类型').selectOption('result');
    const gate = await perform(button('检查生成条件'), 'POST', '/api/v1/report-generation-checks'); assert.equal(gate.allowed, true);
    state.data.report = await perform(button('确认生成此版本报告'), 'POST', '/api/v1/v3-reports'); await persist();
    await button('预览固定 HTML').waitFor(); await perform(button('预览固定 HTML'), 'GET', `/api/v1/v3-reports/${state.data.report.reportId}/preview`, false);
    assert((await downloadUI(button('下载 HTML'))).length > 0); const document = JSON.parse((await downloadUI(button('下载 JSON'))).toString('utf8')); assert.deepEqual(document, state.data.report.document);
    await perform(button('固定证据索引'), 'GET', `/api/v1/v3-reports/${state.data.report.reportId}/evidence-index`);
    await label('报告标题').fill('原页面内部结果报告 ' + state.suffix + ' 第二版'); await label('报告版本').selectOption(state.data.report.reportId); await perform(button('检查生成条件'), 'POST', '/api/v1/report-generation-checks');
    state.data.report2 = await perform(button('确认生成此版本报告'), 'POST', '/api/v1/v3-reports'); assert.equal(state.data.report2.version, state.data.report.version + 1); await persist();
    await page.screenshot({ path: resolve(directory, 'original-report-center.png'), fullPage: true });
  });
  await step('viewer-normal-pages-read-only-controls', async () => {
    const viewerContext = await browser.newContext({ viewport: { width: 1512, height: 1100 } }); const viewer = await viewerContext.newPage(); await login(viewer, 'viewer');
    const frame = viewer.frameLocator('iframe.prototype-document'); assert.equal(await frame.getByRole('button', { name: '＋ 新建项目', exact: true }).isDisabled(), true);
    await viewer.goto(base + `/configuration?project=${engineeringProject}&draftId=${draftId}&role=lead`); await frame.getByRole('button', { name: '保存测试配置', exact: true }).waitFor(); assert(await frame.getByRole('button', { name: '保存测试配置', exact: true }).isDisabled());
    await viewerContext.close();
  });
  await step('stale-revision-preserves-edits-and-merges-untouched-fields', async () => {
    const id = state.data.emptyDraft.draftId;
    await go('/configuration', { project, draftId: id });
    await label('配置名称').fill('冲突后保留我的输入 ' + state.suffix);
    const currentResponse = await context.request.get(base + '/api/v1/drafts/' + id); const current = await currentResponse.json();
    const concurrent = await context.request.patch(base + '/api/v1/drafts/' + id, { data: { expectedRevision: current.revision, notes: '并发编辑保留字段 ' + state.suffix } }); assert(concurrent.ok());
    const waiting = page.waitForResponse(response => response.request().method() === 'PATCH' && new URL(response.url()).pathname === '/api/v1/drafts/' + id);
    await button('保存测试配置').click(); assert.equal((await waiting).status(), 412);
    await f().getByRole('alert').filter({ hasText: '原输入已保留' }).waitFor();
    assert.equal(await label('配置名称').inputValue(), '冲突后保留我的输入 ' + state.suffix);
    await perform(button('重新读取版本（保留输入）'), 'GET', '/api/v1/drafts/' + id);
    assert.equal(await label('配置备注').inputValue(), '并发编辑保留字段 ' + state.suffix);
    const saved = await perform(button('保存测试配置'), 'PATCH', '/api/v1/drafts/' + id);
    assert.equal(saved.name, '冲突后保留我的输入 ' + state.suffix); assert.equal(saved.notes, '并发编辑保留字段 ' + state.suffix);
  });
  await step('real-pages-mobile-layout-and-download-controls', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const [path, values] of [['/workspace', {}], ['/configuration', { project: engineeringProject, draftId }], ['/execution', { project: engineeringProject, runId: state.data.receipt.runId }], ['/reports', { project: engineeringProject }]]) {
      await go(path, values); await f().getByRole('heading', { level: 1 }).waitFor();
      const overflow = await f().locator('html').evaluate(element => ({ width: element.scrollWidth, viewport: element.ownerDocument.defaultView.innerWidth }));
      assert(overflow.width <= overflow.viewport + 1, `${path} overflows: ${JSON.stringify(overflow)}`);
    }
    await page.screenshot({ path: resolve(directory, 'original-mobile-report-center.png'), fullPage: true });
    await page.setViewportSize({ width: 1512, height: 1100 });
  });
  await step('old-demo-identifiers-cannot-select-a-real-project', async () => {
    await go('/models', { project: 'PRJ-DEMO-207' });
    await f().getByRole('heading', { name: '工作台', exact: true }).waitFor();
    assert.equal(new URL(page.url()).pathname, '/workspace');
  });
  const missing = operations.filter(op => !report.operations[op.key]).map(op => op.key);
  report.counts = { declared: operations.length, observedFromOriginalPages: Object.keys(report.operations).length, missing: missing.length };
  report.missing = missing; report.finishedAt = new Date().toISOString(); await persist();
  console.log('UI_COVERAGE', JSON.stringify(report.counts)); assert.equal(missing.length, 0, missing.join('\n')); assert.equal(report.browserErrors.length, 0, JSON.stringify(report.browserErrors));
} finally { await persist(); await browser.close(); }
