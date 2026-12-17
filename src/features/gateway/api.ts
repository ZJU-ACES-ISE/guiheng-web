import { GatewayError, request } from '../integration/api';
import type { components } from '../integration/gateway-schema';
export type S<K extends keyof components['schemas']> = components['schemas'][K];
export type Page<T> = { items: T[]; total: number; page: number; pageSize: number };
export interface Bootstrap {
  profile: string;
  environment: string;
  project: { id: string; name: string; organization_id: string };
  engineeringRunExample: { projectId: string; draftId: string };
  projectCreateDefaults: Pick<S<'ProjectCreateRequest'>, 'organization_code' | 'organization_name' | 'owner_external_subject' | 'owner_username' | 'owner_display_name'>;
  executionEnabled: boolean;
  formalExecutionEnabled: boolean;
}
const e = encodeURIComponent;
const q = (values: Record<string, string | number | undefined>) => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) if (value !== undefined && value !== '') params.set(key, String(value));
  return params.size ? '?' + params : '';
};
export const projectPath = (id: string) => `/api/v1/projects/${e(id)}`;
export const draftPath = (id: string) => `/api/v1/drafts/${e(id)}`;
export const modelPath = (id: string) => `/api/v1/model-versions/${e(id)}`;
const revisionPath = (version: string, revision: string) => modelPath(version) + '/revisions/' + e(revision);
const revisionPreRunIntent = (account: string, project: string, version: string, revision: string) =>
  `revision-pre-run-${account}-${project}-${version}-${revision}`;
export const rulePath = (id: string) => `/api/v1/decision-rule-versions/${e(id)}`;
export const runPath = (id: string) => `/api/v1/runs/${e(id)}`;
const carlaJobPath = (id: string) => `/api/v1/carla-jobs/${e(id)}`;
const intentKey = (tag: string) => `guiheng.gateway.intent.${tag}`;
const carlaIntent = (id: string, userId: string) => `carla-${userId}-${id}`;

type CarlaMode = 'baseline' | 'perturb' | 'compare';

function pendingCarlaStart(project: string, account: string): CarlaMode | null {
  const saved = sessionStorage.getItem(intentKey(carlaIntent(project, account)));
  if (!saved) return null;
  try {
    const intent = JSON.parse(saved) as { signature: string };
    const input = (JSON.parse(intent.signature) as { values?: { mode?: string } }).values?.mode;
    if (input === 'baseline' || input === 'perturb' || input === 'compare') return input;
  } catch {
    // Keep the pending submission key for the existing idempotency conflict guard.
  }
  return null;
}

type CarlaCapabilities = {
  cases: { caseId: string; name: string; supportedModes: string[] }[];
};
type CarlaJob = {
  jobId: string;
  projectId: string;
  caseId: string;
  mode: string;
  status: string;
  terminal: boolean;
  cancelRequested: boolean;
  collectionStatus: string;
  pollAfterSeconds: number | null;
  errorCode: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  result: { metrics: Record<string, unknown> | null } | null;
  videoUrl: string | null;
  videos?: Partial<Record<'baseline' | 'perturb', string>>;
};

type ImageRobustness = {
  kind: 'image-robustness' | 'sensor-blackout-dataset';
  name: string;
  bindingId: string;
  expectedBindingSha256: string;
  caseIds: string[];
  severity: number;
  seed: number;
  iouThreshold: number;
  confirmScope: boolean;
};
type RobustnessCondition = {
  condition_id: string;
  case_id: string;
  branch: string;
  severity: number;
  parameters: Record<string, unknown>;
};
type CaseEvaluationCapabilities = {
  robustness: {
    cases: { caseId: string; name: string }[];
    severityRange: [number, number];
    maxImages: number;
    extensions?: { levels: RobustnessCondition[] };
  };
  sensorDataset?: {
    caseId: string;
    kind: 'sensor-blackout-dataset';
    executionSupported: boolean;
    maxImages: number;
    levels: RobustnessCondition[];
    defaults: { severity?: number; seed?: number; iouThreshold?: number };
    coverage?: { notice?: string };
  };
  generalization?: { caseId: string; kind: 'ood-generalization'; taskType: string; maxImagesPerGroup: number; metadataFields: string[] };
};
type CaseEvaluationCheck = {
  valid: boolean;
  checkSha256: string;
  caseIds: string[];
  sampleCount: number;
  conditionCount: number;
  conditions: RobustnessCondition[];
  errors?: { message: string; code?: string }[];
};
type CheckedRobustness = ImageRobustness & { expectedCheckSha256: string };
const robustnessIntent = (project: string, account: string, caseId: string) =>
  `image-robustness-${account}-${project}-${caseId}`;
