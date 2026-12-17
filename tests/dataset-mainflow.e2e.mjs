import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { chromium } from 'playwright';

const base = process.env.BASE_URL || 'http://127.0.0.1:5173';
const output = process.env.QA_OUTPUT;
const code = 'TC-ACC-02';
const caseName = '2D目标检测准确性测试';
const workbook = {};
runInNewContext(await readFile(new URL('../public/prototypes/assets/09-knowledge/regulations-data.js', import.meta.url), 'utf8'),
  { window: workbook }, { timeout: 1_000 });
const catalog = workbook.RegGaugeRegulations.catalog;
const caseRows = catalog.map(({ id, name, domain }) => ({
  id, case_no: id, name, domain, status: 'published', implementation_status: 'ready',
}));
const robustnessIds = ['TC-ROB-03', 'TC-ROB-06'];
const projectCases = ['TC-ACC-01', code, 'TC-ACC-10', ...robustnessIds, 'TC-OOD-01', 'TC-SAFE-01', 'TC-SEN-01'];
const sensorLevels = [0.8, 0.6, 0.4, 0.2, 0].map((gain, index) => ({ condition_id: 'TC-SEN-01:signal_gain:L' + (index + 1),
  case_id: 'TC-SEN-01', branch: 'signal_gain', severity: index + 1, parameters: { gain, rounding: 'half_up', pixel_domain: 'uint8-RGB' } }));
const suiteChecks = [];
const projects = [
  { id: 'fixture-road', name: '道路图像回归', model: '道路目标检测模型', data: '白天样本', count: 80, role: 'owner' },
  { id: 'fixture-yard', name: '场站模型验证', model: '场站检测模型', data: '场站样本', count: 4, role: 'viewer' },
  { id: 'fixture-empty', name: '待登记数据项目', model: '待接入样本的模型', role: 'owner' },
  { id: 'fixture-contracts', name: 'OOD 契约验收', model: 'OOD 道路检测模型', role: 'owner' },
];
const versionId = project => project.id + '-model';
const adapterId = project => project.id + '-adapter';
const draftId = project => project.id + '-draft';
const datasetId = (project, index) => project.id + '-data-' + index;
const makeSelection = (project, index) => ({
  id: datasetId(project, index), split: 'all', scope: 'all', mapping: { 1: '1' }, mappingConfirmed: true,
});
const drafts = new Map(projects.map(project => [draftId(project), {
  draftId: draftId(project), project: project.id, name: caseName + ' · 数据集测试' + (project === projects[0] ? ' · 复测' : ''),
  workflow: 'catalog-testing-v1', status: 'draft', revision: 3, step: 3, repeat: 1, seed: 0,
  executionMode: 'dataset', executionPurpose: 'engineering-validation', selected: [code],
  model: versionId(project), adapter: adapterId(project), dataset: project.data ? makeSelection(project, 1) : null,
}]));
const legacyId = 'fixture-road-legacy';
drafts.set(legacyId, {
  ...structuredClone(drafts.get(draftId(projects[0]))), draftId: legacyId, name: '行人检测 · 数据集测试',
  selected: ['TC-ACC-10'], step: 1,
});
const original = {
  runId: 'fixture-source-run', projectId: projects[0].id, caseIds: [code], draftId: draftId(projects[0]),
  executionPurpose: 'engineering-validation', status: 'succeeded', requestedAt: '2026-11-26T00:00:00Z',
  snapshotSha256: 'a'.repeat(64),
  snapshot: { configuration: structuredClone(drafts.get(draftId(projects[0]))) },
};
const list = items => ({ items, total: items.length, page: 1, pageSize: 100 });
const sensorRun = {
  ...original, runId:'fixture-sensor',caseIds:['TC-SEN-01'],sampleCount:1,
  snapshot:{caseSuite:{kind:'sensor-blackout-dataset',seed:0},
    manifest:{cases:[{case_id:'coco:1',image:{path:'images/0001.png'}}]},
    configuration:{selected:['TC-SEN-01'],caseConfigs:{'TC-SEN-01':{templateVersion:'KB-fixture'}}}},
  resultSummary:{details:{conditions:[sensorLevels[4]],conditionMetrics:{clean:{ap50:0.8},[sensorLevels[4].condition_id]:{ap50:0.6}},
    changesFromClean:{[sensorLevels[4].condition_id]:{ap50:{relativeChange:-0.25,absoluteChange:-0.2}}}}},
};
let sceneMode = '';
const scenePaths=[];
async function serveDiagnosis(route,path){
  const url=new URL(route.request().url());
  const json=data=>route.fulfill({json:data});
  const jobId='scene-job', base='/carla-jobs/'+jobId;
  const runPath='/runs/'+sensorRun.runId, images=runPath+'/diagnostic-samples';
  const run=url.searchParams.get('run');
  const multi=sceneMode==='multi';
  if(path===runPath)return json(multi?{...sensorRun,sampleCount:8}:sensorRun);
  if(path===images){
    const diagnosticsSha256='c'.repeat(64);
    const items=['clean',sensorLevels[4].condition_id].flatMap((conditionId,index)=>Array.from({length:multi?8:1},(_,i)=>{
      const sampleKey=(index*8+i).toString(16).repeat(64);
      const truth={classId:i%4===3?'person':'car',bbox:[2,2,15,15],includedInEvaluation:true};
      return {sampleKey,conditionId,caseIds:['TC-SEN-01'],sampleId:'coco:'+(i+1),width:32,height:24,
        metadata:{lighting:i%2?'night':'day',scene:'road-'+(i+1)},
        groundTruth:i%4===2?[]:[truth],predictions:(multi?i%4===1:index)?[]:[{...truth,classId:i%4===3?'cyclist':'car',score:0.9}],
        previewUrl:'/api/v1'+images+'/'+sampleKey+'/image?expectedDiagnosticsSha256='+diagnosticsSha256};
    }));
    return json({...list(items),kind:'sensor-blackout-dataset',snapshotSha256:sensorRun.snapshotSha256,runId:sensorRun.runId,diagnosticsSha256});
  }
  if(path==='/projects/'+projects[0].id+'/carla-jobs'){
    const video='/api/v1'+base+'/video?run=';
    const job={jobId,projectId:projects[0].id,caseId:'brake_camera_blackout',mode:'compare',status:'succeeded',
      collectionStatus:'ready',videos:{baseline:video+'baseline',perturb:video+'perturb'}};
    return json(list([{...job,projectId:'another-project',jobId:'foreign'},{...job,caseId:'wrong-case',jobId:'wrong'},
      ...(sceneMode==='empty'?[]:[{...job,jobId:'older',finishedAt:'2026-09-01T00:00:00Z'},
        {...job,finishedAt:'2026-12-01T00:00:00Z'}])]));
  }
  if(path===base+'/keyframes'){
    if(sceneMode==='failed')return route.fulfill({status:503,json:{}});
    const items=['start','middle','end'].map((name,i)=>({jobId,run,label:name,selection:name,timeSeconds:i*4,keyframeId:run+i,
      imageUrl:'/api/v1'+path+'/'+run+i+'/image'}));
    return json({jobId,run,items:[...items,{...items[0],jobId:'foreign'},{...items[1],imageUrl:'https://example.invalid/image'}]});
  }
  if(path===base+'/live-keyframes'){
    scenePaths.push(path);
    return json({jobId,items:[{jobId,phase:'perturb',keyframeId:'live',channel:'front',frame:172,frontPerturbed:true,
      imageUrl:'/api/v1'+path+'/live/image'}]});
  }
  if(path.endsWith('/image')){
    scenePaths.push(path);
    if(sceneMode==='bad-cover'&&path.endsWith('/baseline1/image'))return route.fulfill({status:404,json:{}});
    if(path.endsWith('/baseline2/image')&&scenePaths.filter(p=>p===path).length===1)return route.abort('connectionreset');
    if(path.endsWith('/baseline0/image')&&scenePaths.filter(p=>p===path).length===1){
      return route.fulfill({status:503,json:{code:'REQUEST_CAPACITY_EXCEEDED'}});
    }
    return route.fulfill({path:join(process.cwd(),'public/prototypes/assets/03-execution/simulation-media/before.png')});
  }
}


let active = projects[0];
let inputValid = false;
const changes = [];
const unhandled = [];
const carlaRequests = [];
const oodProject=projects[3], oodModelId='fixture-ood-model', oodVersionId='fixture-ood-version';
const revisions=[1,2].map(revisionNo=>({id:'fixture-ood-r'+revisionNo,revisionNo,modelVersionId:oodVersionId,
  projectId:oodProject.id,frozenAt:'2026-12-07T06:00:00Z',config:{inputName:'images',shape:'1,3,640,640',
    environment:'test-runtime',cpu:4,memory:16,gpu:1,timeout:60,outputParser:'detections-v1',mapping:{0:'car',42:'person'},
    boxes:'predictions.boxes',scores:'predictions.scores',labels:'predictions.labels',image:'fixture-registry/ood:v1',
    imageDigest:'sha256:'+'c'.repeat(64),args:['python','/app/predict.py']}}));
const declaredSample={projectId:oodProject.id,datasetVersionId:'fixture-ood-declared-samples',
  name:'道路样例集',version:'v1',sampleCount:5,missingAnnotationCount:0};
Object.assign(revisions[0].config,{sampleSet:declaredSample.datasetVersionId,annotation:'complete'});
const oodVersion={id:oodVersionId,projectId:oodProject.id,modelId:oodModelId,label:'v1.0',identity:'sha256:'+'a'.repeat(64),
  identityLocked:true,taskType:'detection2d',format:'ONNX',framework:'ONNX',draft:null,revisions};
const goodBinding={bindingId:'fixture-ood-good',projectId:oodProject.id,modelVersionId:oodVersionId,
  adapterVersionId:revisions[1].id,modelName:oodProject.model,modelVersionLabel:'v1.0',datasetVersionId:'fixture-ood-data',
  bindingSha256:'f'.repeat(64),sampleCount:5,reuseAllowed:false,readiness:{valid:false},classes:['car'],
  protocol:{input_size:[640,640],input_layout:'nchw',class_mapping:{0:'car'}},
  provenance:{annotationAssetId:'fixture-ood-annotation'}};
const smallBinding={...goodBinding,bindingId:'fixture-ood-single',datasetVersionId:'fixture-ood-single-data',sampleCount:1,
  reuseAllowed:true,provenance:{},readiness:{valid:true,evidenceId:'fixture-single-receipt',facts:{sampleCount:1}}};
const oodProbeRequests=[];
let bindingWithNativeContract=false;
const nativeContractBinding={...goodBinding,bindingId:'fixture-ood-native',adapterVersionId:'fixture-ood-native-contract',reuseAllowed:false};
let r1SamplesAvailable=false;
const r1Binding={...goodBinding,bindingId:'fixture-ood-r1-samples',adapterVersionId:revisions[0].id};
const be075Revisions=[4,5,6].map(number=>({...revisions[0],id:`fixture-be075-r${number}`,revisionNo:number,hash:String(number).repeat(64)}));
const be075Binding={...goodBinding,bindingId:'fixture-be075-binding',adapterVersionId:be075Revisions[0].id,
  datasetVersionId:declaredSample.datasetVersionId,reuseAllowed:true,readiness:{valid:true,evidenceId:'fixture-be075-evidence'}};
const revisionRunRequests=[];
const revisionRuns=[];
let revisionPolls=0;
let revisionCheck=null;

