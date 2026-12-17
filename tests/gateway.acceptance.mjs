// Real, resumable gateway audit. All mutations use explicitly named QA resources.
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';

const base = process.env.BASE_URL || 'http://127.0.0.1:5173';
const directory = resolve(process.env.QA_OUTPUT || '/tmp/guiheng-gateway-audit');
const schemaFile = process.env.GATEWAY_SCHEMA_FILE;
assert(schemaFile && (process.env.GUIHENG_ACCESS_KEY_FILE || process.env.GUIHENG_ACCESS_KEY_STDIN), 'Supply schema and private key file paths or stdin.');
const schema = JSON.parse(await readFile(schemaFile, 'utf8'));
const accessKey = (process.env.GUIHENG_ACCESS_KEY_STDIN ? readFileSync(0, 'utf8') : await readFile(process.env.GUIHENG_ACCESS_KEY_FILE, 'utf8')).trim();
await mkdir(directory, { recursive: true });
const load = async name => JSON.parse(await readFile(resolve(directory, name), 'utf8'));
const report = await load('report.json').catch(() => ({ mode: 'real-gateway-operation-audit', startedAt: new Date().toISOString(), operations: {}, checks: [], issues: [] }));
const state = await load('state.json').catch(() => ({ suffix: randomUUID().slice(0, 8), ids: {}, resources: {}, writeExamples: {} }));
const persist = async () => {
  await writeFile(resolve(directory, 'state.json'), JSON.stringify(state, null, 2), { mode: 0o600 });
  await writeFile(resolve(directory, 'report.json'), JSON.stringify(report, null, 2));
};
const id = async name => {
  if (!state.ids[name]) { state.ids[name] = randomUUID(); await persist(); }
  return state.ids[name];
};
const hash = value => createHash('sha256').update(value).digest('hex');
const methods = new Set(['get', 'post', 'put', 'patch', 'delete', 'head', 'options', 'trace']);
for (const [path, operations] of Object.entries(schema.paths)) for (const [method, operation] of Object.entries(operations)) {
  if (methods.has(method)) report.operations[`${method.toUpperCase()} ${path}`] ||= { method: method.toUpperCase(), path, summary: operation.summary, status: 'pending', attempts: [] };
}
function validate(value, rule, location = '$', depth = 0) {
  if (!rule || depth > 80) return [];
  if (rule.$ref) return validate(value, schema.components.schemas[rule.$ref.split('/').at(-1)], location, depth + 1);
  if (rule.anyOf) return rule.anyOf.some(candidate => validate(value, candidate, location, depth + 1).length === 0) ? [] : [`${location}: no allowed type matched`];
  if (rule.allOf) return rule.allOf.flatMap(candidate => validate(value, candidate, location, depth + 1));
  const fail = text => [`${location}: ${text}`];
  if ('const' in rule && value !== rule.const) return fail('constant mismatch');
  if (rule.enum && !rule.enum.includes(value)) return fail('enum mismatch');
  if (rule.type === 'null') return value === null ? [] : fail('expected null');
  if (rule.type === 'object') {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return fail('expected object');
    const errors = (rule.required || []).filter(key => !(key in value)).map(key => `${location}.${key}: missing`);
    for (const [key, item] of Object.entries(value)) {
      if (rule.properties?.[key]) errors.push(...validate(item, rule.properties[key], `${location}.${key}`, depth + 1));
      else if (rule.additionalProperties === false) errors.push(`${location}.${key}: unknown property`);
      else if (rule.additionalProperties && typeof rule.additionalProperties === 'object') errors.push(...validate(item, rule.additionalProperties, `${location}.${key}`, depth + 1));
    }
    return errors;
  }
  if (rule.type === 'array') {
    if (!Array.isArray(value)) return fail('expected array');
    return value.flatMap((item, index) => validate(item, rule.items, `${location}[${index}]`, depth + 1));
  }
  if (rule.type === 'integer' && !Number.isInteger(value)) return fail('expected integer');
  if (rule.type === 'number' && (typeof value !== 'number' || !Number.isFinite(value))) return fail('expected finite number');
  if (rule.type === 'string' && typeof value !== 'string') return fail('expected string');
  if (rule.type === 'boolean' && typeof value !== 'boolean') return fail('expected boolean');
  if (typeof value === 'string' && rule.pattern && !new RegExp(rule.pattern).test(value)) return fail('pattern mismatch');
  return [];
}
const check = async (name, detail = {}) => {
  report.checks.push({ name, at: new Date().toISOString(), ...detail }); await persist(); console.log('PASS', name);
};
function client(profile) {
  const jar = new Map();
  return async (method, template, options = {}) => {
    const path = template.replace(/\{([^}]+)\}/g, (_, key) => { assert(options.params?.[key], 'Missing path parameter ' + key); return encodeURIComponent(options.params[key]); });
    const query = new URLSearchParams(Object.entries(options.query || {}).filter(([, value]) => value !== undefined && value !== null).map(([key, value]) => [key, String(value)]));
    const url = new URL(path + (query.size ? '?' + query : ''), base);
    const key = `${method} ${template}`, row = report.operations[key];
    const attempt = { at: new Date().toISOString(), profile };
    // Persist generated request identifiers before any mutation leaves the process.
    if (method !== 'GET') await persist();
    const response = await fetch(url, {
      method, signal: AbortSignal.timeout(90_000), redirect: 'error',
      headers: { Origin: new URL(base).origin, ...(options.rawContent || options.rawContentTest ? { 'Content-Type': 'application/octet-stream' } : options.body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(jar.size ? { Cookie: [...jar].map(([key, value]) => `${key}=${value}`).join('; ') } : {}), ...options.headers },
      ...(options.rawContent || options.rawContentTest ? { body: options.rawContent || Buffer.from('viewer-write-must-be-rejected') } : options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    });
    for (const entry of response.headers.getSetCookie()) { const pair = entry.split(';')[0], index = pair.indexOf('='); if (index > 0) jar.set(pair.slice(0, index), pair.slice(index + 1)); }
    const bytes = Buffer.from(await response.arrayBuffer());
    const value = options.binary || !bytes.length ? undefined : JSON.parse(bytes.toString('utf8'));
    attempt.httpStatus = response.status;
    const expected = options.expected || Object.keys(schema.paths[template]?.[method.toLowerCase()]?.responses || {}).filter(code => code.startsWith('2')).map(Number);
    if (!expected.length) expected.push(200);
    if (row) { row.attempts.push(attempt); await persist(); }
    if (!expected.includes(response.status)) {
      if (row) { row.status = 'failed'; row.error = { status: response.status, code: value?.code, message: value?.message, traceId: value?.traceId, details: value?.details || value?.detail }; await persist(); }
      throw new Error(`${key}: HTTP ${response.status} ${value?.code || ''} ${value?.message || ''}`);
    }
    if (row && response.status < 300 && !options.binary) {
      const responseSchema = schema.paths[template][method.toLowerCase()].responses[String(response.status)]?.content?.['application/json']?.schema;
      const errors = validate(value, responseSchema);
      attempt.contractErrors = errors;
      if (errors.length) {
        row.status = 'contract-failed'; row.contractErrors = errors; await persist();
        // Legacy list handlers currently return a paginated envelope although the
        // published response is an array. Keep that discrepancy visible, validate
        // each actual item, and continue independent operations in this phase.
        if (!(responseSchema?.type === 'array' && Array.isArray(value?.items) && validate(value.items, responseSchema).length === 0)) throw new Error(`${key}: response contract ${errors.slice(0, 3).join('; ')}`);
        attempt.compatibility = 'validated-paginated-envelope';
      }
    }
    if (row && response.status < 300) {
      if (options.verify) options.verify(value, response.headers, bytes);
      row.status = attempt.contractErrors?.length ? 'passed-with-contract-difference' : 'passed'; delete row.error;
      if (!attempt.contractErrors?.length) delete row.contractErrors;
      row.lastSuccess = { profile, httpStatus: response.status, at: new Date().toISOString() };
      if (profile === 'owner' && method !== 'GET') state.writeExamples[key] = { method, template, options: { params: options.params, query: options.query, body: options.body, headers: options.headers, ...(options.rawContent ? { rawContentTest: true } : {}) } };
      await persist();
    }
    return { value, headers: response.headers, status: response.status, bytes };
  };
}
const owner = client('owner'), viewer = client('viewer');
const get = async (path, params, query) => (await owner('GET', path, { params, query })).value;
const post = async (path, params, body, headers) => (await owner('POST', path, { params, body, headers })).value;
const keep = async (name, create) => {
  if (!state.resources[name]) { state.resources[name] = await create(); await persist(); }
  return state.resources[name];
};
const phase = async (name, task) => {
  try { await task(); await check(name); }
  catch (error) { report.issues.push({ phase: name, message: error.message, at: new Date().toISOString() }); await persist(); console.error('FAIL', name, error.message); }
};
const rawDownload = async (template, params, expectedHash) => {
  const result = await owner('GET', template, { params, binary: true });
  const sha = hash(result.bytes), etag = result.headers.get('etag')?.replace(/^W\//, '').replaceAll('"', '');
  if (expectedHash) assert.equal(sha, expectedHash);
  if (etag && /^[0-9a-f]{64}$/.test(etag)) assert.equal(sha, etag);
  return result;
};
let boot;
try {
  await owner('POST', '/integration/session', { body: { accessKey, profile: 'owner' }, expected: [200] });
  await viewer('POST', '/integration/session', { body: { accessKey, profile: 'viewer' }, expected: [200] });
  boot = (await owner('GET', '/integration/bootstrap', { expected: [200] })).value;
  state.engineeringProject = boot.engineeringRunExample.projectId;

  await phase('project-catalog-plan-and-revision-protection', async () => {
    const project = await keep('project', async () => post('/api/v1/projects', {}, {
      ...boot.projectCreateDefaults, code: `FRONTEND-QA-${state.suffix}`, name: `前端接口验收隔离项目 ${state.suffix}`,
      classification: 'internal', network_policy: {}, retention_policy: {},
    }));
    const projects = await get('/api/v1/projects', {}, { pageSize: 200 });
    assert((projects.items || projects).some(item => item.id === project.id));
    assert.equal((await get('/api/v1/projects/{project_id}', { project_id: project.id })).name, project.name);
    const cases = await get('/api/v1/test-cases', {}, { pageSize: 200 });
    const selected = await get('/api/v1/test-cases/by-code/{case_no}', { case_no: 'TC-ACC-02' });
    assert((cases.items || cases).some(item => item.id === selected.id));
    assert(Object.keys(await get('/api/v1/test-case-catalog/summary')).length > 0);
    const versions = await get('/api/v1/test-cases/{test_case_id}/versions', { test_case_id: selected.id }, { pageSize: 200 });
    const allVersions = await get('/api/v1/test-case-versions', {}, { testCaseId: selected.id, pageSize: 200 });
    assert((versions.items || versions).length && (allVersions.items || allVersions).some(item => item.id === (versions.items || versions)[0].id));
    const example = await get('/api/v1/drafts/{draft_id}', { draft_id: boot.engineeringRunExample.draftId });
    state.caseVersion = example.selectedVersionIds['TC-ACC-02']; assert(state.caseVersion);
    const plan = await get('/api/v1/projects/{project_id}/test-cases', { project_id: project.id });
    if (!state.resources.plan) {
      const updated = (await owner('PUT', '/api/v1/projects/{project_id}/test-cases', { params: { project_id: project.id }, headers: { 'If-Match': String(plan.project_version) }, body: { test_case_version_ids: [state.caseVersion] } })).value;
      assert.equal(updated.items[0].test_case_version.id, state.caseVersion);
      state.resources.plan = updated; await persist();
      await owner('PUT', '/api/v1/projects/{project_id}/test-cases', { params: { project_id: project.id }, headers: { 'If-Match': String(plan.project_version) }, body: { test_case_version_ids: [] }, expected: [412] });
    }
  });

  await phase('model-registration-contract-save-import-freeze-export-compare', async () => {
    const project_id = state.resources.project.id;
    const identity = 'sha256:' + hash('frontend isolated metadata-only model ' + state.suffix);
    const model = await keep('model', () => post('/api/v1/projects/{project_id}/models', { project_id }, { requestId: state.ids.modelCreate ||= randomUUID(), name: `接口验收模型 ${state.suffix}`, description: '仅登记元数据，不含模型文件，不授予执行就绪状态。', firstVersion: { label: 'qa-v1', framework: 'ONNX', format: 'ONNX', taskType: 'detection2d', identity } }));
    assert.equal((await get('/api/v1/models/{model_id}', { model_id: model.id })).id, model.id);
    const listed = await get('/api/v1/projects/{project_id}/models', { project_id }, { q: state.suffix, pageSize: 100 });
    assert(listed.items.some(item => item.id === model.id));
    await keep('modelSecondVersion', async () => post('/api/v1/models/{model_id}/versions', { model_id: model.id }, { requestId: await id('modelVersion'), label: 'qa-v2', framework: 'ONNX', format: 'ONNX', taskType: 'detection2d', identity }));
    const versions = await get('/api/v1/models/{model_id}/versions', { model_id: model.id }, { pageSize: 100 }); assert(versions.items.length >= 2);
    const version_id = model.latestVersion.id;
    let detail = await get('/api/v1/v3-model-versions/{version_id}', { version_id });
    assert.equal(detail.executionSupported, false); assert.equal(detail.artifactVerified, false);
    const config = { image: 'frontend-qa/metadata-only:1', imageDigest: 'sha256:' + hash('metadata-only declaration'), args: ['/metadata-only'], environment: 'integration-validation', cpu: 1, memory: 1, gpu: 0, timeout: 30, inputName: 'images', shape: '1,3,300,300', layout: 'NCHW', color: 'RGB', preprocess: 'adapter', resize: 'stretch', normalization: '0..1', outputParser: 'detections-v1', boxes: 'detections.boxes', scores: 'detections.scores', labels: 'detections.labels', coordinates: 'xyxy', mapping: { '0': 'car' }, oodOutput: 'none', fallbackInterface: 'none', annotation: 'complete' };
    for (const number of [1, 2]) {
      const frozen = await keep('contractFrozen' + number, async () => {
        detail = await get('/api/v1/v3-model-versions/{version_id}', { version_id });
        const oldRevision = detail.draft.revision;
        detail = (await owner('PUT', '/api/v1/model-versions/{version_id}/contract-draft', { params: { version_id }, body: { requestId: await id('contractSave' + number), expectedRevision: oldRevision, identity, config: { ...config, timeout: 29 + number } } })).value;
        assert.equal(detail.draft.revision, oldRevision + 1);
        await owner('PUT', '/api/v1/model-versions/{version_id}/contract-draft', { params: { version_id }, body: { requestId: await id('contractStale' + number), expectedRevision: oldRevision, identity, config }, expected: [412] });
        return post('/api/v1/model-versions/{version_id}/revisions', { version_id }, { requestId: await id('contractFreeze' + number), expectedRevision: detail.draft.revision, expectedHash: detail.draft.hash });
      });
      assert.equal(frozen.runtimeValidated, false); assert.equal(frozen.formalReady, false);
      const read = await get('/api/v1/model-versions/{version_id}/revisions/{revision_id}', { version_id, revision_id: frozen.id }); assert.equal(read.hash, frozen.hash);
      const exported = await rawDownload('/api/v1/model-versions/{version_id}/revisions/{revision_id}/export', { version_id, revision_id: frozen.id });
      const document = JSON.parse(exported.bytes.toString('utf8')); assert.equal(document.modelVersion, version_id); assert.deepEqual(document.config, read.config);
      state.resources.exportedContract = document; await persist();
    }
    const comparison = await get('/api/v1/model-versions/{version_id}/revision-comparison', { version_id }, { revisionA: state.resources.contractFrozen1.id, revisionB: state.resources.contractFrozen2.id });
    assert.equal(comparison.identical, false); assert(comparison.changes.length);
    await keep('contractImported', async () => {
      detail = await get('/api/v1/v3-model-versions/{version_id}', { version_id });
      return post('/api/v1/model-versions/{version_id}/contract-imports', { version_id }, { requestId: await id('contractImport'), expectedRevision: detail.draft.revision, manifest: state.resources.exportedContract });
    });
  });

  await phase('dataset-manifest-registration-detail-pagination-and-export', async () => {
    const project_id = state.resources.project.id;
    const template = await get('/api/v1/dataset-manifest-template');
    const manifest = await keep('manifest', async () => post('/api/v1/projects/{project_id}/dataset-manifests', { project_id }, { ...template, requestId: await id('manifestCreate'), datasetKey: `frontend-qa-${state.suffix}`, name: `接口验收清单 ${state.suffix}`, version: 'qa-v1', origin: 'frontend-interface-acceptance' }));
    assert.equal(manifest.executionSupported, false);
    assert((await get('/api/v1/projects/{project_id}/dataset-manifests', { project_id }, { q: state.suffix, pageSize: 100 })).items.some(item => item.manifestId === manifest.manifestId));
    const detail = await get('/api/v1/dataset-manifests/{manifest_id}', { manifest_id: manifest.manifestId });
    assert.equal(detail.sampleCount, template.samples.length);
    const samples = await get('/api/v1/dataset-manifests/{manifest_id}/samples', { manifest_id: manifest.manifestId }, { pageSize: 1 });
    assert.equal(samples.items.length, 1); assert.equal(samples.total, detail.sampleCount);
    const exported = await rawDownload('/api/v1/dataset-manifests/{manifest_id}/export', { manifest_id: manifest.manifestId });
    const portable = JSON.parse(exported.bytes.toString('utf8')); assert.deepEqual(portable.samples, detail.samples); assert.equal(portable.datasetKey, manifest.datasetKey);
  });

  await phase('real-draft-input-preflight-idempotent-runs-artifacts-and-history', async () => {
    const project_id = state.engineeringProject;
    const original = await get('/api/v1/drafts/{draft_id}', { draft_id: boot.engineeringRunExample.draftId });
    const modelOptions = await get('/api/v1/projects/{project_id}/model-options', { project_id }, { taskType: 'detection2d', caseIds: 'TC-ACC-02', pageSize: 100 });
    assert(modelOptions.items.some(item => item.modelVersionId === original.model));
    const datasets = await get('/api/v1/projects/{project_id}/dataset-options', { project_id }, { modelVersionId: original.model, adapterVersionId: original.adapter, taskType: 'detection2d', pageSize: 100 });
    assert(datasets.items.some(item => item.datasetVersionId === original.dataset.id));
    const cases = await get('/api/v1/projects/{project_id}/case-options', { project_id }, { modelVersionId: original.model, pageSize: 100 }); assert(cases.items.some(item => item.caseId === 'TC-ACC-02'));
    const ready = await get('/api/v1/model-versions/{model_id}/readiness', { model_id: original.model }); assert(ready && typeof ready === 'object');
    const writable = ['name','notes','workflow','executionMode','executionPurpose','model','adapter','selected','caseConfigs','dataset','simulation','ood','repeat','seed','step'];
    const draft = await keep('draft', async () => post('/api/v1/projects/{project_id}/drafts', { project_id }, { ...Object.fromEntries(writable.filter(key => key in original).map(key => [key, original[key]])), name: `原页面接口验收 ${state.suffix}` }, { 'Idempotency-Key': await id('draftCreate') }));
    state.draftId = draft.draftId; await persist();
    const params = { draft_id: draft.draftId };
    const parameters = await get('/api/v1/case-catalog/{case_id}/parameter-schema', { case_id: 'TC-ACC-02' }, { taskType: 'detection2d', executionMode: 'dataset' });
    const definitions = await get('/api/v1/metric-definitions', {}, { taskType: 'detection2d', caseId: 'TC-ACC-02' });
    state.parameters = parameters; state.definitions = definitions; state.resources.runs ||= [];
    for (const number of [1, 2]) {
      if (state.resources.runs[number - 1]) continue;
      let current = await get('/api/v1/drafts/{draft_id}', params);
      current = (await owner('PATCH', '/api/v1/drafts/{draft_id}', { params, body: { expectedRevision: current.revision, notes: `隔离接口验收第${number}次；不修改原样例。` } })).value;
      current = (await owner('PUT', '/api/v1/drafts/{draft_id}/cases/{case_id}', { params: { ...params, case_id: 'TC-ACC-02' }, body: { expectedRevision: current.revision, fields: { iou_threshold: 0.5 }, selectedMetrics: ['precision','recall','ap50'], thresholds: {}, decisionMode: 'result-only', metricVersion: definitions.version, templateVersion: parameters.version } })).value;
      const input = await post('/api/v1/drafts/{draft_id}/input-checks', params, { expectedRevision: current.revision });
      assert(input.valid); assert.equal(input.facts.sampleCount, 12); assert.equal(input.facts.groundTruthCount, 55);
      assert.equal((await get('/api/v1/drafts/{draft_id}/input-checks/latest', params)).inputCheckId, input.inputCheckId);
      const preflight = await post('/api/v1/drafts/{draft_id}/preflight', params, { expectedRevision: current.revision }); assert(preflight.valid);
      const body = state.resources['launch' + number] ||= { requestId: await id('launch' + number), expectedRevision: current.revision, preflightFingerprint: preflight.fingerprint }; await persist();
      const first = await post('/api/v1/drafts/{draft_id}/runs', params, body);
      const retry = await post('/api/v1/drafts/{draft_id}/runs', params, body); assert.equal(first.runId, retry.runId);
      const receipt = await get('/api/v1/commands/{request_id}', { request_id: body.requestId }); assert.equal(receipt.runId, first.runId);
      await owner('PATCH', '/api/v1/drafts/{draft_id}', { params, body: { expectedRevision: body.expectedRevision, name: 'stale write must not occur' }, expected: [412] });
      let run; const deadline = Date.now() + 180_000;
      do {
        run = await get('/api/v1/runs/{run_id}', { run_id: first.runId });
        if (['succeeded','failed'].includes(run.status)) break;
        assert(Date.now() < deadline, 'Real run timed out; request identity retained.');
        await new Promise(resolve => setTimeout(resolve, 2000));
      } while (true);
      assert.equal(run.status, 'succeeded'); assert.equal(run.resultSummary.realModelInference, true); assert.equal(run.formalAcceptance, false); assert.equal(run.sampleCount, 12);
      for (const artifact of run.artifacts) {
        const result = await rawDownload('/api/v1/runs/{run_id}/artifacts/{role}', { run_id: run.runId, role: artifact.role }, artifact.sha256); assert.equal(result.bytes.length, artifact.sizeBytes);
      }
      state.resources.runs.push(run); await persist(); await check('real-inference-' + number, { runId: run.runId });
    }
    const history = await get('/api/v1/drafts/{draft_id}/runs', params); assert.equal(history.items.length, 2);
    const projectRuns = await get('/api/v1/projects/{project_id}/runs', { project_id }, { draftId: draft.draftId, pageSize: 100 }); assert.equal(projectRuns.total, 2);
    const comparison = await post('/api/v1/run-comparisons', {}, { runA: history.items[0].runId, runB: history.items[1].runId, caseId: 'TC-ACC-02' });
    assert(comparison.rows.length); assert(comparison.rows.some(item => item.comparable && item.delta === 0));
    const configurations = await get('/api/v1/projects/{project_id}/configurations', { project_id }, { q: state.suffix, pageSize: 100 }); assert(configurations.items.some(item => item.draft.draftId === draft.draftId));
    let copy = await keep('copiedDraft', async () => {
      const current = await get('/api/v1/drafts/{draft_id}', params);
      return post('/api/v1/configurations/{configuration_id}/copies', { configuration_id: draft.draftId }, { name: `待归档验收副本 ${state.suffix}`, expectedRevision: current.revision }, { 'Idempotency-Key': await id('draftCopy') });
    });
    if (copy.status !== 'archived') {
      copy = (await owner('DELETE', '/api/v1/drafts/{draft_id}', { params: { draft_id: copy.draftId }, query: { expectedRevision: copy.revision } })).value;
      assert.equal(copy.status, 'archived'); state.resources.copiedDraft = copy; await persist();
    }
    assert.equal((await get('/api/v1/runs/{run_id}', { run_id: state.resources.runs[0].runId })).snapshotSha256, state.resources.runs[0].snapshotSha256);
  });

  await phase('rule-version-transitions-trials-and-immutable-evidence', async () => {
    const project_id = state.engineeringProject, run = state.resources.runs[0];
    const definition = { caseId: 'TC-ACC-02', caseVersionId: state.caseVersion, taskType: 'detection2d', executionMode: 'dataset', assessment: 'accuracy', metricVersion: state.definitions.version, parameterVersion: state.parameters.version, parameterValues: { iou_threshold: 0.5 }, combination: 'all', metrics: [{ id: 'precision', unit: 'ratio', comparison: 'gte', threshold: 0.2 }] };
    let rule = await keep('rule', async () => post('/api/v1/projects/{project_id}/decision-rules', { project_id }, { name: `仅供接口验收的内部试算规则 ${state.suffix}`, description: '0.2仅为隔离测试输入，不是项目批准门槛，不用于正式判定。', definition }, { 'Idempotency-Key': await id('ruleCreate') }));
    assert((await get('/api/v1/projects/{project_id}/decision-rules', { project_id }, { caseId: 'TC-ACC-02' })).items.some(item => item.ruleVersionId === rule.ruleVersionId));
    const params = { rule_id: rule.ruleVersionId };
    rule = await get('/api/v1/decision-rule-versions/{rule_id}', params);
    if (rule.state === 'DRAFT') {
      rule = (await owner('PUT', '/api/v1/decision-rule-versions/{rule_id}', { params, body: { name: rule.name, description: rule.description + ' 已核对保存与恢复。', definition: rule.definition, expectedRevision: rule.revision } })).value;
      rule = await post('/api/v1/decision-rule-versions/{rule_id}/submit', params, { expectedRevision: rule.revision, expectedHash: rule.hash }); assert.equal(rule.state, 'PENDING');
    }
    if (rule.state === 'PENDING') {
      rule = await post('/api/v1/decision-rule-versions/{rule_id}/confirm', params, { expectedRevision: rule.revision, expectedHash: rule.hash, evidence: `隔离联调验收；对应真实Run ${run.runId}、快照 ${run.snapshotSha256}；不作为正式验收依据。` }); assert.equal(rule.state, 'CONFIRMED');
    }
    const trial = await keep('trial', async () => post('/api/v1/runs/{run_id}/rule-trials', { run_id: run.runId }, { requestId: await id('ruleTrial'), ruleVersionId: rule.ruleVersionId, expectedRuleHash: rule.hash, expectedSnapshotSha256: run.snapshotSha256 }));
    assert.equal(trial.formalAcceptance, false); assert.equal(trial.snapshotSha256, run.snapshotSha256);
    assert((await get('/api/v1/runs/{run_id}/rule-trials', { run_id: run.runId })).items.some(item => item.trialId === trial.trialId));
    assert.equal((await get('/api/v1/rule-trials/{trial_id}', { trial_id: trial.trialId })).recordSha256, trial.recordSha256);
    for (const artifact of trial.artifacts) await rawDownload('/api/v1/rule-trials/{trial_id}/artifacts/{role}', { trial_id: trial.trialId, role: artifact.role }, artifact.sha256);
    if (rule.state === 'CONFIRMED') {
      rule = await post('/api/v1/decision-rule-versions/{rule_id}/withdraw', params, { expectedRevision: rule.revision, expectedHash: rule.hash, reason: '接口验收完成，仅撤回本轮隔离测试规则，保留固定试算。' }); assert.equal(rule.state, 'WITHDRAWN');
    }
    state.resources.rule = rule; await persist();
    assert.equal((await get('/api/v1/rule-trials/{trial_id}', { trial_id: trial.trialId })).recordSha256, trial.recordSha256);
  });

  await phase('case-review-comments-report-gates-versions-preview-downloads', async () => {
    const project = state.engineeringProject, runId = state.resources.runs[0].runId;
    const source = await get('/api/v1/report-sources', {}, { project, runId });
    let input = { project, runId, title: `隔离诊断报告 ${state.suffix}`, kind: 'diagnostic', template: 'internal', formats: ['html','json'], range: [], expectedSourceSignature: source.sourceSignature };
    const gate = await post('/api/v1/report-generation-checks', {}, input); assert(gate.allowed);
    const diagnostic = await keep('diagnosticReport', async () => post('/api/v1/v3-reports', {}, { ...input, requestId: await id('diagnosticReport') }));
    const params = { run_id: runId, case_id: 'TC-ACC-02' };
    const history = await get('/api/v1/runs/{run_id}/cases/{case_id}/reviews', params);
    await keep('review', async () => post('/api/v1/runs/{run_id}/cases/{case_id}/reviews', params, { requestId: await id('review'), expectedRevision: Math.max(0, ...history.reviews.map(item => item.revision)), expectedResultSignature: source.resultSignature, verdict: 'confirmed', note: '隔离接口验收：已核对12张输入、55个真值框、真实推理标记、冻结快照及3份诊断文件SHA。仅确认内部结果来源，不作正式合格结论。' }));
    const reviewedSource = await get('/api/v1/report-sources', {}, { project, runId });
    await keep('comment', async () => post('/api/v1/runs/{run_id}/cases/{case_id}/comments', params, { requestId: await id('comment'), note: '独立工程说明：本条用于接口验收，不修改指标，不替代负责人复核。' }));
    const afterComment = await get('/api/v1/report-sources', {}, { project, runId }); assert.equal(afterComment.sourceSignature, reviewedSource.sourceSignature);
    input = { ...input, title: `隔离内部结果报告 ${state.suffix}`, kind: 'result', expectedSourceSignature: afterComment.sourceSignature };
    assert((await post('/api/v1/report-generation-checks', {}, input)).allowed);
    const first = await keep('resultReport', async () => post('/api/v1/v3-reports', {}, { ...input, requestId: await id('resultReport') }));
    const second = await keep('resultReportV2', async () => post('/api/v1/v3-reports', {}, { ...input, title: input.title + ' · 第二版', previousId: first.reportId, requestId: await id('resultReportV2') }));
    assert.equal(second.familyId, first.familyId); assert.equal(second.version, first.version + 1);
    const list = await get('/api/v1/v3-reports', {}, { project, runId, pageSize: 100 }); assert(list.items.some(item => item.reportId === second.reportId));
    for (const record of [diagnostic, first, second]) {
      const params = { report_id: record.reportId };
      const detail = await get('/api/v1/v3-reports/{report_id}', params); assert.equal(detail.documentSha256, record.documentSha256); assert.equal(detail.formalAcceptance, false);
      const preview = await rawDownload('/api/v1/v3-reports/{report_id}/preview', params, detail.htmlSha256);
      const html = await rawDownload('/api/v1/v3-reports/{report_id}/downloads/{format_name}', { ...params, format_name: 'html' }, detail.htmlSha256); assert.equal(preview.bytes.toString('utf8'), html.bytes.toString('utf8'));
      const document = await rawDownload('/api/v1/v3-reports/{report_id}/downloads/{format_name}', { ...params, format_name: 'json' }); assert.deepEqual(JSON.parse(document.bytes.toString('utf8')), detail.document);
      const index = await get('/api/v1/v3-reports/{report_id}/evidence-index', params); assert.equal(index.sourceSignature, detail.sourceSignature);
    }
  });

  if (schema.paths['/api/v1/projects/{project_id}/file-assets']) await phase('uploaded-real-files-runtime-reuse-bind-and-real-pre-run', async () => {
    const project_id = state.engineeringProject;
    const sources = await get('/api/v1/projects/{project_id}/runtime-bindings', { project_id }, { pageSize: 100 });
    const source = sources.items.find(item => item.reuseAllowed && !item.disabled && item.modelVersionId === state.resources.draft.model);
    assert(source, 'No reusable reference runtime was published.');
    const sourceDetail = await get('/api/v1/runtime-bindings/{binding_id}', { binding_id: source.bindingId }); assert.equal(sourceDetail.bindingSha256, source.bindingSha256);
    const model = await keep('fileModel', async () => post('/api/v1/projects/{project_id}/models', { project_id }, { requestId: await id('fileModel'), name: `真实文件接入隔离模型 ${state.suffix}`, description: '复用已发布真实参考模型文件，仅供隔离接口验收。', firstVersion: { label: 'file-qa-v1', framework: 'ONNX', format: 'ONNX', taskType: 'detection2d', identity: source.modelIdentity } }));
    const reuseVersion = model.latestVersion.id;
    await keep('runtimeReuse', async () => post('/api/v1/model-versions/{version_id}/runtime-reuses', { version_id: reuseVersion }, { requestId: await id('runtimeReuse'), sourceBindingId: source.bindingId, expectedSourceSha256: source.bindingSha256, expectedModelIdentity: source.modelIdentity, confirmProtocol: true }));
    const uploadVersion = await keep('fileUploadVersion', async () => post('/api/v1/models/{model_id}/versions', { model_id: model.id }, { requestId: await id('fileUploadVersion'), label: 'file-upload-v2', framework: 'ONNX', format: 'ONNX', taskType: 'detection2d', identity: source.modelIdentity }));
    const version_id = uploadVersion.id;
    const files = await get('/api/v1/projects/{project_id}/file-assets', { project_id }, { pageSize: 100 });
    const referenceModel = files.items.find(item => item.kind === 'model' && item.status === 'stored' && 'sha256:' + item.sha256 === source.modelIdentity);
    const annotation = files.items.find(item => item.kind === 'annotation' && item.status === 'stored' && item.fileName === 'twelve-real-images.json' && item.validation?.annotations?.sampleCount === 12);
    assert(referenceModel && annotation, 'Reference model and 12-image annotations must be available through file APIs.');
    const annotationContent = await rawDownload('/api/v1/file-assets/{asset_id}/download', { asset_id: annotation.assetId }, annotation.sha256);
    const annotationDocument = JSON.parse(annotationContent.bytes.toString('utf8'));
    const normalized = await get('/api/v1/file-assets/{asset_id}/annotations', { asset_id: annotation.assetId }); assert(normalized && typeof normalized === 'object');
    const image = files.items.find(item => item.kind === 'image' && item.status === 'stored' && annotationContent.bytes.includes(Buffer.from(item.assetId)));
    assert(image, 'Referenced real image asset must be exposed.');
    const upload = async (name, kind, original, bytes) => {
      let asset = await keep(name, async () => post('/api/v1/projects/{project_id}/file-assets', { project_id }, { requestId: await id(name), kind, fileName: `qa-${state.suffix}-${original.fileName}`, sizeBytes: bytes.length, sha256: hash(bytes), ...(kind === 'model' ? { modelVersionId: version_id } : {}) }));
      if (asset.status !== 'stored') { asset = (await owner('PUT', '/api/v1/file-assets/{asset_id}/content', { params: { asset_id: asset.assetId }, rawContent: bytes })).value; assert.equal(asset.status, 'stored'); state.resources[name] = asset; await persist(); }
      const detail = await get('/api/v1/file-assets/{asset_id}', { asset_id: asset.assetId }); assert.equal(detail.sha256, hash(bytes));
      const downloaded = await rawDownload('/api/v1/file-assets/{asset_id}/download', { asset_id: asset.assetId }, asset.sha256); assert.equal(downloaded.bytes.length, bytes.length);
      return asset;
    };
    const modelBytes = (await rawDownload('/api/v1/file-assets/{asset_id}/download', { asset_id: referenceModel.assetId }, referenceModel.sha256)).bytes;
    const modelAsset = await upload('uploadedModelV2', 'model', referenceModel, modelBytes);
    const imageBytes = (await rawDownload('/api/v1/file-assets/{asset_id}/download', { asset_id: image.assetId }, image.sha256)).bytes;
    const imageAsset = await upload('uploadedImage', 'image', image, imageBytes);
    const preview = await rawDownload('/api/v1/file-assets/{asset_id}/preview', { asset_id: imageAsset.assetId }); assert(preview.headers.get('content-type')?.startsWith('image/'));
    const changedAnnotation = Buffer.from(JSON.stringify(annotationDocument).replaceAll(image.assetId, imageAsset.assetId));
    const annotationAsset = await upload('uploadedAnnotation', 'annotation', annotation, changedAnnotation);
    const annotations = await get('/api/v1/file-assets/{asset_id}/annotations', { asset_id: annotationAsset.assetId }); assert(annotations && typeof annotations === 'object');
    const binding = await keep('fileRuntime', async () => post('/api/v1/model-versions/{version_id}/file-runtime-bindings', { version_id }, { requestId: await id('fileRuntime'), sourceBindingId: source.bindingId, expectedSourceSha256: source.bindingSha256, modelAssetId: modelAsset.assetId, annotationAssetId: annotationAsset.assetId, expectedAnnotationSha256: annotationAsset.sha256, datasetName: `真实文件输入隔离验收 ${state.suffix}`, versionLabel: 'file-qa-v1', confirmProtocol: true }));
    assert.equal(binding.sampleCount, 12); assert.equal(binding.formalAcceptance, false);
    const probe = await keep('filePreRun', async () => post('/api/v1/runtime-bindings/{binding_id}/pre-runs', { binding_id: binding.bindingId }, { requestId: await id('filePreRun'), expectedBindingSha256: binding.bindingSha256 }));
    assert.equal(probe.valid, true, JSON.stringify(probe.facts)); await check('actual-uploaded-model-and-12-real-images-pre-run', { bindingId: binding.bindingId, evidenceId: probe.evidenceId, facts: probe.facts });
  });

  await phase('viewer-read-access-and-write-rejection', async () => {
    for (const example of Object.values(state.writeExamples)) {
      if (example.template === '/api/v1/run-comparisons' || example.template === '/api/v1/report-generation-checks') continue;
      await viewer(example.method, example.template, { ...example.options, expected: [403] });
    }
    const run = state.resources.runs[0];
    await viewer('GET', '/api/v1/runs/{run_id}', { params: { run_id: run.runId } });
    await viewer('POST', '/api/v1/run-comparisons', { body: { runA: state.resources.runs[0].runId, runB: state.resources.runs[1].runId } });
    await viewer('GET', '/api/v1/v3-reports/{report_id}', { params: { report_id: state.resources.resultReport.reportId } });
  });
} finally {
  await Promise.allSettled([owner('DELETE', '/integration/session', { expected: [204] }), viewer('DELETE', '/integration/session', { expected: [204] })]);
  report.finishedAt = new Date().toISOString();
  report.counts = Object.values(report.operations).reduce((totals, row) => { totals[row.status] = (totals[row.status] || 0) + 1; return totals; }, {});
  await persist();
  console.log('AUDIT', JSON.stringify(report.counts));
  if (Object.values(report.operations).some(row => !['passed', 'passed-with-contract-difference'].includes(row.status))) process.exitCode = 1;
}