const suiteRunPath = (project: string) => projectPath(project) + '/case-evaluation-runs';
const oodPlanPath = (id: string) => '/api/v1/ood-plans/' + e(id);
const oodIntentTag = (project: string, account: string, plan: string) => `ood-run-${account}-${project}-${plan}`;
type OodScope = {
  basisType: 'manufacturer-declaration' | 'project-reference' | 'output-contract';
  name: string; version: string; normalRange: string; outsideRange: string; evidence: string;
  trainingDistribution: 'unknown'; metadataField: string; normalValues: string[]; outsideValues: string[];
};
type OodLabel = {
  bindingId: string; sampleId: string; value?: string; excluded: boolean;
  evidence: string; labelledBy: string; labelledAt: string;
};
type OodScopeRecord = { scopeRevisionId: string; projectId: string; recordSha256: string; revision: number; scope: OodScope };
type OodPreviewInput = { scopeRevisionId: string; expectedScopeSha256: string; sources: { bindingId: string; bindingSha256: string }[];
  labels: OodLabel[]; evaluationClasses: string[]; iouThreshold: number };
type OodProblem = { code: string; message: string };
type OodPreview = { valid: boolean; previewSha256: string; counts: Record<string, number>; blockers: OodProblem[] };
type OodPlan = OodPreviewInput & { planId: string; projectId: string; recordSha256: string; scopeReference: OodScopeRecord; name: string;
  groups: Record<'normal'|'outside', { bindingId: string; bindingSha256: string; sampleCount: number; modelVersionId: string;
    datasetVersionId: string; adapterVersionId: string }> };
type OodCheck = { valid: boolean; checkSha256: string; errors?: OodProblem[]; blockers?: OodProblem[] };
type OodCommand = { expectedPlanSha256: string; confirmScope: boolean; expectedCheckSha256?: string };
type ProjectAccess = { activeProjectId?: string | null; items: { projectId: string; role: string }[] };

function pendingOodRun(project: string, account: string, plan: string) {
  const saved = sessionStorage.getItem(intentKey(oodIntentTag(project, account, plan)));
  if (!saved) return null;
  const intent = JSON.parse(saved) as { id: string; signature: string };
  const action = JSON.parse(intent.signature) as { url: string; placement: string; values: OodCommand };
  if (!intent.id || action.url !== oodPlanPath(plan)+'/runs' || action.placement!=='body' ||
      !/^[a-f0-9]{64}$/.test(action.values?.expectedCheckSha256 || '')) {
    throw Error('无法恢复这次 OOD 提交，请先核对服务器运行记录。');
  }
  return { requestId: intent.id, values: action.values };
}

function pendingRobustness(project: string, account: string, caseId: string) {
  const saved = sessionStorage.getItem(intentKey(robustnessIntent(project, account, caseId)));
  if (!saved) return null;
  const intent = JSON.parse(saved) as { id: string; signature: string };
  const command = JSON.parse(intent.signature) as { url: string; placement: string; values: CheckedRobustness };
  const values = command.values;
  if (!intent.id || command.url !== suiteRunPath(project) || command.placement !== 'body' ||
      (values?.kind !== 'image-robustness' && values?.kind !== 'sensor-blackout-dataset') || values.caseIds?.length !== 1 || values.caseIds[0] !== caseId ||
      !/^[a-f0-9]{64}$/.test(values.expectedCheckSha256)) {
    throw new Error('暂无法读取上一次测试提交，请保留当前页面并核对运行记录。');
  }
  return { requestId: intent.id, values };
}

type CocoImport = {
  sourceAssetId: string;
  expectedSourceSha256: string;
  images: { imageId: number; assetId: string; expectedSha256: string }[];
  categories: { categoryId: number; id: string; name: string }[];
};
type ProjectFileInput = Omit<S<'FileAssetCreate'>, 'requestId' | 'kind'> & {
  kind: 'model' | 'image' | 'annotation' | 'coco' | 'voc' | 'yolo';
};
type NativeRuntimeInput = Pick<S<'FileRuntimeCreate'>,
  'modelAssetId' | 'annotationAssetId' | 'expectedAnnotationSha256' | 'datasetName' | 'versionLabel' | 'confirmProtocol'
