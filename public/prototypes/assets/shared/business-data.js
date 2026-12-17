'use strict';

// Keep the public workbook promise in the host window so it survives iframe navigation.
window.loadRegulationsWorkbook = (() => {
  const assets = new Map();
  return source => {
    if (!assets.has(source)) {
      const ready = new Promise((resolve,reject) => {
        const script = document.createElement('script');
        script.onload = () => resolve(window.RegGaugeRegulations);
        script.onerror = () => reject(Error('用例资料加载失败。'));
        script.src = source;
        document.head.append(script);
      }).catch(error => {
        assets.delete(source);
        throw error;
      });
      assets.set(source, ready);
    }
    return assets.get(source);
  };
})();

// Share only stable reference data within one authenticated host. Project data stays fresh.
const businessReferences = new WeakMap();
function readReference(service,key,load){
  let references=businessReferences.get(service);
  if(!references){references=new Map();businessReferences.set(service,references);}
  const current=references.get(key);
  if(current&&current.expires>Date.now())return current.promise;
  const next={expires:Infinity,promise:null};
  next.promise=Promise.resolve().then(load).then(value=>{
    next.expires=Date.now()+60_000;
    return value;
  },error=>{
    if(references.get(key)===next)references.delete(key);
    throw error;
  });
  references.set(key,next);
  return next.promise;
}

async function mapConcurrent(items,limit,operation){
  let next=0;
  const result=new Array(items.length);
  await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{
    while(next<items.length){
      const index=next++;
      result[index]=await operation(items[index]);
    }
  }));
  return result;
}