function revisionPreRunContext(revision){
  const ready=revision===be075Revisions[0];
  return {modelVersionId:oodVersionId,revisionId:revision.id,revisionHash:revision.hash,
    sampleVersion:ready?{id:declaredSample.datasetVersionId,name:declaredSample.name,version:'v1'}:null,
    sampleCount:ready?5:0,groundTruthPairCount:ready?5:0,groundTruthBoxCount:ready?8:0,measuredSampleCount:1,
    environment:{declaredEnvironment:'ENV-DEMO-CPU',provider:'CPUExecutionProvider'},
    checks:{batchId:ready?revisionCheck:'fixture-missing-check',status:ready?'passed':'failed',fingerprint:revision.hash},
    missingItems:ready?[]:[{code:'SAMPLE_VERSION_REQUIRED',message:'未找到本项目可使用的真实样例版本',action:'请登记样例版本后冻结新修订'}],
    canStart:ready};
}

function revisionPreRunResponse(revision,suffix,method,body){
  if(!suffix&&revision===be075Revisions[2])return {fixtureStatus:409,code:'MODEL_IDENTITY_MISMATCH',message:'冻结模型身份与登记权重不一致'};
  const context=revisionPreRunContext(revision);
  if(!suffix)return {...revision,preRunContext:context};
  if(suffix==='/checks'&&method==='POST'){
    assert.deepEqual(body,{});
    if(context.canStart)revisionCheck='fixture-be075-check';
    return revisionPreRunContext(revision);
  }
  if(suffix==='/pre-runs'&&method==='GET')return list(revisionRuns.filter(run=>run.revisionId===revision.id).slice().reverse());
  if(suffix==='/pre-runs'&&method==='POST'){
    assert.deepEqual(Object.keys(body),['requestId']);
    assert.match(body.requestId,/^[0-9a-f-]{36}$/);
    assert.equal(context.canStart,true);
    revisionRunRequests.push(body.requestId);
    if(revisionRunRequests.length===1)return {fixtureStatus:503,code:'TEMPORARY',message:'临时连接故障'};
    revisionCheck=`fixture-be075-run-check-${revisionRunRequests.length}`;
    const run={modelVersionId:oodVersionId,revisionId:revision.id,revisionHash:revision.hash,requestId:body.requestId,
      preRunId:`fixture-be075-batch-${revisionRunRequests.length}`,checkBatchId:revisionCheck,bindingId:be075Binding.bindingId,
      createdAt:'2026-12-07T07:00:00Z',status:'queued',terminal:false,pollAfterMs:300,context:revisionPreRunContext(revision),result:null};
    revisionRuns.push(run);
    revisionPolls=0;
    return {...run,fixtureStatus:202};
  }
  if(suffix.startsWith('/pre-runs/')&&method==='GET'){
    const run=revisionRuns.find(item=>suffix==='/pre-runs/'+item.preRunId&&item.revisionId===revision.id);
    assert(run);
    if(++revisionPolls===1)run.status='running';
    else Object.assign(run,{status:'succeeded',terminal:true,pollAfterMs:null,result:{valid:true,evidenceId:'fixture-be075-evidence',
      facts:{sampleCount:1,realModelInference:true,sampleInferenceVerified:true,metrics:{ap50:.5}}}});
    return run;
  }
  throw Error('Unexpected BE075 fixture request: '+method+' '+suffix);
}

function options(project) {
  if (!project.data) return [];
  return [1, 2].map(index => ({
    datasetVersionId: datasetId(project, index), name: index === 1 ? project.data : '雨天样本', versionLabel: 'v' + index,
    modality: 'image', sampleCount: index === 1 ? project.count : 6, categoryIds: ['1'],
    bindingIds: [project.id + '-binding-' + index], suggestedMapping: { 1: '1' },
    selectable: index === 1 || project === projects[0],
  }));
}

const contractSaveRevisions = [];
const createdDrafts = [];
const sensorRecords = [];
const sensorBodies = [];
const carlaStarts = [];
let carlaStage = 'running';
let previewPhase = 'perturb';
let carlaModes = ['compare', 'perturb', 'baseline'];
const carlaMedia = [];
let composite = true;
let failMain = false;
let capture;