> & {
  protocol: {
    input_size: [number, number];
    input_layout: 'nchw' | 'nhwc';
    output_format: 'ssd' | 'xyxy' | 'yolo';
    box_coordinates: 'normalized' | 'pixels';
    resize_mode: 'stretch' | 'letterbox';
    scale: number;
    mean?: [number, number, number] | null;
    std?: [number, number, number] | null;
    score_threshold: number;
    nms_iou_threshold: number;
    class_mapping: Record<string, string>;
    ignored_class_ids: string[];
    ignore_reason: string;
  };
};

type RevisionPreRunContext = {
  modelVersionId: string;
  revisionId: string;
  revisionHash: string;
  sampleVersion: { id: string; name: string; version: string; sha256: string } | null;
  sampleCount: number;
  groundTruthPairCount: number;
  groundTruthBoxCount: number;
  measuredSampleCount?: number;
  environment: { declaredEnvironment?: string; provider?: string };
  checks: { batchId: string | null; status: 'passed' | 'failed'; fingerprint: string; checkedAt?: string };
  missingItems: { code: string; field: string; message: string; action?: string; mismatchedFields?: string[] }[];
  canStart: boolean;
};
type RevisionPreRun = {
  preRunId: string;
  modelVersionId: string;
  revisionId: string;
  revisionHash: string;
  requestId: string;
  checkBatchId: string;
  bindingId: string;
  status: 'queued' | 'running' | 'succeeded' | 'failed';
  terminal: boolean;
  createdAt: string;
  finishedAt: string | null;
  context: RevisionPreRunContext;
  result: { valid: boolean; errorCode?: string; evidenceId?: string; at?: string; facts?: Record<string, unknown> } | null;
  pollAfterMs: number | null;
};

/** Four legacy list endpoints publish arrays but serve paginated envelopes.
 * Preserve totals and reject malformed envelopes instead of substituting demo data. */
export function listEnvelope<T>(value: T[] | Page<T>): Page<T> {
  if (Array.isArray(value)) return { items: value, total: value.length, page: 1, pageSize: Math.max(1, value.length) };
  if (!value || !Array.isArray(value.items) || !Number.isInteger(value.total) || value.total < value.items.length || !Number.isInteger(value.page) || value.page < 1 || !Number.isInteger(value.pageSize) || value.pageSize < 1) throw new Error('列表响应缺少有效的分页数据，请保留错误并联系后端。');
  return value;
}
const list = async <T>(url: string, signal?: AbortSignal) => listEnvelope(await request<T[] | Page<T>>(url, 'GET', undefined, signal));