window.loadBusinessData = async function (service, href, signal) {
  const {api,session,allPages}=service;
  const url=new URL(href);
  const page=url.pathname.split('/').pop().replace(/\.html$/,'');
  const params=url.searchParams;
  const isHall=page==='workspace'&&(!params.has('project')||params.get('view')==='hall');
  const isGlobalReports=page==='reports'&&!params.has('project');
  const draftId=params.get('task')||params.get('draftId')||params.get('draft');
  const runId=params.get('run')||params.get('runId');
  const scopedPage=!isHall&&(['execution','configuration','workspace','models','testing','projects','history'].includes(page)||
    (page==='reports'&&params.has('project')));
  const explicitProject=params.get('project');
  const catalogPage=['workspace','projects','knowledge','testing','configuration','history'].includes(page);
  const caseSimulation=page==='testing'&&params.get('case')==='TC-SEN-01'&&!!params.get('simulationJob');
  const reportDetail=page==='reports'&&params.has('report');
  const readCatalog=()=>readReference(service,'catalog',()=>allPages(n=>api.cases(n,'',undefined,200)));
  const earlyCatalog=catalogPage&&!caseSimulation&&!draftId&&!runId?readCatalog():null;
  earlyCatalog?.catch(()=>{});
  let projectAccess;
  async function useProject(id){
    projectAccess ||= await api.projectAccess(signal);
    const member=projectAccess.items.find(item=>item.projectId===id);
    if(!member)throw Error('当前账号无权访问此项目。');
    if(projectAccess.activeProjectId!==id)projectAccess=await api.setProjectContext(id,signal);
    return member.role;
  }
  const explicitRole=scopedPage&&explicitProject?await useProject(explicitProject):null;
  const [draft,run]=await Promise.all([
    draftId&&['configuration','testing','execution'].includes(page)?api.draft(draftId,signal):null,
    runId&&['testing','execution'].includes(page)?api.run(runId,signal):null,
  ]);
  const suitePage=page==='testing'&&['robustness','ood'].includes(params.get('view'))&&!run;
  const config=run?.snapshot?.configuration||draft;
  const selected=config?.selected||run?.caseIds;
  const detection=config?.executionMode==='dataset'&&selected?.length===1&&selected[0]==='TC-ACC-02'&&
    (run?.executionPurpose||config.executionPurpose)==='engineering-validation';
  const suiteRun=['image-robustness','sensor-blackout-dataset','ood-generalization'].includes(run?.snapshot?.caseSuite?.kind)||
    ['image-robustness','sensor-blackout-dataset'].includes(run?.resultSummary?.evaluationDomain);
  const directTest=page==='testing'&&(detection||suiteRun||suitePage||caseSimulation);
  const listedTesting=page==='testing'&&!directTest;
  const needCatalog=catalogPage&&(!directTest||suitePage);
  const needPlan=['workspace','projects','configuration','execution'].includes(page)||listedTesting||suitePage;
  const needConfigs=['workspace','projects','configuration','execution'].includes(page)||listedTesting||(page==='reports'&&!reportDetail);
  const needRuns=needConfigs||page==='history';
  const needReports=page==='projects'||listedTesting||(page==='reports'&&!reportDetail);
  const preferredProject=explicitProject||run?.projectId||draft?.project||session.activeProjectId;

  async function readProjectList(){
    if(['home','knowledge','system'].includes(page)||isGlobalReports&&reportDetail)return [];
    if(isHall){
      try{
        return (await allPages(n=>api.workbenchProjects(n,signal))).map(item=>({...item.project,caseIds:item.caseIds,workbench:item}));
      }catch(error){if(![404,405,501].includes(error.status))throw error;}
    }
    if(scopedPage&&preferredProject&&!['configuration','execution'].includes(page)){
      if(!explicitRole)await useProject(preferredProject);
      return [await api.project(preferredProject,signal)];
    }
    return allPages(n=>api.projects(n,'',signal,200));
  }
  const [baseProjects,catalog]=await Promise.all([readProjectList(),needCatalog?(earlyCatalog||readCatalog()):[]]);
  const summaryHall=isHall&&baseProjects.every(p=>p.workbench?.navigation?.schema==='v3.workbench-navigation.v1');
  const projectId=preferredProject||baseProjects[0]?.id||null;
  if((draft&&draft.project!==projectId)||(run&&run.projectId!==projectId))throw Error('记录不属于当前项目。');
  const projectRole=scopedPage&&projectId?(explicitRole||await useProject(projectId)):null;
  const role=projectRole?({owner:'lead',project_lead:'lead',test_engineer:'engineer',viewer:'viewer'})[projectRole]||'viewer':
    session.permissions.includes('project:create')?'lead':'viewer';
  const scoped=isHall||isGlobalReports?baseProjects:baseProjects.filter(p=>p.id===projectId);
  async function listDetails(){
    if(summaryHall||!needPlan&&!needConfigs&&!needRuns&&!needReports)return [];
    return mapConcurrent(scoped,4,async({id,caseIds})=>{
      signal?.throwIfAborted();
      const [plan,configs,runs,reports]=await Promise.all([
        needPlan&&!(isHall&&Array.isArray(caseIds))?api.plan(id,signal):null,
        needConfigs?allPages(n=>api.configurations(id,n,'','draft',signal,100)):[],
        needRuns?allPages(n=>api.projectRuns(id,n,signal,100)):[],
        needReports?allPages(n=>api.reports(id,n,signal,100)):[],
      ]);
      return {id,plan,configs,runs,reports};
    });
  }
  const projects=baseProjects.map(p=>({...p,createdAt:p.created_at,updatedAt:p.updated_at||p.created_at,
    owner:p.workbench?.owner||p.owner_id,organization:p.workbench?.organization||p.organization_id,members:[],description:'',caseIds:p.caseIds||[],knowledgeLibrary:'eu-ai-act'}));
  const casesByCode = new Map(catalog.map(c => [c.case_no,c]));
  const cache = { ...service, projectId, scopedPage, role, projectRole, draft, run, page, projects, catalog, tasks:[], plans:new Map(),
    options:[], datasets:[], reports:[], models:[], bindings:[], rules:[], definitions:new Map(),
    summaryHall, projectDetailsLoaded:new Set(),
    robustness:null, sensorDataset:null, generalization:null, robustnessProblem:null };
  const byId = id => projects.find(p => p.id === id);
  function recordPlan(id, plan) {
    cache.plans.set(id, plan);
    const p = byId(id);
    if (p) { p.version=plan.project_version; p.caseIds = plan.items.map(row => row.test_case.case_no); }
    return plan;
  }
  cache.readPlan = async (id, readSignal) => recordPlan(id, await api.plan(id, readSignal));
  async function versionIds(codes, existing = []) {
    return Promise.all([...new Set(codes)].map(async code => {
      const selected = existing.find(x => x.test_case.case_no === code);
      if (selected) return selected.test_case_version.id;
      const item = casesByCode.get(code);
      if (!item) throw Error('未找到用例 ' + code);
      const list = await api.caseVersions(item.id);
      const ordered = [...list.items].sort((a,b) => b.version_no - a.version_no);
      const version = ordered.find(v => v.status === 'published') || ordered.find(v => v.status === 'draft');
      if (!version) throw Error('用例尚无可选版本：' + code);
      return version.id;
    }));
  }
  cache.savePlan = async (id,codes,resolved) => {
    const before = cache.plans.get(id) || await cache.readPlan(id);
    const versions = resolved || await versionIds(codes, before.items);
    const saved=await api.savePlan(id, before.project_version, versions);
    cache.plans.set(id,saved);
    if(byId(id)) byId(id).caseIds=saved.items.map(r=>r.test_case.case_no);
    return saved;
  };
  let creation = null;
  cache.createProject = async (fields) => {
    const versions = await versionIds(fields.caseIds);
    if (!creation) {
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      creation = { code:'PRJ-' + Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join(''), id:null };
    }
    if (!creation.id) {
      await api.setProjectContext(null);
      const body={ code:creation.code, name:fields.name };
      try { creation.id = (await api.createProject(body)).id; }
      catch (error) {
        const existing=(await allPages(n=>api.projects(n))).find(p=>p.code===creation.code);
        if (!existing || existing.name!==fields.name) throw error;
        creation.id=existing.id;
      }
    }
    await cache.savePlan(creation.id, fields.caseIds, versions);
    const created = await api.project(creation.id);
    creation = null;
    return created;
  };

  function runRecord(r) {
    const codes = r.caseIds || r.snapshot?.configuration?.selected || [];
    return { snapshot:{workflowDraft:{modelBinding:null,caseConfigs:{},dataset:{},simulation:{},selected:codes,project:r.projectId},
      data:{samples:[]}, modelName:r.modelVersionId || '', modelLabel:'',runId:r.runId, projectId:r.projectId, taskId:r.draftId, taskName:r.configurationName || r.snapshot?.configuration?.name || r.runId,
      workflow:'catalog-testing-v1', execution:r.snapshot?.configuration?.executionMode || 'dataset', createdAt:r.requestedAt,
      modelVersion:r.modelVersionId, adapter:r.adapterVersionId, configId:r.snapshotId, cases:codes.map(id=>({id,name:casesByCode.get(id)?.name || id})), units:[]},
      runtime:{run:({failed:'TERMINATED',stopped:'TERMINATED'})[r.status] || r.status.toUpperCase(),
        technical:'未判定', reviews:{}, elapsed:r.progress, duration:1}, server:r };
  }
  function addScope(id, configs, runs) {
    const records = runs.map(runRecord);
    const tasks = configs.map(({draft:d})=>({id:d.draftId,step:d.step,updatedAt:d.updatedAt || d.createdAt,
      draft:{...d,taskId:d.draftId,selected:d.selected || [], owner:d.owner || '',type:(d.selected || []).some(c=>c.startsWith('TC-ROB'))?'robustness':'accuracy'},
      runs:records.filter(r=>r.snapshot.taskId===d.draftId)}));
    for(const r of records) {
      if(!tasks.some(t=>t.id===r.snapshot.taskId)) {
        let t=cache.tasks.find(t=>t.id===r.snapshot.taskId);
        if(!t) { t={id:r.snapshot.taskId,draft:{taskId:r.snapshot.taskId,project:id,name:r.snapshot.taskName,selected:r.snapshot.cases.map(c=>c.id),executionMode:r.snapshot.execution},runs:[],updatedAt:r.snapshot.createdAt}; cache.tasks.push(t); }
        t.runs.push(r);
      }
    }
    cache.tasks.push(...tasks);
  }
  // This cache belongs to one page/authenticated service, not persistent browser storage.
  cache.ensureProjectDetails=async(id,readSignal)=>{
    if(!summaryHall||!byId(id))throw Error('请从当前工作台选择已授权项目。');
    readSignal?.throwIfAborted();
    const [configs,runs]=await Promise.all([
      allPages(n=>api.configurations(id,n,'','draft',readSignal,100)),
      allPages(n=>api.projectRuns(id,n,readSignal,100)),
    ]);
    readSignal?.throwIfAborted();
    // Publish atomically only after both paginated reads complete. A failure must
    // never turn a partially loaded project into an apparently empty history.
    cache.tasks=cache.tasks.filter(task=>task.draft.project!==id);
    addScope(id,configs,runs);
    cache.projectDetailsLoaded.add(id);
    return cache.tasks.filter(task=>task.draft.project===id);
  };
  async function loadDetails(){
    for(const {id,plan,configs,runs,reports} of await listDetails()){
      if(plan)recordPlan(id,plan);
      addScope(id,configs,runs);
      cache.reports.push(...reports);
    }
  }
  const editDetection=page==='testing'&&detection&&!run&&!caseSimulation;
  const needOptions=projectId&&(['models','projects','configuration'].includes(page)||listedTesting||editDetection);
  const needModelRows=projectId&&(['models','projects','configuration'].includes(page)||listedTesting);
  const needSuite=projectId&&(suitePage||page==='projects'&&params.get('view')!=='setup');
  const needCaseCapabilities=needSuite||projectId&&(listedTesting&&draft);
  async function loadOptions(){
    if(needOptions)cache.options=(await api.modelOptions(projectId,signal)).items;
  }
  async function loadModels(){
    cache.modelRows=[];
    if(!needModelRows)return;
    cache.models=await allPages(n=>api.models(projectId,n,'',signal));
    const models=cache.models;
    const versionLists=page==='models'?await mapConcurrent(models,4,async m=>(await api.modelVersions(m.id,signal)).items):
      models.map(m=>m.latestVersion?[m.latestVersion]:[]);
    const details=page==='models'?await mapConcurrent(versionLists.flat(),4,item=>api.version(item.id,signal)):versionLists.flat();
    const byVersion=new Map(details.map(item=>[item.id,item]));
    const editConfig=c=>({...c,args:JSON.stringify(c.args||[]),shape:Array.isArray(c.shape)?c.shape.join(','):c.shape,
      mapping:c.mapping||{},environment:c.environment||'',image:c.image||'',imageDigest:c.imageDigest||''});
    cache.modelRows=models.map((m,index)=>({...m,project:projectId,versions:versionLists[index].map(item=>{
      const v=byVersion.get(item.id);
      return {...v,project:projectId,adaptation:v.id,taskType:v.taskType==='detection2d'?'detection':v.taskType,
        draft:v.draft?{...v.draft,config:editConfig(v.draft.config||{})}:null,
        revisions:(v.revisions||[]).map(r=>({...r,number:r.revisionNo,at:r.frozenAt,config:editConfig(r.config||{}),checks:[],preRuns:[]}))};
    })}));
  }
  async function loadBindings(){
    if(page==='models'&&projectId){
      cache.bindings=await allPages(n=>api.bindings(projectId,n,signal));
      return;
    }
    if(!needCaseCapabilities)return;
    const [capabilities,bindings]=await Promise.allSettled([
      readReference(service,'capabilities',()=>api.caseEvaluationCapabilities()),
      needSuite?allPages(n=>api.bindings(projectId,n,signal)):[],
    ]);
    signal?.throwIfAborted();
    if(capabilities.status==='fulfilled'){
      cache.robustness=capabilities.value.robustness;
      cache.sensorDataset=capabilities.value.sensorDataset||null;
      cache.generalization=capabilities.value.generalization;
    }else cache.robustnessProblem=capabilities.reason;
    if(bindings.status==='fulfilled')cache.bindings=bindings.value;
    else cache.robustnessProblem ||= bindings.reason;
  }
  async function loadInputs(){
    if(!projectId||!(page==='configuration'||listedTesting||editDetection))return;
    const [datasets,definitions]=await Promise.all([
      config?.model&&config.adapter?api.datasetOptions(projectId,config.model,config.adapter,signal):null,
      mapConcurrent(config?.selected||[],4,async code=>{
        const [parameters,metrics]=await Promise.all([api.parameters(code,signal),api.metrics(code,signal)]);
        return [code,{parameters,metrics}];
      }),
    ]);
    if(datasets)cache.datasets=datasets.items;
    cache.definitions=new Map(definitions);
  }
  // Sensor-fault declarations: latest gateway record per model version plus its check (cached per immutable record digest).
  async function loadSensorContracts(){
    cache.sensorContracts={};
    // CARLA uses the simulation service's fixed model, not a customer sensor contract.
    if(caseSimulation||!projectId||!['models','projects','testing'].includes(page))return;
    const path='/api/v1/projects/'+encodeURIComponent(projectId)+'/sensor-fault-contracts';
    let records;
    try{records=await allPages(n=>service.request(path+'?'+new URLSearchParams({page:n,pageSize:100}),'GET',undefined,signal));}catch{return;}
    const latest=new Map();
    for(const record of records)if(!latest.has(record.modelVersionId)||latest.get(record.modelVersionId).createdAt<record.createdAt)latest.set(record.modelVersionId,record);
    await mapConcurrent([...latest.values()],4,async record=>{
      const key='guiheng.sensorCheck.'+record.recordSha256;
      let check=null;
      try{check=JSON.parse(sessionStorage.getItem(key)||'null');}catch{}
      if(!check){
        try{check=await service.request('/api/v1/sensor-fault-contracts/'+encodeURIComponent(record.contractId)+'/checks','POST',{expectedRecordSha256:record.recordSha256},signal);
          try{sessionStorage.setItem(key,JSON.stringify(check));}catch{}}catch{}
      }
      cache.sensorContracts[record.modelVersionId]={record,check};
    });
  }
  await Promise.all([loadDetails(),loadOptions(),loadModels(),loadBindings(),loadInputs(),loadSensorContracts()]);
  cache.reportSource = function(record) {
    const config=record.snapshot;
    return { config:{...config,projectName:byId(config.projectId)?.name || config.projectId},
      units:[],reviews:{},comments:{},complete:record.runtime.run==='SUCCEEDED',runState:record.runtime.run,evidenceComplete:false };
  };
  const runsById = new Map(cache.tasks.flatMap(task => task.runs.map(record => [record.snapshot.runId, record])));
  cache.reportRows = cache.reports.map(r=>{
    const record=runsById.get(r.runId);
    const source=cache.reportSource(record || {snapshot:{projectId:r.projectId,runId:r.runId,taskName:r.runId,cases:r.range.map(id=>({id,name:id}))},runtime:{run:''}});
    return {...r,id:r.reportId,state:r.status,groupId:r.familyId,author:r.createdBy,source,sourceAvailable:true,
      template:{id:r.template,name:r.template,version:'1'}, attempts:[{at:r.createdAt,state:r.status,message:r.generationMode}],server:r};
  });
  cache.choices = cache.options.map(o=>({project:projectId,modelName:o.name,modelVersion:o.modelVersionId,
    modelLabel:o.versionLabel,adapter:o.adapterVersionId,revision:o.adapterRevision,taskType:o.taskType==='detection2d'?'detection':o.taskType,
    status:o.modelStatus,ready:o.selectable && o.executionSupported,reason:(o.blockers || []).map(x=>x.message || x.code || x).join('、'),config:{mapping:{}},identity:''}));
  // Model options carry no class mapping; read it from the frozen contract revision, else from the option's runtime binding.
  if(page==='testing'&&!caseSimulation){
    await mapConcurrent(cache.choices.filter(choice=>choice.ready),4,async choice=>{
      const option=cache.options.find(o=>o.modelVersionId===choice.modelVersion&&o.adapterVersionId===choice.adapter);
      try{
        const revision=await api.contract(choice.modelVersion,choice.adapter);
        if(revision?.config?.mapping&&Object.keys(revision.config.mapping).length){choice.config.mapping=revision.config.mapping;return;}
      }catch{}
      for(const item of option?.bindings||[]){
        try{const binding=await api.binding(item.bindingId);if(binding?.protocol?.class_mapping){choice.config.mapping=binding.protocol.class_mapping;return;}}catch{}
      }
    });
  }
  return cache;
};

// Keep pending work in the host realm: callbacks from a navigated iframe
// can stop running when Chromium destroys the source document.
window.prepareBusinessData = (service, href, signal) => Promise.resolve()
  .then(() => window.loadBusinessData(service, href, signal))
  .then(data => ({data}), error => ({error}));