const legacyPatches = [];
const expectPatched = async step => { for (let i = 0; i < 50 && !legacyPatches.some(p => p.step === step); i++) await new Promise(r => setTimeout(r, 100)); assert.equal(legacyPatches.some(p => p.step === step), true); };
let frozenDraftRevision = null;
const access = () => ({ activeProjectId: active.id, items: projects.map(({ id, role }) => ({ projectId: id, role })) });
function response(path, method, body) {
  const sensorProject = path.match(/^\/projects\/([^/]+)\/sensor-fault-contracts$/);
  if (sensorProject && method === 'POST') {
    sensorBodies.push(body);
    const { requestId, ...values } = body;
    const record = { ...values, contractId: 'fixture-sensor-' + (sensorRecords.length + 1), projectId: sensorProject[1],
      recordSha256: String(sensorRecords.length + 1).padStart(64, '0'), createdAt: new Date().toISOString(), evidenceKind: 'user-declaration', executionSupported: false };
    sensorRecords.push(record);
    return { fixtureStatus: 201, ...record };
  }
  if (sensorProject) return list(sensorRecords.filter(record => record.projectId === sensorProject[1]));
  const sensorCheck = path.match(/^\/sensor-fault-contracts\/([^/]+)\/checks$/);
  if (sensorCheck && method === 'POST') {
    const record = sensorRecords.find(item => item.contractId === sensorCheck[1]);
    assert.equal(body.expectedRecordSha256, record.recordSha256);
    const declaration = record.declaration, valid = Boolean(declaration.cameraId && declaration.evidence && declaration.stateExamples?.length === 3);
    return { contractId: record.contractId, recordSha256: record.recordSha256, declarationValid: valid, canStart: false, executionSupported: false, status: 'blocked',
      blockers: ['SENSOR_FAULT_ADAPTER_NOT_CONNECTED'], execution: { check: null, start: null },
      missingItems: [...(valid ? [] : [{ code: 'SENSOR_DECLARATION_INCOMPLETE', field: 'declaration.evidence', message: '缺少声明依据' }]),
        { code: 'SENSOR_FAULT_ADAPTER_NOT_CONNECTED', field: 'execution.adapter', message: '客户模型故障执行器尚未接通' }] };
  }
  const localDraftId = path.split('/')[2];
  if (path.startsWith('/drafts/') && [legacyId, 'fixture-road-null-simulation'].includes(localDraftId)) {
    if (path.endsWith('/input-checks/latest')) return { notFound: true };
  }
  if (method === 'PATCH' && path.startsWith('/drafts/') && [legacyId, 'fixture-road-null-simulation'].includes(localDraftId)) {
    const legacy = drafts.get(localDraftId);
    assert.equal(body.expectedRevision, legacy.revision);
    legacyPatches.push(body);
    const { expectedRevision, ...values } = body;
    Object.assign(legacy, values, { revision: legacy.revision + 1 });
    return legacy;
  }
  if (path === '/auth/session') {
    return { authenticated: true, user: { id: 'qa', name: '验收用户' }, permissions: [], activeProjectId: active.id };
  }
  if (path === '/auth/projects') return access();
  if (path === '/auth/project-context' && method === 'PUT') {
    active = projects.find(project => project.id === body.projectId);
    return access();
  }
  if (path === '/test-cases/by-code/' + code) return { case_no: code, name: caseName, domain: 'accuracy' };
  if (path === '/test-cases') return list(caseRows);
  if (/^\/case-catalog\/[^/]+\/parameter-schema$/.test(path)) return { version: 'template-v1', fields: [
    { id: 'iou', name: 'Precision/Recall匹配IoU', minExclusive: 0, max: 1, default: .5, required: true },
  ] };
  if (path === '/metric-definitions') return { version: 'metrics-v1', items: [
    { id: 'precision', name: 'Precision', unit: '比例（0–1）', direction: 'higher' },
    { id: 'recall', name: 'Recall', unit: '比例（0–1）', direction: 'higher' },
  ] };
  if (path === '/runs/' + original.runId) return original;
  if (path.startsWith('/drafts/') && method === 'GET' && drafts.has(path.slice('/drafts/'.length))) {
    return drafts.get(path.slice('/drafts/'.length));
  }
  if (path === '/case-evaluation-capabilities') return {
    sensorDataset: { caseId: 'TC-SEN-01', kind: 'sensor-blackout-dataset', executionSupported: true, maxImages: 24,
      defaults: { severity: 5, seed: 0, iouThreshold: 0.5 }, levels: sensorLevels,
      coverage: { notice: '静态图像信号衰减/黑屏评价；未评价真实传感器故障发现、降级状态、响应时间或恢复时间。' } },
    robustness: { caseIds: robustnessIds, kind: 'image-robustness', taskType: 'detection2d', maxImages: 24,
      severityRange: [1, 5], cases: caseRows.filter(row => robustnessIds.includes(row.case_no))
        .map(({ case_no, name }) => ({ caseId: case_no, name })) },
    generalization: { caseId: 'TC-OOD-01', metadataFields: ['source_dataset'], maxImagesPerGroup: 12 },
  };
  const jobPath = '/carla-jobs/fixture-carla-job';
  if (path === jobPath || path === jobPath + '/result') {
    const terminal = carlaStage !== 'running';
    const video = '/api/v1' + jobPath + '/video?run=';
    const failed = carlaStage === 'failed';
    const cancelled = carlaStage === 'cancelled';
    const finished = terminal && !failed && !cancelled;
    return { jobId: 'fixture-carla-job', projectId: active.id, ...carlaStarts.at(-1), terminal,
      serviceJobId: 'carla-test-id', startedAt: '2026-12-09T12:00:02Z', finishedAt: terminal ? '2026-12-09T12:08:00Z' : null,
      status: failed ? 'failed' : cancelled ? 'cancelled' : finished ? 'succeeded' : 'running',
      errorCode: failed ? 'CARLA_EXECUTION_FAILED' : null,
      collectionStatus: failed || cancelled ? 'no_video' : carlaStage === 'ready' ? 'ready' : 'pending',
      actorCategoryEvidence: finished ? { phases: { baseline: { recordedFrameCount: 664 }, perturb: { recordedFrameCount: 990 } } } : null,
      result: carlaStage === 'ready' ? { runs: {
        baseline: { execution_status: 'finished', route_status: 'Completed', route_completion_percent: 100 },
        perturb: { execution_status: 'finished', route_status: 'Failed', route_completion_percent: 51.29 },
      } } : null,
      videos: carlaStage === 'ready' ? { baseline: video+'baseline', perturb: video+'perturb' } : {},
      createdAt:'2026-12-09T12:00:00Z', pollAfterSeconds: terminal ? null : 1 };
  }
  if (path === jobPath + '/preview/status') return {
    state:'live', phase:previewPhase, frame:previewPhase === 'baseline' ? 115 : 1286, front_perturbed: previewPhase === 'perturb',
    layout: composite ? 'composite' : 'observer-front',
    captureChannels: composite ? ['composite'] : ['observer', 'front'],
    streamUrl: '/api/v1' + jobPath + '/preview/stream',
    frontStreamUrl: composite ? null : '/api/v1' + jobPath + '/preview/front/stream',
  };
  if (path === jobPath + '/live-keyframes' && method === 'POST') {
    capture = body;
    return {};
  }
  if (path === jobPath + '/live-keyframes') return { items:[] };
  if (path === '/carla/capabilities' && method === 'GET') {
    carlaRequests.push(path);
    return { cases: [{ caseId: 'brake_camera_blackout', name: 'CARLA 前车急刹与相机黑屏测试', supportedModes: carlaModes }] };
  }
  if (path === '/v3-reports') return list([]);
  if(path === '/models/'+oodModelId+'/versions') return list([oodVersion]);
  if(path === '/v3-model-versions/'+oodVersionId) return oodVersion;
  if(path === '/model-versions/'+oodVersionId+'/contract-imports'&&method==='POST'){
    assert.equal(body.expectedRevision,0);
    assert.equal(body.manifest.identity,oodVersion.identity);
    assert.equal(body.manifest.modelVersion,oodVersionId);
    assert.deepEqual(body.manifest.config.args,['python','/app/predict.py']);
    oodVersion.draft={revision:1,identity:oodVersion.identity,config:body.manifest.config,hash:'d'.repeat(64)};
    return oodVersion;
  }
  if(path === '/model-versions/'+oodVersionId+'/contract-draft'&&method==='PUT'){
    contractSaveRevisions.push(body.expectedRevision);
    if(contractSaveRevisions.length===1){
      // Another session saved first; the page must keep its input and offer recovery.
      assert.equal(body.expectedRevision,1);
      oodVersion.draft={...oodVersion.draft,revision:2,savedBy:'另一位测试负责人',hash:'f'.repeat(64)};
      return {fixtureStatus:412,code:'REVISION_CONFLICT',message:'Draft revision changed'};
    }
    assert.equal(body.expectedRevision,oodVersion.draft.revision);
    assert.equal(body.config.environment,'ENV-DEMO-CPU');
    assert.equal(body.config.sampleSet,declaredSample.datasetVersionId);
    assert.equal(body.config.annotation,'complete');
    oodVersion.draft={revision:oodVersion.draft.revision+1,identity:body.identity,config:body.config,hash:'e'.repeat(64)};
    return oodVersion;
  }
  if(path === '/model-versions/'+oodVersionId+'/revision-comparison') return {modelVersionId:oodVersionId,
    revisionA:revisions[0].id,revisionB:revisions[1].id,changes:[{path:'config.sampleSet',old:declaredSample.datasetVersionId,new:null}]};
  if(path === '/model-versions/'+oodVersionId+'/revisions'&&method==='POST'){
    assert.equal(body.expectedRevision,oodVersion.draft.revision);
    assert.equal(body.expectedHash,oodVersion.draft.hash);
    const r={...revisions[0],id:'fixture-ood-r3',revisionNo:3,hash:oodVersion.draft.hash,config:oodVersion.draft.config};
    revisions.push(r);
    // Like the gateway, freezing advances the draft revision.
    oodVersion.draft={...oodVersion.draft,revision:oodVersion.draft.revision+1,frozenRevisionId:r.id};
    frozenDraftRevision=oodVersion.draft.revision;
    return r;
  }
  if(path === '/file-assets/fixture-ood-annotation') return {assetId:'fixture-ood-annotation',projectId:oodProject.id,
    kind:'annotation',status:'stored',fileName:'道路检测验收标注.json',validation:{annotations:{sampleCount:5}}};
  if(path === '/model-versions/'+oodVersionId+'/readiness') return {available:true};
  const scoped=be075Revisions.find(revision=>path===`/model-versions/${oodVersionId}/revisions/${revision.id}`||
    path.startsWith(`/model-versions/${oodVersionId}/revisions/${revision.id}/`));
  if(scoped)return revisionPreRunResponse(scoped,path.slice(`/model-versions/${oodVersionId}/revisions/${scoped.id}`.length),method,body);
  if(path.startsWith('/model-versions/'+oodVersionId+'/revisions/')) return revisions.find(revision=>path.endsWith('/'+revision.id))||{notFound:true};
  if(path === '/runtime-bindings/'+be075Binding.bindingId) return be075Binding;
  if(path === '/runtime-bindings/'+smallBinding.bindingId) return smallBinding;
  if(path === '/runtime-bindings/'+nativeContractBinding.bindingId) return nativeContractBinding;
  if(path === '/runtime-bindings/'+goodBinding.bindingId) return goodBinding;
  if(path === '/runtime-bindings/'+r1Binding.bindingId) return r1Binding;
  const probeBinding=[goodBinding,r1Binding].find(item=>path===`/runtime-bindings/${item.bindingId}/pre-runs`);
  if(probeBinding&&method==='POST'){
    assert.equal(body.expectedBindingSha256,probeBinding.bindingSha256);
    oodProbeRequests.push(probeBinding.bindingId);
    probeBinding.readiness={bindingId:probeBinding.bindingId,valid:oodProbeRequests.length>1,evidenceId:'fixture-ood-receipt',
      at:'2026-12-07T07:00:00Z',facts:{sampleCount:5,realModelInference:true,sampleInferenceVerified:true,runtime:'onnxruntime',metrics:{ap50:.5}}};
    probeBinding.reuseAllowed=probeBinding.readiness.valid;
    return probeBinding.readiness;
  }
  const sampleBinding=[goodBinding,be075Binding].find(item=>path===`/runtime-bindings/${item.bindingId}/ood-samples`);
  if(sampleBinding)return {bindingId:sampleBinding.bindingId,bindingSha256:sampleBinding.bindingSha256,
    items:[{sampleId:'ood-sample-1',groundTruth:[]}]};
  if (path === '/ood-plans/fixture-frozen-plan') {
    const project=projects[0], group={bindingId:options(project)[1].bindingIds[0],modelVersionId:versionId(project),
      adapterVersionId:adapterId(project),datasetVersionId:datasetId(project,2),sampleCount:2};
    return {planId:'fixture-frozen-plan',projectId:project.id,name:'道路泛化计划',groups:{normal:group,outside:group}};
  }
  for (const project of projects) {
    const prefix = '/projects/' + project.id;
    if (path === prefix) return { id: project.id, name: project.name, version: 1, owner_id: 'qa' };
    if (path === prefix + '/model-options') {
      return list([{ modelVersionId: versionId(project), adapterVersionId: adapterId(project), name: project.model,
        versionLabel: 'v1.0', adapterRevision: 2, selectable: true, executionSupported: true, taskType: 'detection2d' }]);
    }
    if (path === prefix + '/dataset-options') return list(project===oodProject?[
      {datasetVersionId:goodBinding.datasetVersionId,name:'道路验收样例集',versionLabel:'v1'},
      {datasetVersionId:smallBinding.datasetVersionId,name:'单样本验收集',versionLabel:'v1'},
    ]:options(project));
    if (path === prefix + '/runs') return list(project === projects[0] ? [original] : []);
    if (path === prefix + '/test-cases') return {
      project_id: project.id, project_version: 1,
      items: projectCases.map(id => ({ test_case: caseRows.find(row => row.case_no === id), test_case_version: { id } })),
    };
    if (path === prefix + '/configurations') {
      return list([...drafts.values()].filter(draft => draft.project === project.id).map(draft => ({ draft })));
    }
    if (path === prefix + '/models') return list(project===oodProject?[{id:oodModelId,name:oodProject.model,
      owner:'qa',createdAt:'2026-12-07T06:00:00Z',latestVersion:oodVersion}]:[]);
    if (path === prefix + '/file-assets'&&method==='GET') return list([]);
    if (path === prefix + '/decision-rules'||path === prefix + '/ood-scopes'||path === prefix + '/ood-plans') return list([]);
    if (path === prefix + '/dataset-manifests') return list(project===oodProject?[{...declaredSample,projectId:'other-project',name:'无关样例'},declaredSample]:options(project).map(option=>({
      manifestId: option.datasetVersionId, datasetVersionId: option.datasetVersionId, projectId: project.id,
    })));
    if (path === prefix + '/runtime-bindings') return list(project===oodProject?[goodBinding,smallBinding,
      ...(r1SamplesAvailable?[r1Binding]:[]),...(bindingWithNativeContract?[nativeContractBinding]:[]),
      ...(revisionRuns.some(run=>run.status==='succeeded')?[be075Binding]:[])]:options(project).slice(1).map(option => ({
      bindingId: option.bindingIds[0], projectId: project.id, modelVersionId: versionId(project),
      adapterVersionId: adapterId(project), modelName: project.model, modelVersionLabel: 'v1.0',
      datasetVersionId: option.datasetVersionId, sampleCount: option.sampleCount, reuseAllowed: true, readiness: { valid: true },
      bindingSha256: 'b'.repeat(64),
    })));
    if (path === prefix + '/case-evaluation-checks' && method === 'POST') {
      suiteChecks.push(body);
      return { valid: true, checkSha256: 'c'.repeat(64), caseIds: body.caseIds, sampleCount: 6, conditionCount: 2,
        conditions: sensorLevels.filter(level => level.severity === body.severity) };
    }
    if (path === prefix + '/carla-jobs' && method === 'POST') {
      carlaStarts.push(body);
      return { jobId: 'fixture-carla-job', projectId: project.id, caseId: body.caseId, mode: body.mode, status: 'queued',
        collectionStatus: 'pending', requestedAt: '2026-12-09T12:00:00Z', pollAfterSeconds: 60 };
    }
    if (path === prefix + '/carla-jobs' && method === 'GET') {
      carlaRequests.push(path);
      return list(carlaStarts.length?[response('/carla-jobs/fixture-carla-job','GET')]:[]);
    }
    if (path === '/model-versions/' + versionId(project) + '/revisions/' + adapterId(project)) {
      return { id: adapterId(project), projectId: project.id, modelVersionId: versionId(project), revisionNo: 2,
        config: { inputName: 'images', shape: '1,3,640,640', layout: 'NCHW', color: 'RGB',
          preprocess: 'adapter', resize: 'letterbox', normalization: '0..1', mapping: { '0': 'car' } } };
    }
    for (const option of options(project)) {
      if(path === '/dataset-manifests/' + option.datasetVersionId) return {
        projectId: project.id, datasetVersionId: option.datasetVersionId, classes: [{id:'1',name:'车辆'}],
        samples: Array.from({length: option.sampleCount},(_,i)=>({id:'sample-'+(i+1),file:'images/'+(i+1)+'.jpg',
          annotation:'labels/'+(i+1)+'.json',scene:'日间',split:'test'})),
      };
      if(path === '/runtime-bindings/' + option.bindingIds[0] + '/ood-samples') return {
        bindingId:option.bindingIds[0],bindingSha256:'b'.repeat(64),items:[{sampleId:'sample-1',metadata:{source_dataset:'day'},groundTruth:[]}],
      };
      if (path === '/runtime-bindings/' + option.bindingIds[0]) {
        return { bindingId: option.bindingIds[0], projectId: project.id, modelVersionId: versionId(project),
          adapterVersionId: adapterId(project), provenance: { annotationFormat: 'COCO Detection' },
          datasetVersionId: option.datasetVersionId, sampleCount: option.sampleCount, reuseAllowed: true, readiness: { valid: true },
          modelName: project.model, modelVersionLabel: 'v1.0', bindingSha256: 'b'.repeat(64) };
      }
    }
    if (path === prefix + '/drafts' && method === 'POST') {
      createdDrafts.push(body);
      const created = { ...structuredClone(drafts.get(draftId(project))), ...body, draftId: draftId(project) + '-execution',
        project: project.id, revision: 1, dataset: null };
      drafts.set(created.draftId, created);
      return created;
    }
    if (path === '/drafts/' + draftId(project) + '-execution' && drafts.has(draftId(project) + '-execution')) return drafts.get(draftId(project) + '-execution');
    if (path === '/drafts/' + draftId(project) + '-execution/input-checks/latest') return { notFound: true };
    const draftPath = '/drafts/' + draftId(project);
    const draft = drafts.get(draftId(project));
    if (path === draftPath && method === 'PATCH') {
      assert.equal(body.expectedRevision, draft.revision);
      changes.push({ project: project.id, patch: body });
      const { expectedRevision, ...values } = body;
      Object.assign(draft, values, { revision: expectedRevision + 1 });
      return draft;
    }
    if (path === draftPath + '/input-checks/latest') return { notFound: true };
    if (path === draftPath + '/input-checks' && method === 'POST') {
      assert.equal(body.expectedRevision, draft.revision);
      return { revision: draft.revision, valid: inputValid, facts: { sampleCount: draft.dataset.scope==='range'?draft.dataset.end-draft.dataset.start+1:6 },
        errors: inputValid ? [] : [{ message: '请核对类别映射', field: 'dataset.mapping', step: 3 }] };
    }
    if(path === draftPath + '/preflight' && method === 'POST') {
      assert.equal(body.expectedRevision,draft.revision);
      assert.equal(draft.caseConfigs[code].fields.iou,.65);
      return { valid: true, fingerprint:'b'.repeat(64), plan:{unitCount:1,sampleCount:3,units:[{repeat:1}]}, errors:[] };
    }
  }
  unhandled.push(method + ' ' + path);
  return { notFound: true };
}