/** Keep the exact body and key before dispatch; an ambiguous write is retried identically. */
export async function createIntent<T>(tag: string, url: string, values: object, placement: 'body' | 'header' = 'body', requestId?: string): Promise<T> {
  const key = intentKey(tag);
  const signature = JSON.stringify({ url, values, placement });
  const saved = sessionStorage.getItem(key);
  const intent: { signature: string; id: string } = saved ? JSON.parse(saved) : { signature, id: requestId || crypto.randomUUID() };
  if (intent.signature !== signature || (requestId && requestId !== intent.id)) throw new Error('上一次提交结果尚未确认。请保留原输入重试，确认结果后再提交新内容。');
  sessionStorage.setItem(key, JSON.stringify(intent));
  try {
    const result = await request<T>(url, 'POST', placement === 'body' ? { ...values, requestId: intent.id } : values, undefined, placement === 'header' ? { 'Idempotency-Key': intent.id } : undefined);
    sessionStorage.removeItem(key); return result;
  } catch (error) {
    if (error instanceof GatewayError && error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429) sessionStorage.removeItem(key);
    throw error;
  }
}
export const api = {
  bootstrap: () => request<Bootstrap>('/integration/bootstrap'),
  projectAccess: (signal?: AbortSignal) => request<ProjectAccess>('/api/v1/auth/projects', 'GET', undefined, signal),
  setProjectContext: (projectId: string | null, signal?: AbortSignal) => request<ProjectAccess>('/api/v1/auth/project-context', 'PUT', {projectId}, signal),
  projects: (page = 1, search = '', signal?: AbortSignal, pageSize = 20) => list<S<'ProjectRecord'>>('/api/v1/projects' + q({ page, pageSize, q: search }), signal),
  workbenchProjects: (page: number, signal?: AbortSignal) => list<{project:S<'ProjectRecord'>;caseIds:string[]}>(
    '/api/v1/workbench/projects'+q({page,pageSize:100}),signal),
  project: (id: string, signal?: AbortSignal) => request<S<'ProjectRecord'>>(projectPath(id),'GET',undefined,signal),
  createProject: (body: Pick<S<'ProjectCreateRequest'>, 'code' | 'name'> | S<'ProjectCreateRequest'>) => request<S<'ProjectRecord'>>('/api/v1/projects', 'POST', body),
  cases: (page = 1, search = '', signal?: AbortSignal, pageSize = 50) => list<S<'TestCaseRecord'>>('/api/v1/test-cases' + q({ page, pageSize, q: search }), signal),
  caseByCode: (code: string) => request<S<'TestCaseRecord'>>(`/api/v1/test-cases/by-code/${e(code)}`),
  catalogSummary: () => request<Record<string, unknown>>('/api/v1/test-case-catalog/summary'),
  caseVersions: (id: string) => list<S<'TestCaseVersionRecord'>>(`/api/v1/test-cases/${e(id)}/versions?pageSize=200`),
  versions: (id: string) => list<S<'TestCaseVersionRecord'>>('/api/v1/test-case-versions' + q({ testCaseId: id, pageSize: 200 })),
  plan: (id: string, signal?: AbortSignal) => request<S<'ProjectTestCasesRecord'>>(projectPath(id) + '/test-cases', 'GET', undefined, signal),
  savePlan: (id: string, revision: number, versions: string[]) => request<S<'ProjectTestCasesRecord'>>(projectPath(id) + '/test-cases', 'PUT', { test_case_version_ids: versions }, undefined, { 'If-Match': String(revision) }),
  configurations: (id: string, page = 1, search = '', status = 'draft', signal?: AbortSignal, pageSize = 20) => request<S<'ConfigurationPage'>>(projectPath(id) + '/configurations' + q({ page, pageSize, q: search, status }), 'GET', undefined, signal),
  copy: (id: string, name: string, expectedRevision: number) => createIntent<S<'DraftRecord'>>('copy-' + id, `/api/v1/configurations/${e(id)}/copies`, { name, expectedRevision }, 'header'),
  createDraft: (id: string, values: S<'DraftValues'>) => createIntent<S<'DraftRecord'>>('draft-' + id, projectPath(id) + '/drafts', values, 'header'),
  draft: (id: string, signal?: AbortSignal) => request<S<'DraftRecord'>>(draftPath(id),'GET',undefined,signal),
  saveDraft: (id: string, values: S<'DraftPatch'>) => request<S<'DraftRecord'>>(draftPath(id), 'PATCH', values),
  archive: (id: string, revision: number) => request<S<'DraftRecord'>>(draftPath(id) + q({ expectedRevision: revision }), 'DELETE'),
  saveCase: (id: string, code: string, values: S<'DraftCaseConfigRequest'>) => request<S<'DraftRecord'>>(draftPath(id) + '/cases/' + e(code), 'PUT', values),
  modelOptions: (id: string, signal?: AbortSignal) => request<S<'ModelOptionPage'>>(projectPath(id) + '/model-options?pageSize=100','GET',undefined,signal),
  datasetOptions: (id: string, model: string, adapter: string, signal?: AbortSignal) => request<S<'DatasetOptionPage'>>(projectPath(id) + '/dataset-options' + q({ modelVersionId: model, adapterVersionId: adapter, taskType: 'detection2d', pageSize: 100 }),'GET',undefined,signal),
  caseOptions: (id: string, model?: string) => request<S<'CaseOptionPage'>>(projectPath(id) + '/case-options' + q({ modelVersionId: model, pageSize: 100 })),
  readiness: (id: string, binding?: Pick<S<'RuntimeBindingRecord'>, 'adapterVersionId' | 'datasetVersionId'>) =>
    request<{ modelVersionId: string; available: boolean; bindings: Record<string, unknown>[] }>(modelPath(id) + '/readiness' + q({
      revisionId: binding?.adapterVersionId,
      datasetVersionId: binding?.datasetVersionId,
    })),
  parameters: (code: string, signal?: AbortSignal) => request<import('../integration/types').ParameterSchema>(`/api/v1/case-catalog/${e(code)}/parameter-schema?taskType=detection2d&executionMode=dataset`,'GET',undefined,signal),
  metrics: (code: string, signal?: AbortSignal) => request<import('../integration/types').MetricDefinitions>('/api/v1/metric-definitions' + q({ taskType: 'detection2d', caseId: code }),'GET',undefined,signal),
  inputCheck: (id: string, expectedRevision: number) => request<S<'InputCheckRecord'>>(draftPath(id) + '/input-checks', 'POST', { expectedRevision }),
  latestInput: (id: string) => request<S<'InputCheckRecord'>>(draftPath(id) + '/input-checks/latest'),
  preflight: (id: string, expectedRevision: number) => request<S<'DraftPreflightRecord'>>(draftPath(id) + '/preflight', 'POST', { expectedRevision }),
  caseEvaluationCapabilities: (signal?: AbortSignal) => request<CaseEvaluationCapabilities>('/api/v1/case-evaluation-capabilities', 'GET', undefined, signal),
  oodScopes: (project: string, page: number) => list<OodScopeRecord>(projectPath(project)+'/ood-scopes'+q({page,pageSize:100})),
  createOodScope: (project: string, scope: OodScope) => createIntent<OodScopeRecord>('ood-scope-'+project,
    projectPath(project)+'/ood-scopes', {mode:'custom',scope}),
  oodSamples: (binding: string) => request<{bindingId: string; bindingSha256: string; total: number; items: Record<string,unknown>[] }>(
    '/api/v1/runtime-bindings/'+e(binding)+'/ood-samples'),
  previewOod: (project: string, input: OodPreviewInput) => request<OodPreview>(projectPath(project)+'/ood-plan-previews','POST',input),
  oodPlans: (project: string, page: number) => list<OodPlan>(projectPath(project)+'/ood-plans'+q({page,pageSize:100})),
  oodPlan: (plan: string) => request<OodPlan>(oodPlanPath(plan)),
  freezeOodPlan: (project: string, input: OodPreviewInput & {name: string; expectedPreviewSha256: string; confirmPlan: boolean}) =>
    createIntent<OodPlan>('ood-plan-'+project+'-'+input.scopeRevisionId,projectPath(project)+'/ood-plans',input),
  checkOodPlan: (plan: string, input: OodCommand & {requestId: string}) => request<OodCheck>(oodPlanPath(plan)+'/checks','POST',input),
  startOodPlan: (project: string, account: string, plan: string, requestId: string, input: OodCommand) =>
    createIntent<S<'DraftRunReceipt'>>(oodIntentTag(project,account,plan),oodPlanPath(plan)+'/runs',input,'body',requestId),
  pendingOodRun,
  clearOodRun: (project: string, account: string, plan: string, requestId: string) => {
    if(pendingOodRun(project,account,plan)?.requestId===requestId)sessionStorage.removeItem(intentKey(oodIntentTag(project,account,plan)));
  },
  checkRobustness: (project: string, values: ImageRobustness) => request<CaseEvaluationCheck>(
    projectPath(project) + '/case-evaluation-checks', 'POST', { ...values, requestId: crypto.randomUUID() },
  ),
  startRobustness: (project: string, account: string, caseId: string, values: CheckedRobustness) =>
    createIntent<S<'DraftRunReceipt'>>(robustnessIntent(project, account, caseId), suiteRunPath(project), values),
  pendingRobustness,
  clearRobustnessIntent: (project: string, account: string, caseId: string, requestId: string) => {
    if (pendingRobustness(project, account, caseId)?.requestId === requestId) {
      sessionStorage.removeItem(intentKey(robustnessIntent(project, account, caseId)));
    }
  },
  run: (id: string, signal?: AbortSignal) => request<import('../integration/types').Run>(runPath(id), 'GET', undefined, signal),
  draftRuns: (id: string) => request<{ items: import('../integration/types').Run[]; draftId: string }>(draftPath(id) + '/runs'),
  projectRuns: (id: string, page = 1, signal?: AbortSignal, pageSize = 20) => request<S<'RunPage'>>(projectPath(id) + '/runs' + q({ page, pageSize }), 'GET', undefined, signal),
  carlaCapabilities: (signal?: AbortSignal) => request<CarlaCapabilities>('/api/v1/carla/capabilities', 'GET', undefined, signal),
  carlaJobs: (id: string, page: number, signal?: AbortSignal) => list<CarlaJob>(projectPath(id) + '/carla-jobs' + q({ page, pageSize: 20 }), signal),
  carlaJob: (id: string, signal?: AbortSignal) => request<CarlaJob>(carlaJobPath(id), 'GET', undefined, signal),
  carlaResult: (id: string, signal?: AbortSignal) => request<CarlaJob>(carlaJobPath(id) + '/result', 'GET', undefined, signal),
  startCarla: (id: string, userId: string, caseId: string, mode: CarlaMode = 'baseline') =>
    createIntent<CarlaJob>(carlaIntent(id, userId), projectPath(id) + '/carla-jobs', { caseId, mode }, 'header'),
  pendingCarlaStart,
  cancelCarla: (id: string) => request<CarlaJob>(carlaJobPath(id) + '/cancel', 'POST'),
  compareRuns: (runA: string, runB: string) => request<S<'RunComparison'>>('/api/v1/run-comparisons', 'POST', { runA, runB }),
  models: (id: string, page = 1, search = '', signal?: AbortSignal) => request<S<'RegisteredModelPage'>>(projectPath(id) + '/models' + q({ page, pageSize: 20, q: search }),'GET',undefined,signal),
  createModel: (id: string, body: Omit<S<'RegisteredModelCreate'>, 'requestId'>) => createIntent<S<'RegisteredModelRecord'>>('model-' + id, projectPath(id) + '/models', body),
  model: (id: string) => request<S<'RegisteredModelRecord'>>(`/api/v1/models/${e(id)}`),
  modelVersions: (id: string, signal?: AbortSignal) => request<S<'RegisteredVersionPage'>>(`/api/v1/models/${e(id)}/versions?pageSize=100`,'GET',undefined,signal),
  createVersion: (id: string, body: S<'RegisteredVersionValues'>) => createIntent<S<'RegisteredVersionDetail'>>('version-' + id, `/api/v1/models/${e(id)}/versions`, body),
  version: (id: string, signal?: AbortSignal) => request<S<'RegisteredVersionDetail'>>(`/api/v1/v3-model-versions/${e(id)}`,'GET',undefined,signal),
  saveContract: (id: string, body: Omit<S<'ContractSave'>, 'requestId'>) => request<S<'RegisteredVersionDetail'>>(modelPath(id) + '/contract-draft', 'PUT', { ...body, requestId: crypto.randomUUID() }),
  importContract: (id: string, body: Omit<S<'ContractImport'>, 'requestId'>) => createIntent<S<'RegisteredVersionDetail'>>('contract-import-' + id, modelPath(id) + '/contract-imports', body),
  freezeContract: (id: string, body: Omit<S<'ContractFreeze'>, 'requestId'>) => createIntent<S<'FrozenContractRecord'>>('contract-freeze-' + id, modelPath(id) + '/revisions', body),
  contract: (id: string, revision: string) =>
    request<S<'FrozenContractRecord'> & { preRunContext?: RevisionPreRunContext }>(revisionPath(id, revision)),
  checkRevision: (id: string, revision: string) => request<RevisionPreRunContext>(revisionPath(id, revision) + '/checks', 'POST', {}),
  startRevisionPreRun: (project: string, account: string, id: string, revision: string) =>
    createIntent<RevisionPreRun>(revisionPreRunIntent(account, project, id, revision), revisionPath(id, revision) + '/pre-runs', {}),
  revisionPreRuns: (id: string, revision: string, page = 1, pageSize = 20) =>
    list<RevisionPreRun>(revisionPath(id, revision) + '/pre-runs' + q({ page, pageSize })),
  revisionPreRun: (id: string, revision: string, batch: string, signal?: AbortSignal) =>
    request<RevisionPreRun>(revisionPath(id, revision) + '/pre-runs/' + e(batch), 'GET', undefined, signal),
  resolveRevisionPreRunIntent: (project: string, account: string, id: string, revision: string, requestId: string) => {
    const key = intentKey(revisionPreRunIntent(account, project, id, revision));
    const saved = sessionStorage.getItem(key);
    if (saved && (JSON.parse(saved) as { id: string }).id === requestId) sessionStorage.removeItem(key);
  },
  compareContracts: (id: string, a: string, b: string) => request<S<'ContractComparison'>>(modelPath(id) + '/revision-comparison' + q({ revisionA: a, revisionB: b })),
  manifests: (id: string, page = 1, search = '') => request<S<'ManifestPage'>>(projectPath(id) + '/dataset-manifests' + q({ page, pageSize: 20, q: search })),
  manifestTemplate: () => request<S<'ManifestDocument'>>('/api/v1/dataset-manifest-template'),
  createManifest: (id: string, values: Omit<S<'DatasetManifestCreate'>, 'requestId'>) => createIntent<S<'ManifestRecord'>>('manifest-' + id, projectPath(id) + '/dataset-manifests', values),
  manifest: (id: string) => request<S<'ManifestDetail'>>(`/api/v1/dataset-manifests/${e(id)}`),
  samples: (id: string, page: number, search = '') => request<S<'ManifestSamplePage'>>(`/api/v1/dataset-manifests/${e(id)}/samples` + q({ page, pageSize: 20, q: search })),
  rules: (id: string) => request<S<'RuleList'>>(projectPath(id) + '/decision-rules'),
  createRule: (id: string, body: S<'RuleCreate'>) => createIntent<S<'RuleRecord'>>('rule-' + id, projectPath(id) + '/decision-rules', body, 'header'),
  rule: (id: string) => request<S<'RuleRecord'>>(rulePath(id)),
  saveRule: (id: string, values: S<'RuleUpdate'>) => request<S<'RuleRecord'>>(rulePath(id), 'PUT', values),
  transition: (id: string, action: 'submit' | 'confirm' | 'withdraw', values: S<'RuleTransition'>) => request<S<'RuleRecord'>>(rulePath(id) + '/' + action, 'POST', values),
  trials: (id: string) => request<S<'RuleTrialList'>>(runPath(id) + '/rule-trials'),
  trial: (id: string) => request<S<'RuleTrialRecord'>>(`/api/v1/rule-trials/${e(id)}`),
  createTrial: (id: string, body: Omit<S<'RuleTrialRequest'>, 'requestId'>) => createIntent<S<'RuleTrialRecord'>>('trial-' + id, runPath(id) + '/rule-trials', body),
  reviews: (id: string, code: string) => request<S<'AnnotationHistory'>>(runPath(id) + '/cases/' + e(code) + '/reviews'),
  review: (id: string, code: string, body: Omit<S<'ReviewCreate'>, 'requestId'>) => createIntent<S<'AnnotationRecord'>>('review-' + id + '-' + code, runPath(id) + '/cases/' + e(code) + '/reviews', body),
  comment: (id: string, code: string, note: string) => createIntent<S<'AnnotationRecord'>>('comment-' + id + '-' + code, runPath(id) + '/cases/' + e(code) + '/comments', { note }),
  reportSource: (project: string, runId: string) => request<S<'ReportSource'>>('/api/v1/report-sources' + q({ project, runId })),
  reportCheck: (values: S<'ReportInput'>) => request<S<'ReportCheck'>>('/api/v1/report-generation-checks', 'POST', values),
  createReport: (values: S<'ReportInput'>) => createIntent<S<'FrozenReportRecord'>>('report-' + values.runId, '/api/v1/v3-reports', values),
  reports: (project: string, page = 1, signal?: AbortSignal, pageSize = 20) => request<S<'FrozenReportPage'>>('/api/v1/v3-reports' + q({ project, page, pageSize }), 'GET', undefined, signal),
  report: (id: string) => request<S<'FrozenReportRecord'>>(`/api/v1/v3-reports/${e(id)}`),
  evidence: (id: string) => request<S<'FrozenEvidenceIndex'>>(`/api/v1/v3-reports/${e(id)}/evidence-index`),
  files: (id: string, page = 1, kind?: string, pageSize = 20) => request<S<'FileAssetPage'>>(projectPath(id) + '/file-assets' + q({ page, pageSize, kind })),
  createFile: (id: string, body: ProjectFileInput) =>
    createIntent<S<'FileAssetRecord'>>(
      `file-${id}-${body.kind}-${body.modelVersionId || ''}-${body.sha256}-${e(body.fileName)}`,
      projectPath(id) + '/file-assets', body),
  file: (id: string) => request<S<'FileAssetRecord'>>(`/api/v1/file-assets/${e(id)}`),
  annotations: (id: string) => request<Record<string, unknown>>(`/api/v1/file-assets/${e(id)}/annotations`),
  importCoco: (id: string, body: CocoImport) =>
    createIntent<{ annotation: S<'FileAssetRecord'> }>('coco-' + id + '-' + body.sourceAssetId, projectPath(id) + '/coco-imports', body),
  bindings: (id: string, page = 1, signal?: AbortSignal) => request<S<'RuntimeBindingPage'>>(projectPath(id) + '/runtime-bindings' + q({ page, pageSize: 100 }),'GET',undefined,signal),
  binding: (id: string) => request<S<'RuntimeBindingRecord'>>(`/api/v1/runtime-bindings/${e(id)}`),
  reuseRuntime: (id: string, body: Omit<S<'RuntimeReuseRequest'>, 'requestId'>) => createIntent<S<'RuntimeBindingRecord'>>('reuse-' + id, modelPath(id) + '/runtime-reuses', body),
  fileRuntime: (id: string, body: Omit<S<'FileRuntimeCreate'>, 'requestId'>) => createIntent<S<'RuntimeBindingRecord'>>('file-runtime-' + id, modelPath(id) + '/file-runtime-bindings', body),
  nativeRuntime: (id: string, body: NativeRuntimeInput) =>
    createIntent<S<'RuntimeBindingRecord'>>('native-runtime-' + id, modelPath(id) + '/native-runtime-bindings', body),
  probeRuntime: (id: string, expectedBindingSha256: string) => createIntent<S<'RuntimeProbeRecord'>>('probe-' + id, `/api/v1/runtime-bindings/${e(id)}/pre-runs`, { expectedBindingSha256 }),
};