if (output) await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true });
const page = await browser.newPage({ viewport: { width: 1650, height: 850 } });
page.setDefaultTimeout(30_000);
const browserErrors = [];
page.on('pageerror', error => browserErrors.push(error.message));
await page.route('**/api/v1/**', async route => {
  const request = route.request();
  const path = new URL(request.url()).pathname.slice('/api/v1'.length);
  if(sceneMode&&(path==='/runs/'+sensorRun.runId||path.startsWith('/runs/'+sensorRun.runId+'/')||
      path==='/projects/'+projects[0].id+'/carla-jobs'||path.startsWith('/carla-jobs/scene-job/')))return serveDiagnosis(route,path);
  if (path.endsWith('/stream') || path.endsWith('/video')) {
    carlaMedia.push(new URL(request.url()).pathname + new URL(request.url()).search);
    if (path.endsWith('/front/stream') || (failMain && path.endsWith('/preview/stream'))) return route.fulfill({status:410});
    const media = path.endsWith('/stream') ? 'before.png' : 'demo.webm';
    return route.fulfill({path:join(process.cwd(),'public/prototypes/assets/03-execution/simulation-media',media)});
  }
  const {fixtureStatus,...result} = response(path, request.method(), request.postDataJSON());
  await route.fulfill({ status: fixtureStatus ?? (result.notFound ? 404 : 200), json: result });
});

const frame = page.frameLocator('iframe.prototype-document');
const button = name => frame.getByRole('button', { name, exact: true });
const nav = frame.getByRole('navigation', { name: '测试配置步骤' });
const summary = frame.locator('.dataset-aside');
const heading = name => frame.getByRole('heading', { name, exact: true });
const runLink = frame.getByRole('link', { name: '查看该运行的数据与配置 ↗', exact: true });
const simulationCard = frame.getByRole('group', { name: '测试方式', exact: true })
  .getByRole('button', { name: /仿真测试/ });

async function open(path, values) {
  await page.goto(base + path + '?' + new URLSearchParams(values), { waitUntil: 'domcontentloaded', timeout: 60_000 });
}

async function openDraft(project) {
  await open('/testing', { project: project.id, role: 'lead', step: '3', task: draftId(project) });
  await heading('选择数据集版本').waitFor();
  assert.deepEqual(await nav.locator('button b').allTextContents(), ['执行方式与模型', '数据与标注', '参数与判定', '检查并启动']);
  assert.equal(await nav.locator('[aria-current="step"]').innerText(), '2\n数据与标注');
  assert.equal(await frame.locator('[data-draft-context]').getAttribute('data-draft-context'), draftId(project));
  assert.match(await frame.locator('.flow-config-meta').innerText(), new RegExp(project.name));
  await summary.getByText(caseName, { exact: false }).waitFor();
}

try {
  await openDraft(projects[0]);
  await frame.getByText('images · 1,3,640,640 · NCHW / RGB', { exact: true }).waitFor();
  await frame.getByText('COCO Detection', { exact: true }).waitFor();
  await frame.getByText('images/1.jpg', { exact:true }).waitFor();
  await runLink.waitFor();
  assert.match(await summary.innerText(), /80 \/ 80 条样本/);
  if (output) await page.screenshot({ path: join(output, 'dataset-desktop.png') });
  if(output){
    await heading('样本范围与标注').scrollIntoViewIfNeeded();
    await page.screenshot({path:join(output,'dataset-samples.png')});
  }

  await nav.locator('[data-flow-step="1"]').click();
  await simulationCard.waitFor();
  assert.equal(await simulationCard.isDisabled(), true);
  assert.match(await simulationCard.innerText(), /仅适用数据集测试/);
  assert.equal(await frame.locator('.flow-mode-grid a[href*="view=carla"]').count(), 0);
  assert.equal(await frame.getByRole('radio',{name:/道路目标检测模型/}).isChecked(),true);
  if(output){
    await heading('被测模型与契约').scrollIntoViewIfNeeded();
    await page.screenshot({path:join(output,'dataset-model.png')});
  }

  await nav.locator('[data-flow-step="4"]').click();
  await heading('确认用例参数与判定').waitFor();
  await nav.locator('[data-flow-step="3"]').click();
  await page.waitForURL(url => url.searchParams.get('step') === '3');
  assert.equal(await button('选择 白天样本 v1').getAttribute('aria-pressed'), 'true');

  await button('选择 雨天样本 v2').click();
  assert.equal(await button('选择 雨天样本 v2').getAttribute('aria-pressed'), 'true');
  await frame.locator('#mainflowScope:not(:disabled)').selectOption('range');
  await frame.getByLabel('起始序号', {exact:true}).fill('2');
  await frame.getByLabel('结束序号', {exact:true}).fill('4');
  assert.equal(await frame.locator('#mainflowSamplePreview tbody tr').count(),3);
  const mapping = frame.getByLabel('我已核对类别映射', { exact: true });
  assert.equal(await mapping.isChecked(), false);
  await button('检查当前输入').click();
  await summary.getByText('待处理', { exact: true }).waitFor();
  await frame.locator('#mainflowCheckResult').getByText('请核对类别映射').waitFor();

  inputValid = true;
  await mapping.check();
  await button('检查当前输入').click();
  await summary.getByText('检查通过', { exact: true }).waitFor();
  assert.equal(changes.at(-1).project, projects[0].id);
  assert.equal(changes.at(-1).patch.dataset.id, datasetId(projects[0], 2));
  assert.equal(changes.at(-1).patch.dataset.mappingConfirmed, true);
  assert.equal(changes.at(-2).patch.dataset.scope,'range');

  await frame.getByLabel('数据类别 1', { exact: true }).fill('2');
  await summary.getByText('待检查', { exact: true }).waitFor();
  assert.equal(await mapping.isChecked(), false);
  await button('保存草稿').click();
  await frame.getByText('草稿已保存 · 修订 6', { exact: true }).waitFor();
  assert.equal(changes.at(-1).patch.dataset.mapping['1'], '2');
  await nav.locator('[data-flow-step="4"]').click();
  await button('配置参数').click();
  await frame.getByLabel('Precision/Recall匹配IoU',{exact:true}).fill('.65');
  await button('保存参数').click();
  await button('查看 / 修改参数').waitFor();
  if(output)await page.screenshot({path:join(output,'dataset-parameters.png')});
  await nav.locator('[data-flow-step="5"]').click();
  await heading('最终生效判定规则').waitFor();
  await heading('展开的执行单元').waitFor();
  if(output)await page.screenshot({path:join(output,'dataset-plan.png')});
  assert.equal(await button('开始测试').isDisabled(),true);
  await button('执行预检查').click();
  await frame.getByText('服务器启动前检查通过。可以开始测试。',{exact:true}).waitFor();
  assert.equal(await button('开始测试').isEnabled(),true);
  await runLink.click();
  // Gateway runs open on the real run page; its configuration snapshot lists the frozen dataset version.
  await frame.locator('#realRunConfig[open]').getByText(datasetId(projects[0], 1), { exact: true }).waitFor();
  console.log('PASS cross-project dataset page, step navigation, selection, draft, server checks and frozen snapshot');

  await page.setViewportSize({ width: 390, height: 844 });
  await openDraft(projects[1]);
  assert.match(await summary.innerText(), /场站检测模型[\s\S]*场站样本[\s\S]*4 \/ 4 条样本/);
  assert.equal(await button('保存草稿').isDisabled(), true);
  assert.equal(await button('选择 场站样本 v1').isDisabled(), true);
  assert.equal(await frame.locator('.dataset-register').count(), 0);
  assert.equal(await runLink.count(), 0);
  assert.equal(await frame.locator('html').evaluate(el => el.scrollWidth <= el.clientWidth + 1), true);
  if (output) await page.screenshot({ path: join(output, 'dataset-mobile.png') });
  console.log('PASS second project uses its own model and data with read-only and mobile layouts');

  await openDraft(projects[2]);
  await heading('暂无符合当前契约的数据版本').waitFor();
  assert.equal(await button('检查当前输入').isDisabled(), true);
  assert.match(await frame.locator('.dataset-register').getAttribute('href'), /project=fixture-empty/);
  assert.equal(await runLink.count(), 0);
  console.log('PASS empty dataset state with project-scoped registration link');

  await page.setViewportSize({ width: 1650, height: 850 });
  await open('/projects', { project: projects[2].id, view: 'cases' });
  const caseRow = id => frame.locator(`[data-project-case="${id}"]`);
  await caseRow(code).waitFor();
  for (const id of projectCases) {
    const expected = id === 'TC-SAFE-01' ? /^仿真$/ : id === 'TC-SEN-01' ? /^数据集\s*仿真$/ : /^数据集$/;
    assert.match(await caseRow(id).locator('.setup-tags').innerText(), expected, id);
  }
  const modes = await frame.locator('html').evaluate((element, ids) =>
    ids.map(id => element.ownerDocument.defaultView.RegGaugeTesting.applicableModes(id)), catalog.map(row => row.id));
  assert.equal(catalog.filter(row => row.modes.length === 1 && row.modes[0] === 'dataset').length, 20);
  for (const [index, { id, modes: catalogModes }] of catalog.entries()) {
    assert.deepEqual(modes[index], robustnessIds.includes(id) ? ['dataset'] : Array.from(catalogModes), id);
  }
  await caseRow(code).locator('[data-execute-case]').click();
  await simulationCard.waitFor();
  // The project already has an unsubmitted draft for this case, so it is reopened instead of creating another.
  assert.equal(createdDrafts.length, 0);
  const executionURL = new URL(await frame.locator('html').evaluate(element => element.ownerDocument.location.href));
  assert.equal(executionURL.searchParams.get('task'), draftId(projects[2]));
  assert.equal(await nav.locator('[aria-current="step"]').innerText(), '1\n执行方式与模型');
  assert.equal(await simulationCard.isDisabled(), true);
  console.log('PASS executing a project case opens the configuration wizard at execution mode and model');

  const project = projects[0].id;
  for (const id of robustnessIds) {
    await open('/testing', { project, case: id, view: 'robustness' });
    await simulationCard.waitFor();
    assert.equal(await simulationCard.isDisabled(), true, id);
    assert.match(await simulationCard.innerText(), /仅支持数据集测试/);
  }
  await nav.locator('[data-suite-go="2"]').click();
  // The sensor blackout branch is a separate suite kind and is never offered inside an image robustness run.
  await frame.locator('[data-rob-case-choice="TC-ROB-03"]').waitFor();
  assert.equal(await frame.locator('[data-rob-case-choice="TC-SEN-01"]').count(), 0);
  await nav.locator('[data-suite-go="3"]').click();
  await frame.locator('#robDatasetRows button').first().click();
  await frame.locator('#robSamplePreview').getByText('images/1.jpg',{exact:true}).waitFor();
  await heading('类别映射').waitFor();

  await open('/projects',{project,view:'cases'});
  await caseRow('TC-SEN-01').locator('[data-execute-case]').click();
  await heading('相机黑屏故障测试 · 数据集测试').waitFor();
  assert.equal(await simulationCard.isDisabled(), false);
  await nav.locator('[data-suite-go="2"]').click();
  assert.equal(await frame.locator('#robustnessCaseSelection tbody tr').count(), 1);
  await nav.locator('[data-suite-go="3"]').click();
  await frame.locator('#robDatasetRows button').first().click();
  await frame.locator('#robCheckInput:not(:disabled)').click();
  await frame.locator('#robInputState').getByText('检查通过', { exact: true }).waitFor();
  await nav.locator('[data-suite-go="4"]').click();
  await frame.locator('#robSensorCoverage').getByText(/未评价真实传感器故障/).waitFor();
  await frame.locator('#robustnessEditParameters').click();
  assert.deepEqual(await frame.locator('[name="robustnessSeverity"]').evaluateAll(inputs => inputs.map(input => input.value + (input.checked ? '*' : ''))),
    ['1', '2', '3', '4', '5*']);
  assert.match(await frame.locator('#robustnessConditions').textContent(), /L5 平台参数 · 信号增益 0（全黑）/);
  await frame.locator('#robustnessApplyParameters').click();
  await nav.locator('[data-suite-go="5"]').click();
  await frame.locator('#robustnessScope').check();
  await frame.locator('#preflight').click();
  await frame.locator('#robustnessStatus').getByText('✓ 服务器预检查通过，可以开始测试。').waitFor();
  assert.deepEqual({ ...suiteChecks.at(-1), requestId: undefined, bindingId: undefined, expectedBindingSha256: undefined, name: undefined },
    { kind: 'sensor-blackout-dataset', caseIds: ['TC-SEN-01'], severity: 5, seed: 0, iouThreshold: 0.5, confirmScope: true,
      requestId: undefined, bindingId: undefined, expectedBindingSha256: undefined, name: undefined });
  assert.match(await frame.locator('#robustnessPlanInput').innerText(), /扰动 L5[\s\S]*信号增益 0（全黑）/);
  console.log('PASS TC-SEN-01 dataset execution uses the static blackout suite with its own levels and coverage note');
  await nav.locator('[data-suite-go="1"]').click();
  await simulationCard.click();
  await button('切换方式').click();
  await nav.getByText('仿真场景准备',{exact:true}).click();
  await frame.locator('#checkSceneInput').click();
  await nav.getByText('参数与判定',{exact:true}).click();
  await frame.locator('[data-edit-case="TC-SEN-01"]').click();
  await frame.locator('#saveCaseParameters').click();
  await nav.getByText('检查并启动',{exact:true}).click();
  carlaModes=[];
  await frame.locator('#simPreflight').click();
  await frame.locator('#blackoutStatus').getByText(/未开放相机黑屏场景/).waitFor();
  assert.equal(await frame.locator('#startSimulation').isDisabled(),true);
  assert.equal(carlaStarts.length,0);
  carlaModes=['perturb','compare'];
  await frame.locator('#simPreflight').click();
  await frame.locator('#startSimulation:not(:disabled)').waitFor();
  await frame.locator('#blackoutMode').selectOption('perturb');
  await frame.locator('#startSimulation').click();
  await heading('相机黑屏故障测试 · 仿真测试').waitFor();
  await frame.locator('#executionPanel .execution-preview').waitFor();
  const carlaUnits = frame.locator('#carlaUnits');
  const completedUnits = frame.locator('#carlaCompleted');
  const baselineRow = carlaUnits.locator('[data-carla-unit="baseline"]');
  const perturbRow = carlaUnits.locator('[data-carla-unit="perturb"]');
  const combined = frame.locator('#carlaLive-composite');
  await combined.waitFor();
  await combined.evaluate(el => el.decode());
  await frame.locator('#carlaLiveState').getByText('实时',{exact:true}).waitFor();
  assert.equal(await frame.locator('#carlaLive-front,#carlaLive-observer,[data-carla-shot="front"]').count(),0);
  assert.equal(await frame.locator('#carlaLivePanel .ep-stage').count(),1);
  assert.equal(await frame.locator('#carlaFlag-composite').innerText(),'前视已黑屏');
  assert.equal(carlaMedia.some(url=>url.includes('/front/stream')),false);
  await frame.locator('[data-carla-shot="composite"]').click();
  await frame.locator('#carlaShotStatus').getByText(/已保存合成画面/).waitFor();
  assert.equal(capture.channel,'composite');
  assert.equal(capture.expectedPhase,'perturb');
  assert.equal(await carlaUnits.locator('tr').count(), 1);
  assert.match(await perturbRow.innerText(), /U1 · 相机黑屏扰动/);
  assert.equal(await completedUnits.innerText(), '0 / 1 已完成');
  composite = false;
  previewPhase = 'baseline';
  console.log('PASS new layout opens only the combined stream and captures the advertised channel');
  assert.deepEqual(carlaStarts,[{caseId:'brake_camera_blackout',mode:'perturb'}]);
  carlaStarts.length=0;carlaModes=['compare','perturb','baseline'];
  console.log('PASS project sensor wizard handles unavailable CARLA and starts supported blackout mode');
  await open('/testing',{project,case:'TC-OOD-01',view:'ood'});
  await frame.getByRole('radio',{name:/道路目标检测模型/}).check();
  await nav.locator('[data-suite-go="2"]').click();
  await heading('从模型契约继承 · 只读').waitFor();
  await frame.getByText('sample-1',{exact:true}).waitFor();
  await nav.locator('[data-suite-go="4"]').click();
  await heading('确认执行计划').waitFor();
  await open('/testing',{project,case:'TC-OOD-01',view:'ood',plan:'fixture-frozen-plan'});
  await heading('展开的执行单元').waitFor();
  assert.equal(await frame.locator('#oodGroups tbody tr').count(),2);
  assert.equal(await button('开始测试').isDisabled(),true);
  await open('/testing', { project, task: legacyId, step: '1' });
  await simulationCard.waitFor();
  assert.equal(await simulationCard.isDisabled(), true);
  await button('下一步 →').click();
  await nav.locator('[aria-current="step"]').getByText('选择测试用例').waitFor();
  await expectPatched(2);
  assert.deepEqual(Object.keys(legacyPatches.at(-1)).sort(), ['adapter', 'executionMode', 'expectedRevision', 'model', 'name', 'step']);
  assert.equal(await frame.getByText('草稿保存失败', { exact: false }).count(), 0);
  console.log('PASS a live draft without a dedicated server flow saves accepted fields to the gateway and advances');

  // Gateway drafts can hold null dataset/simulation objects, for example after choosing simulation before filling it in.
  const nullDraftId = 'fixture-road-null-simulation';
  drafts.set(nullDraftId, { ...structuredClone(drafts.get(legacyId)), draftId: nullDraftId, name: '相机黑屏故障测试 · 仿真测试',
    selected: ['TC-SEN-01'], executionMode: 'simulation', dataset: null, simulation: null, step: 1 });
  const errorsBefore = browserErrors.length;
  await frame.locator('html').evaluate((element, id) => element.ownerDocument.defaultView.localStorage.setItem('guiheng.caseLockedDrafts', JSON.stringify([id])), nullDraftId);
  await open('/testing', { project, task: nullDraftId, step: '1' });
  await simulationCard.waitFor();
  assert.deepEqual(await nav.locator('button b').allTextContents(), ['执行方式与模型', '仿真场景准备', '参数与判定', '检查并启动']);
  assert.equal(await simulationCard.getAttribute('aria-pressed'), 'true');
  assert.deepEqual(browserErrors.slice(errorsBefore), []);
  assert.deepEqual(await frame.locator('html').evaluate((element, id) => element.ownerDocument.defaultView.RegGaugeLive.choices
    .find(choice => choice.modelVersion === id).config.mapping, versionId(projects[0])), { 0: 'car' });
  const datasetCard = frame.getByRole('group', { name: '测试方式', exact: true }).getByRole('button', { name: /数据集测试/ });
  assert.equal(await datasetCard.isDisabled(), false);
  assert.equal(await frame.locator('[data-draft-context]').count(), 0);
  // The auto-generated name follows the chosen mode, so the run header reads 仿真测试.
  await datasetCard.click();
  await button('切换方式').click();
  assert.equal(await frame.locator('#flowName').inputValue(), '相机黑屏故障测试 · 数据集测试');
  await simulationCard.click();
  await button('切换方式').click();
  assert.equal(await frame.locator('#flowName').inputValue(), '相机黑屏故障测试 · 仿真测试');
  await button('下一步 →').click();
  await nav.locator('[aria-current="step"]').getByText('仿真场景准备').waitFor();
  await frame.locator('#checkInput').click();
  await frame.locator('#checkInput').getByText('重新检查').waitFor();
  await frame.getByRole('button', { name: /^下一步/ }).click();
  await frame.locator('[data-edit-case="TC-SEN-01"]').click();
  await frame.locator('#saveCaseParameters').click();
  await frame.getByRole('button', { name: /^下一步/ }).click();
  await heading('确认执行计划').waitFor();
  await frame.locator('#preflight').click();
  await frame.locator('#startTest:not(:disabled)').waitFor();
  assert.equal(await frame.locator('#blackoutMode').inputValue(),'compare');
  await frame.locator('#startTest').click();
  const jobBase='/api/v1/carla-jobs/fixture-carla-job';
  await combined.waitFor();
  await frame.locator('#carlaLiveState').getByText('实时',{exact:true}).waitFor();
  assert.equal(await frame.locator('#carlaLivePanel img').count(),1);
  assert.equal(await frame.locator('#carlaLive-front,[data-carla-shot="front"]').count(),0);
  assert.ok(await combined.evaluate(el => el.clientWidth > 0.98 * el.closest('.case-cameras').clientWidth));
  assert.equal(await frame.locator('#carlaFrame').innerText(),'115');
  assert.match(await frame.locator('#carlaTelemetry').innerText(),/本车速度/);
  await frame.locator('[data-carla-shot="observer"]').click();
  await frame.locator('#carlaShotStatus').getByText(/已保存外部视角/).waitFor();
  assert.equal(capture.channel,'observer');
  assert.equal(capture.expectedPhase,'baseline');
  assert.deepEqual(carlaStarts,[{caseId:'brake_camera_blackout',mode:'compare'}]);
  const blackoutURL=new URL(await frame.locator('html').evaluate(el=>el.ownerDocument.location.href));
  assert.equal(blackoutURL.searchParams.get('simulationJob'),'fixture-carla-job');
  assert.equal(blackoutURL.searchParams.get('case'),'TC-SEN-01');
  assert.equal(blackoutURL.searchParams.get('view'),'run');
  assert.equal(await frame.locator('#carlaStart,#carlaMode,.carla-testing').count(),0);
  await button('查看配置快照').click();
  await frame.locator('#caseSnapshot').getByText('fixture-carla-job',{exact:true}).waitFor();
  await frame.locator('#caseClose').click();
  assert.equal(await completedUnits.innerText(), '0 / 2 已完成');
  assert.match(await baselineRow.innerText(), /第 115 帧/);
  assert.equal(await baselineRow.locator('progress').getAttribute('value'), null);
  assert.equal(await perturbRow.locator('.flow-pill').innerText(), '待执行');
  assert.equal(await frame.locator('#carlaProgress .workspace-phases li').count(), 6);
  assert.equal(await frame.locator('#carlaProgress .workspace-phases .current strong').innerText(), '模型推理');
  await frame.locator('[data-carla-stage="1"]').click();
  await frame.locator('#carlaStageDialog').getByText('基准与扰动生成 · 阶段详情').waitFor();
  await frame.locator('#carlaStageClose').click();
  await button('暂停画面').click();
  assert.equal(await combined.getAttribute('src'),null);
  await button('继续画面').click();
  assert.equal(blackoutURL.searchParams.get('demoRun'),null);
  await frame.locator('#carlaLiveState').getByText('实时',{exact:true}).waitFor();
  await combined.evaluate(el => el.decode());
  assert.equal(await combined.getAttribute('src'),jobBase+'/preview/stream');
  const mainRequests = () => carlaMedia.filter(url => url.endsWith('/preview/stream')).length;
  const beforeDrop = mainRequests();
  failMain = true;
  const dropped = page.waitForResponse(r => r.url().endsWith('/preview/stream') && r.status() === 410);
  await combined.dispatchEvent('error');
  await frame.locator('#carlaLiveNote-composite').getByText(/正在重连/).waitFor();
  await dropped;
  failMain = false;
  await frame.locator('#carlaLiveState').getByText('实时',{exact:true}).waitFor();
  assert.ok(mainRequests() >= beforeDrop + 2);
  previewPhase='perturb';
  await frame.locator('#carlaFlag-composite').getByText('前视已黑屏').waitFor();
  assert.equal(carlaMedia.some(url => url.includes('/front/stream')),false);
  console.log('PASS legacy metadata uses only the full-width main stream across pause, reconnect and phase change');
  await perturbRow.getByText('第 1286 帧',{exact:true}).waitFor();
  assert.equal(await completedUnits.innerText(), '1 / 2 已完成');
  assert.equal(await baselineRow.locator('.flow-pill').innerText(), '已完成');
  assert.equal(await perturbRow.locator('.flow-pill').innerText(), '处理中');
  assert.equal(await baselineRow.locator('button:visible').count(), 0);
  console.log('PASS active process tracks the baseline and blackout rounds without assuming a total number of frames');
  carlaStage='collecting';
  await button('查看结果概览 →').waitFor();
  assert.equal(await frame.locator('#carlaTab-process').getAttribute('aria-selected'), 'true');
  await perturbRow.getByText('等待录像归档').waitFor();
  await frame.locator('#carlaLiveMeta').getByText(/正在收集本次指标和录像/).waitFor();
  assert.equal(await frame.locator('#carlaProgress .workspace-phases .current strong').innerText(), '指标计算');
  await frame.locator('[data-carla-view="replay"]:not(:disabled)').click();
  await frame.locator('#carlaVideoStatus').getByText(/正在等待本次录像归档/).waitFor();
  carlaStage='ready';
  const video=frame.locator('#carlaVideo');
  await video.waitFor();
  for(const mode of ['baseline','perturb']){
    await frame.locator('#carlaRound').selectOption(mode);
    assert.equal(await video.getAttribute('src'),jobBase+'/video?run='+mode);
    await video.evaluate(async el=>{el.muted=true;await el.play();el.pause();});
    assert(carlaMedia.includes(jobBase+'/video?run='+mode));
  }
  await frame.locator('#carlaTab-process').click();
  assert.equal(await completedUnits.innerText(), '2 / 2 已完成');
  assert.equal(await frame.locator('#carlaProgress .workspace-phases .done').count(),6);
  assert.equal(await frame.locator('#carlaLivePanel').isVisible(),false);
  assert.match(await baselineRow.innerText(),/已记录 664 帧/);
  assert.match(await perturbRow.innerText(),/路线未完成.*51.29%/);
  assert.equal(await perturbRow.locator('.flow-pill').innerText(),'已完成');
  await frame.locator('#carlaProgress summary').click();
  await frame.locator('#carlaIdentifiers').getByText('carla-test-id').waitFor();
  await frame.locator('#carlaProgress summary').click();
  for (const [row,mode] of [[baselineRow,'baseline'], [perturbRow,'perturb']]) {
    await row.locator('button').click();
    await video.waitFor();
    assert.equal(await video.getAttribute('src'),jobBase+'/video?run='+mode);
    assert.equal(await frame.locator('#carlaRound').inputValue(),mode);
    await frame.locator('#carlaTab-process').click();
  }
  await button('查看结果概览 →').click();
  await frame.locator('#carlaRunCompare').waitFor();
  console.log('PASS finished process, per-round replays, route failure, run records and overview');
  await frame.getByRole('link',{name:'历史运行 / 结果对比'}).click();
  await button('查看回放').click();
  await frame.locator('#carlaVideo').waitFor();
  assert.equal(await frame.locator('#carlaVideo').getAttribute('src'),jobBase+'/video?run=baseline');
  assert.equal(carlaStarts.length,1);
  console.log('PASS archived job reopened independently without re-submitting');
  for (const state of ['ready','failed','cancelled']) {
    carlaStage=state;
    await open('/testing', {project,case:'TC-SEN-01',simulationJob:'fixture-carla-job',view:'run'});
    await frame.locator('#carlaProgress').waitFor();
    await completedUnits.getByText(state==='ready' ? '2 / 2 已完成' : '0 / 2 已完成').waitFor();
    if (state==='ready') await perturbRow.locator('button').waitFor();
    assert.equal(await carlaUnits.locator('button:visible').count(),state==='ready' ? 2 : 0);
    assert.equal(await frame.locator('#carlaProgress .workspace-phases .done').count(),state==='ready' ? 6 : 0);
    if (state==='failed') assert.match(await frame.locator('#carlaLiveMeta').innerText(),/CARLA_EXECUTION_FAILED/);
  }
  carlaStage='ready';
  assert.equal(carlaStarts.length,1);
  console.log('PASS refresh restores this task, failed and cancelled runs have no false completions');
  carlaRequests.length=0;
  drafts.delete(nullDraftId);
  console.log('PASS a live draft with null simulation and dataset settings still opens the wizard');
  console.log('PASS all 50 catalog modes, project case picker and dataset-only configuration variants');

  await open('/testing',{project,case:'TC-SEN-01',view:'carla'});
  await frame.locator('[data-project-case="TC-SEN-01"]').waitFor();
  assert.equal(await frame.locator('#carlaStart,.carla-testing').count(),0);
  assert.equal(carlaStarts.length,1);
  console.log('PASS removed standalone route returns to cases without a new submission');

  const diagnosis={project,role:'lead',view:'run',panel:'diagnosis',run:sensorRun.runId};
  const grid=frame.locator('.dsm-sample-grid');
  const diagnosticCard=grid.locator('[data-real-sample="coco:1"]');
  const cover=diagnosticCard.locator('img[data-scene-cover][src]');
  const sampleModal=frame.locator('#realSampleDialog[open]');
  const sceneModal=frame.locator('#realSceneDialog[open]');
  const sidebar=frame.locator('.dsm-current');
  const decodeImage=img=>img.evaluate(el=>el.decode());
  const closeModal=modal=>modal.locator('[data-real-close]').first().click();
  sceneMode='ready';
  await open('/testing',diagnosis);
  await decodeImage(cover);
  assert.equal(await frame.locator('#realSceneJob, #realKind option[value=scene], .dsm-inspection .dsm-section-title select').count(),0);
  assert.equal(await grid.locator('.dsm-sample-card').count(),1);
  assert.equal(await grid.locator('svg,[data-scene-id]').count(),0);
  assert.match(await cover.getAttribute('data-still'),/scene-job\/keyframes\/baseline1\/image/);
  assert.match(await frame.locator('.dsm-sample-summary').innerText(),/U1 · 1 \/ 1 条诊断样本/);
  assert.match(await sidebar.innerText(),/模板 KB-fixture/);
  assert.deepEqual(await sidebar.locator('.dsm-metrics strong').allTextContents(),['0.800 比例（0—1）','0%']);
  assert.match(await diagnosticCard.innerText(),/正确检测/);
  assert.match(await diagnosticCard.innerText(),/日间 · road-1 · 真值 车辆 \/ 预测 车辆/);
  assert.match(await diagnosticCard.innerText(),/0001.png/);
  await diagnosticCard.click();
  await decodeImage(sampleModal.locator('img[src]'));
  assert.match(await sampleModal.locator('img').getAttribute('data-still'),new RegExp('0'.repeat(64)));
  assert.equal(await sampleModal.locator('svg rect').count(),2);
  await sampleModal.locator('#realShowPred').uncheck();
  assert.equal(await sampleModal.locator('.real-pred-box').isVisible(),false);
  await sampleModal.locator('#realShowPred').check();
  await sampleModal.locator('[data-scene-id="baseline0"]').click();
  assert.ok(scenePaths.indexOf('/carla-jobs/scene-job/keyframes/baseline1/image')<scenePaths.indexOf('/carla-jobs/scene-job/live-keyframes'));
  await decodeImage(sceneModal.locator('img[src]'));
  assert.match(await sceneModal.innerText(),/1 \/ 3 张截图/);
  await sceneModal.getByText('下一张').click();
  assert.match(await frame.locator('#realSceneTitle').innerText(),/middle/);
  await sceneModal.getByText('下一张').click();
  await decodeImage(sceneModal.locator('img[src]'));
  assert.equal(scenePaths.filter(p=>p.endsWith('/baseline0/image')).length,2);
  assert.equal(scenePaths.filter(p=>p.endsWith('/baseline2/image')).length,2);
  await closeModal(sceneModal);
  await closeModal(sampleModal);
  await frame.locator('#realUnit').selectOption(sensorLevels[4].condition_id);
  await decodeImage(cover);
  assert.match(await cover.getAttribute('data-still'),/perturb1\/image/);
  assert.deepEqual(await sidebar.locator('.dsm-metrics strong').allTextContents(),['0.600 比例（0—1）','-25%']);
  assert.match(await sidebar.innerText(),/与本用例干净基准配对/);
  assert.match(await diagnosticCard.innerText(),/漏检/);
  assert.match(await diagnosticCard.innerText(),/真值 车辆 \/ 预测 背景/);
  await frame.locator('#realKind').selectOption('FN');
  await diagnosticCard.click();
  await decodeImage(sampleModal.locator('img[src]'));
  assert.match(await sampleModal.locator('img').getAttribute('data-still'),new RegExp('8'.repeat(64)));
  await sampleModal.locator('[data-scene-id="perturb0"]').click();
  assert.match(await sceneModal.innerText(),/1 \/ 4 张截图/);
  for(let i=0;i<3;i++)await sceneModal.getByText('下一张').click();
  await decodeImage(sceneModal.locator('img[src]'));
  assert.match(await sceneModal.innerText(),/扰动轮.*172.*前视已黑屏/);
  await closeModal(sceneModal);
  await closeModal(sampleModal);
  await frame.locator('#realSearch').fill('0001.png');
  assert.equal(await diagnosticCard.count(),1);
  await frame.locator('#realSearch').fill('172');
  assert.equal(await diagnosticCard.count(),0);
  await frame.locator('.dsm-filter [data-real-reset]').first().click();
  assert.equal(await diagnosticCard.count(),1);
  assert.equal(scenePaths.filter(p=>p.endsWith('/baseline1/image')).length,1);
  assert.ok(!scenePaths.some(p=>p.includes('foreign')||p.includes('wrong')||p.includes('older')));
  console.log('PASS blackout sample cards show unit metrics, phase-specific illustrations, actual annotated inputs and separate CARLA references');
  sceneMode='multi';
  await open('/testing',diagnosis);
  await decodeImage(cover);
  assert.equal(await grid.locator('[data-real-sample]').count(),8);
  assert.equal(await grid.evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),4);
  assert.equal(await grid.locator('img[data-scene-cover]').count(),8);
  assert.match(await sidebar.locator('.dsm-count').innerText(),/8 条样本/);
  await frame.locator('#realClass').selectOption('cyclist');
  assert.equal(await grid.locator('[data-real-sample]').count(),2);
  await grid.locator('[data-real-sample="coco:4"]').click();
  await sampleModal.locator('[data-real-step="1"]').click();
  assert.match(await frame.locator('#realSampleTitle').innerText(),/coco:8 · 类别混淆/);
  await closeModal(sampleModal);
  await frame.locator('.dsm-filter [data-real-reset]').first().click();
  await frame.locator('#realKind').selectOption('CONFUSION');
  assert.equal(await grid.locator('[data-real-sample]').count(),2);
  await frame.locator('#realSearch').fill('road-4');
  assert.match(await grid.innerText(),/夜间 · road-4 · 真值 行人 \/ 预测 骑行者/);
  await frame.locator('#realErrorDetails summary').click();
  await frame.locator('[data-real-cell="background|car"]').click();
  assert.match(await frame.locator('.dsm-sample-summary').innerText(),/2 \/ 8 条诊断样本/);
  assert.match(await grid.innerText(),/误检.*[\s\S]*真值 背景 \/ 预测 车辆/);
  await frame.locator('.dsm-filter [data-real-reset]').first().click();
  assert.equal(await grid.locator('[data-real-sample]').count(),8);
  console.log('PASS multi-sample grid, diagnosis filters, scene search and error matrix use sample records only');
  sceneMode='empty';
  await open('/testing',diagnosis);
  await frame.locator('.scene-notice').filter({hasText:'暂无'}).waitFor();
  await decodeImage(diagnosticCard.locator('img[src]'));
  assert.equal(await cover.count(),0);
  sceneMode='failed';
  await frame.locator('[data-scene-retry]').click();
  await frame.locator('.scene-notice').filter({hasText:'读取失败'}).waitFor();
  sceneMode='bad-cover';
  await frame.locator('[data-scene-retry]').click();
  await frame.locator('.scene-notice').filter({hasText:'示意图加载失败'}).waitFor();
  await decodeImage(diagnosticCard.locator('img[src]'));
  assert.match(await diagnosticCard.locator('img').getAttribute('data-still'),/diagnostic-samples/);
  sceneMode='ready';
  await frame.locator('[data-scene-retry]').click();
  await decodeImage(cover);
  assert.equal(await grid.locator('[data-real-sample]').count(),1);
  sceneMode='';
  console.log('PASS no cross-project/case screenshots, empty history, unavailable keyframes and retry preserve dataset diagnosis');


  await open('/projects',{project:oodProject.id,view:'cases'});
  await frame.locator('[data-project-case="TC-OOD-01"]').getByText('待契约校验',{exact:true}).waitFor();
  await frame.locator('[data-case-check="TC-OOD-01"]').click();
  await heading('契约校验').waitFor();
  const revisionsSelect=frame.locator('#revisionSelect');
  const runtimeSelect=frame.locator('#contractRuntimeBinding');
  const useBinding=button('用于用例执行');
  assert.equal(await revisionsSelect.inputValue(),revisions[1].id);
  assert.equal(await runtimeSelect.inputValue(),goodBinding.bindingId);
  assert.equal(await useBinding.isDisabled(),true);
  const checkTitles=()=>frame.locator('.check-list .check-item strong').allTextContents();
  assert.deepEqual(await checkTitles(),['配置与身份声明','环境与资源','容器调用契约']);
  assert.equal(await button('刷新状态').count(),0);
  await frame.locator('#contractRuntimeBinding option:checked').filter({hasText:'道路验收样例集 v1 · 5 张'}).waitFor({state:'attached'});
  await frame.locator('#contractTruthAnnotation option').filter({hasText:'道路检测验收标注.json · 5 / 5 配对'}).waitFor({state:'attached'});
  assert.equal(await frame.locator('#contractTruthAnnotation').isDisabled(),true);
  await frame.locator('.adapt-steps [data-step="1"]').click();
  await heading('接入信息').waitFor();
  assert.equal(await frame.locator('#identity').isDisabled(),true);
  assert.equal(await frame.locator('#image').inputValue(),'fixture-registry/ood:v1');
  assert.equal(await frame.locator('#args').isDisabled(),true);
  await frame.getByText('接入准备与身份边界',{exact:true}).waitFor();
  if(output)await page.screenshot({path:join(output,'live-step-1.png')});
  await button('下一步 →').click();
  await heading('输入输出与资源').waitFor();
  await page.waitForURL(url=>url.pathname==='/models'&&url.searchParams.get('step')==='2'&&url.searchParams.get('useCase')==='TC-OOD-01');
  for(const label of ['输入与预处理','输出解析与类别映射','运行环境与资源声明']){
    await heading(label).waitFor();
  }
  assert.equal(await frame.locator('#environment').inputValue(),'test-runtime');
  assert.equal(await frame.locator('#environment').isDisabled(),true);
  assert.equal(await frame.locator('#mapping-42').inputValue(),'person');
  assert.equal(await frame.locator('#mapping-1').count(),0);
  await frame.getByText('输入输出契约示例',{exact:true}).waitFor();
  if(output)await page.screenshot({path:join(output,'live-step-2.png')});
  await button('查看配置清单 ↗').click();
  const manifest=JSON.parse(await frame.locator('#modelDialogBody pre').textContent());
  assert.equal(manifest.identity,oodVersion.identity);
  assert.deepEqual(manifest.config.args,['python','/app/predict.py']);
  await frame.locator('#modelDialogFooter').getByRole('button',{name:'关闭',exact:true}).click();
  await button('下一步 →').click();
  await heading('检查与预运行').waitFor();
  await frame.getByText('检查失败时如何处理',{exact:true}).waitFor();
  if(output)await page.screenshot({path:join(output,'ood-contract-pending.png')});

  await runtimeSelect.selectOption(smallBinding.bindingId);
  await frame.getByText('OOD 双组测试需要至少两张已标注样本和可用的预运行结果。',{exact:true}).waitFor();
  assert.equal(await useBinding.isDisabled(),true);
  await runtimeSelect.selectOption(goodBinding.bindingId);
  await button('运行样例').click();
  await button('重新预运行').waitFor();
  assert.equal(await useBinding.isDisabled(),true);
  await button('重新预运行').click();
  await frame.locator('#readinessValue').getByText('可用',{exact:true}).waitFor();
  await frame.getByText('5 / 5 样例链路通过',{exact:true}).waitFor();
  assert.deepEqual(await checkTitles(),['样例与标注','输入转换与推理','指标链路']);
  await frame.locator('#contractTruthAnnotation option').filter({hasText:'道路检测验收标注.json · 5 / 5 配对'}).waitFor({state:'attached'});
  await button('检查进度').click();
  assert.deepEqual(await checkTitles(),['配置与身份声明','环境与资源','容器调用契约']);
  assert.equal(oodProbeRequests.length,2);
  await button('查看说明与记录 →').click();
  await frame.locator('#contractDrawer').getByText('可用',{exact:true}).waitFor();
  await button('查看修订差异').click();
  await frame.locator('#modelDialogBody').getByText('config.sampleSet',{exact:true}).waitFor();
  await frame.locator('#modelDialogFooter').getByRole('button',{name:'关闭',exact:true}).click();
  if(output)await page.screenshot({path:join(output,'ood-contract-ready.png')});

  await revisionsSelect.selectOption(revisions[0].id);
  await frame.locator('#readinessValue').getByText('待预运行',{exact:true}).waitFor();
  assert.equal(await runtimeSelect.isDisabled(),true);
  assert.equal(await runtimeSelect.inputValue(),declaredSample.datasetVersionId);
  await frame.locator('#contractRuntimeBinding option:checked').filter({hasText:'道路样例集 · v1 · 5 张'}).waitFor({state:'attached'});
  assert.equal(await frame.locator('#contractTruthAnnotation').inputValue(),'检测框标注 · 5 / 5 配对');
  assert.equal(await useBinding.isDisabled(),true);
  await revisionsSelect.selectOption(revisions[1].id);
  await frame.locator('#readinessValue').getByText('可用',{exact:true}).waitFor();
  await page.setViewportSize({width:390,height:844});
  assert.equal(await frame.locator('html').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  if(output)await page.screenshot({path:join(output,'ood-contract-mobile.png')});
  await useBinding.click();
  await page.waitForURL(url=>url.pathname==='/testing'&&url.searchParams.get('binding')===goodBinding.bindingId);
  await heading('OOD 双组泛化测试').waitFor();
  const source=frame.locator('[name="oodSourceBinding"]');
  await source.waitFor();
  assert.equal(await source.isChecked(),true);
  await nav.locator('[data-suite-go="2"]').click();
  await frame.getByText('ood-sample-1',{exact:true}).waitFor();
  await nav.locator('[data-suite-go="1"]').click();
  await frame.locator('#oodContractLink').click();
  await page.waitForURL(url=>url.pathname==='/models'&&url.searchParams.get('from')==='ood-setup');
  await button('返回上一步').click();
  await page.waitForURL(url=>url.pathname==='/testing'&&url.searchParams.get('binding')===goodBinding.bindingId);
  await open('/models',{project:oodProject.id,version:oodVersionId,revision:revisions[0].id,step:'3',from:'project-cases'});
  await frame.locator('.live-contract-page .verification-sample-fields').waitFor();
  assert.deepEqual(await checkTitles(),['配置与身份声明','环境与资源','容器调用契约']);
  assert.equal(await runtimeSelect.isDisabled(),true);
  await frame.locator('#contractTruthAnnotation option').filter({hasText:'检测框标注 · 5 / 5 配对'}).waitFor({state:'attached'});

  const recheck=button('重新检查');
  const previousProbeCount=oodProbeRequests.length;
  const frozenRead=page.waitForResponse(response=>new URL(response.url()).pathname===
    `/api/v1/model-versions/${oodVersionId}/revisions/${revisions[0].id}`&&response.request().method()==='GET');
  await recheck.click();
  assert.equal((await frozenRead).ok(),true);
  await frame.locator('#startCheck:not(:disabled)').waitFor();
  await frame.locator('.contract-summary-state').getByText('待预运行',{exact:true}).waitFor();
  assert.equal(await frame.locator('#readinessValue').textContent(),'待预运行');
  assert.deepEqual(await frame.locator('.check-overview .check-summary > strong').allTextContents(),['已通过','尚未预运行']);
  assert.deepEqual(await frame.locator('.check-list .check-item .status-label.green').allTextContents(),['通过','通过','通过']);
  assert.equal(await frame.locator('.readiness-checks li.done').count(),3);
  assert.equal(await useBinding.isDisabled(),true);
  assert.equal(await runtimeSelect.inputValue(),declaredSample.datasetVersionId);
  const asideFields=frame.locator('.aside-identity > div');
  assert.deepEqual(await asideFields.locator('span').allTextContents(),['环境','配置修订','检查批次','预运行批次']);
  assert.deepEqual(await asideFields.locator('strong').allTextContents(),['test-runtime','r1',revisions[0].id,'—']);
  await frame.locator('.form-section .result-note').getByText('预运行验证输入、输出、标签与指标计算契约。',{exact:false}).waitFor();
  assert.equal(await button('管理运行绑定').count(),0);
  await button('查看说明与记录 →').click();
  const contractDrawer=frame.locator('#contractDrawer');
  await contractDrawer.getByText('验证状态',{exact:true}).waitFor();
  assert.equal(await contractDrawer.getByText('运行绑定',{exact:true}).count(),0);
  assert.equal(await button('管理运行绑定').count(),0);
  assert.equal(await button('新建契约修订').isEnabled(),true);
  assert.equal(await button('查看修订差异').isEnabled(),true);
  await button('关闭契约说明与记录').click();
  assert.equal(oodProbeRequests.length,previousProbeCount);
  if(output)await page.screenshot({path:join(output,'ood-necessary-check-passed.png')});
  console.log('PASS OOD recheck reaches pending pre-run without registering a binding or starting inference');

  const runSample=button('运行样例');
  assert.equal(await runSample.isEnabled(),true);
  assert.equal(await button('建立运行绑定').isVisible(),false);
  await runSample.click();
  await frame.getByRole('status').filter({hasText:'当前契约修订没有可运行的样例'}).waitFor();
  assert.equal(await frame.locator('#readinessValue').textContent(),'待预运行');
  assert.equal(await useBinding.isDisabled(),true);
  assert.equal(oodProbeRequests.length,previousProbeCount);

  r1SamplesAvailable=true;
  await runSample.click();
  await frame.getByText('5 / 5 样例链路通过',{exact:true}).waitFor();
  assert.equal(await runtimeSelect.inputValue(),r1Binding.bindingId);
  assert.equal(await asideFields.locator('strong').last().textContent(),'fixture-ood-receipt');
  assert.equal(oodProbeRequests.at(-1),r1Binding.bindingId);
  assert.equal(oodProbeRequests.length,previousProbeCount+1);
  console.log('PASS the single run button reports absent samples and directly probes newly available samples for the same revision');

  await button('查看说明与记录 →').click();
  await button('新建契约修订').click();
  await frame.locator('#manifestFile').waitFor();
  await page.waitForURL(url=>url.searchParams.get('revision')==='draft'&&url.searchParams.get('step')==='1');
  await button('下一步 →').click();
  const environmentSelect=frame.locator('select#environment');
  await environmentSelect.locator('option[value="ENV-DEMO-CPU"]').waitFor({state:'attached'});
  assert.equal(await frame.locator('#environment-hint').textContent(),'环境配置由系统管理维护，本页仅选择。');
  await environmentSelect.selectOption('ENV-DEMO-CPU');
  const sensorContract=frame.locator('#sensorContract');
  await sensorContract.getByText('待填写',{exact:true}).waitFor();
  for(const [id,value] of [['cameraId','front_rgb'],['faultStartSeconds','10'],['faultDurationSeconds','5'],['recoveryObservationSeconds','10'],
    ['validityField','valid'],['statusField','state'],['normalStatus','ok'],['faultStatus','blackout'],['recoveredStatus','ok'],
    ['normalAt','9'],['normalState','ok'],['faultAt','10'],['faultState','blackout'],['recoveredAt','15'],['recoveredState','ok'],['evidence','客户字段说明 v1']])
    await frame.locator('#sensor-'+id).fill(value);
  await button('保存并校验').click();
  await sensorContract.getByText('声明校验通过',{exact:true}).waitFor();
  assert.equal(sensorBodies.length,1);
  assert.equal(sensorBodies[0].caseId,'TC-SEN-01');
  assert.deepEqual(sensorBodies[0].declaration.stateExamples.map(item=>[item.phase,item.timestampSeconds,item.values.valid,item.values.state]),
    [['normal',9,true,'ok'],['fault',10,false,'blackout'],['recovered',15,true,'ok']]);
  assert.match(await sensorContract.innerText(),/SENSOR_FAULT_ADAPTER_NOT_CONNECTED/);
  assert.equal(await frame.locator('#environment').inputValue(),'ENV-DEMO-CPU');
  console.log('PASS the contract page saves the sensor-fault declaration to the gateway and shows its server check');
  await button('下一步 →').click();
  const sampleInput=frame.locator('#sampleSet');
  await frame.locator('#contractDraftSamples option').filter({hasText:'道路样例集 v1'}).waitFor({state:'attached'});
  await sampleInput.fill(declaredSample.datasetVersionId);
  await frame.locator('#annotation').selectOption('complete');
  await button('保存草稿').click();
  await frame.locator('.notice.error').getByText(/服务器草稿 r2 · 另一位测试负责人.*本页基于 r1/).waitFor();
  assert.equal(await frame.locator('#saveState').textContent(),'有未保存修改');
  await button('保留本页输入并保存').click();
  await frame.getByText('契约草稿已保存。',{exact:true}).waitFor();
  assert.deepEqual(contractSaveRevisions,[1,2]);
  assert.equal(await frame.locator('#annotation').inputValue(),'complete');
  console.log('PASS a stale contract draft save shows the server revision and retries with kept input');
  await button('提交并检查').click();
  await page.waitForURL(url=>url.searchParams.get('revision')==='fixture-ood-r3');
  await frame.locator('#readinessValue').getByText('待预运行',{exact:true}).waitFor();
  assert.equal(await frame.locator('#adaptAside').evaluate(()=>window.RegGaugeLive.modelRows.flatMap(m=>m.versions).find(v=>v.id==="fixture-ood-version")?.draft?.revision),frozenDraftRevision);
  await frame.locator('.check-overview .check-summary > strong').getByText('已通过',{exact:true}).waitFor();
  assert.equal(await frame.locator('#contractRuntimeBinding').isDisabled(),true);

  bindingWithNativeContract=true;
  await open('/models',{project:oodProject.id,version:oodVersionId,revision:nativeContractBinding.adapterVersionId,step:'1',useCase:'TC-OOD-01'});
  await heading('接入信息').waitFor();
  assert.equal(await frame.getByLabel('运行绑定',{exact:true}).inputValue(),nativeContractBinding.bindingId);
  await button('下一步 →').click();
  await heading('输入与预处理').waitFor();
  await heading('输出解析与类别映射').waitFor();
  await heading('运行环境与资源声明').waitFor();
  await button('下一步 →').click();
  await heading('检查与预运行').waitFor();
  assert.equal(await runtimeSelect.inputValue(),nativeContractBinding.bindingId);
  console.log('PASS all three OOD contract steps, draft copy/save/freeze, native binding details and verified return paths');

  revisions.push(...be075Revisions);
  const beforeRevisionRuns=oodProbeRequests.length;
  await open('/models',{project:oodProject.id,version:oodVersionId,revision:be075Revisions[2].id,step:'3'});
  await frame.locator('#readinessValue').getByText('校验状态读取失败',{exact:true}).waitFor();
  assert.equal(await button('运行样例').isDisabled(),true);
  await button('查看说明与记录 →').click();
  await contractDrawer.getByText('冻结模型身份与登记权重不一致',{exact:true}).waitFor();
  assert.equal(await button('管理运行绑定').count(),0);
  await button('关闭契约说明与记录').click();

  await open('/models',{project:oodProject.id,version:oodVersionId,revision:be075Revisions[1].id,step:'3',useCase:'TC-OOD-01'});
  await frame.getByText('未找到本项目可使用的真实样例版本',{exact:true}).waitFor();
  assert.equal(await button('运行样例').isDisabled(),true);
  assert.equal(await useBinding.isDisabled(),true);
  assert.equal(revisionRunRequests.length,0);
  await button('查看说明与记录 →').click();
  await contractDrawer.getByText('检查未通过',{exact:true}).waitFor();
  assert.equal(await button('管理运行绑定').count(),0);
  assert.equal(await button('新建契约修订').isEnabled(),true);
  await button('关闭契约说明与记录').click();

  await open('/models',{project:oodProject.id,version:oodVersionId,revision:be075Revisions[1].id,step:'3'});
  await frame.getByText('未找到本项目可使用的真实样例版本',{exact:true}).waitFor();
  assert.equal(await button('建立运行绑定').isVisible(),true);
  console.log('PASS a frozen revision with missing items offers to register a runtime binding');
  await open('/models',{project:oodProject.id,version:oodVersionId,revision:be075Revisions[1].id,step:'3',useCase:'TC-OOD-01'});
  await frame.getByText('未找到本项目可使用的真实样例版本',{exact:true}).waitFor();
  assert.equal(await button('建立运行绑定').isVisible(),false);
  await revisionsSelect.selectOption(be075Revisions[0].id);
  await frame.locator('#contractTruthAnnotation option').filter({hasText:'检测框标注 · 5 / 5 配对'}).waitFor({state:'attached'});
  await frame.locator('#startPreRun:not(:disabled)').waitFor();
  assert.equal(await runtimeSelect.inputValue(),declaredSample.datasetVersionId);
  assert.equal(await button('建立运行绑定').isVisible(),false);
  await button('重新检查').click();
  await asideFields.locator('strong').getByText('fixture-be075-check',{exact:true}).waitFor();
  await runSample.click();
  await frame.getByRole('alert').filter({hasText:'临时连接故障'}).waitFor();
  await runSample.click();
  await frame.locator('#readinessValue').getByText('可用',{exact:true}).waitFor();
  await frame.getByText('1 张样例推理通过',{exact:true}).waitFor();
  assert.equal(await asideFields.locator('strong').last().textContent(),'fixture-be075-batch-2');
  assert.equal(revisionRunRequests[0],revisionRunRequests[1]);
  assert.equal(oodProbeRequests.length,beforeRevisionRuns);
  assert.equal(await useBinding.isEnabled(),true);

  await open('/models',{project:oodProject.id,version:oodVersionId,revision:be075Revisions[0].id,step:'3',useCase:'TC-OOD-01'});
  await frame.locator('#readinessValue').getByText('可用',{exact:true}).waitFor();
  await button('全部记录 ↗').click();
  await frame.locator('#modelDialogBody').getByText('fixture-be075-batch-2',{exact:true}).waitFor();
  await frame.locator('#modelDialogFooter').getByRole('button',{name:'关闭',exact:true}).click();
  await button('重新预运行').click();
  await asideFields.locator('strong').getByText('fixture-be075-batch-3',{exact:true}).waitFor();
  assert.notEqual(revisionRunRequests[1],revisionRunRequests[2]);
  await frame.locator('#readinessValue').getByText('可用',{exact:true}).waitFor();
  if(output)await page.screenshot({path:join(output,'be075-revision-pre-run.png')});
  await useBinding.click();
  await page.waitForURL(url=>url.pathname==='/testing'&&url.searchParams.get('binding')===be075Binding.bindingId);
  await heading('OOD 双组泛化测试').waitFor();
  assert.equal(await frame.locator('[name="oodSourceBinding"]:checked').inputValue(),be075Binding.bindingId);
  console.log('PASS BE075 checks, missing items, asynchronous pre-run, idempotent retry, history and independent re-run');
  assert.deepEqual(browserErrors, []);
  assert.deepEqual(unhandled, []);
} finally {
  await browser.close();
}