export async function allPages<T>(loader: (page: number) => Promise<Page<T>>): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; ; page++) {
    const result = await loader(page);
    if (result.page !== page || (!result.items.length && items.length < result.total)) throw new Error('分页记录发生变化，请刷新后重新选择。');
    items.push(...result.items);
    if (page * result.pageSize >= result.total) return items;
  }
}

export async function fileDigest(file: Blob): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function uploadFile(asset: S<'FileAssetRecord'>, file: File): Promise<S<'FileAssetRecord'>> {
  if (asset.status !== 'awaiting_content' || file.size !== asset.sizeBytes || await fileDigest(file) !== asset.sha256) throw new Error('所选文件与待上传记录不一致。请重新选择原文件，并核对大小和 SHA-256。');
  let response: Response;
  try {
    response = await fetch(`/api/v1/file-assets/${e(asset.assetId)}/content`, { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/octet-stream' }, body: file, signal: AbortSignal.timeout(600_000) });
  } catch {
    throw new Error('文件传输中断，结果尚未确认。请先刷新文件记录；若仍待上传，可重新选择原文件继续。');
  }
  const value = await response.json();
  if (!response.ok) throw new GatewayError(response.status, value.code || `HTTP_${response.status}`, value.message || '文件上传失败。', value.traceId);
  return value as S<'FileAssetRecord'>;
}

export async function verifiedFile(url: string, expected?: string, size?: number): Promise<Blob> {
  if (!url.startsWith('/api/v1/') || url.includes('..') || url.startsWith('//')) throw new Error('文件地址不属于当前服务。');
  const response = await fetch(url, { credentials: 'include', signal: AbortSignal.timeout(url.startsWith('/api/v1/file-assets/') ? 300_000 : 90_000) });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new GatewayError(response.status, error.code || `HTTP_${response.status}`, error.message || '文件读取失败。', error.traceId);
  }
  const bytes = await response.arrayBuffer();
  const sha = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(byte => byte.toString(16).padStart(2, '0')).join('');
  const etag = response.headers.get('etag')?.replace(/^W\//, '').replaceAll('"', '');
  const target = expected || (etag && /^[a-f0-9]{64}$/i.test(etag) ? etag : undefined);
  if ((target && sha !== target.toLowerCase()) || (size !== undefined && size !== bytes.byteLength)) throw new Error('文件内容与冻结记录的 SHA-256 或大小不一致，已停止下载。');
  return new Blob([bytes], { type: response.headers.get('content-type') || 'application/octet-stream' });
}
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob), anchor = document.createElement('a');
  anchor.href = url; anchor.download = name.replace(/[\\/\u0000-\u001f]/g, '_'); anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
