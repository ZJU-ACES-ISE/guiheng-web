'use strict';
/* Local prototype repository. Configuration snapshots are immutable; run state is separate. */
window.RegGaugeTasks = (() => {
  const FLOW='testing.html', NEW_FLOW='catalog-testing-v1';
  const KEY = 'reggauge-project-tasks-v1', LIST = 'workspace.html', CONFIG = 'configuration.html', MODELS = 'models.html', EXEC = 'execution.html', DEMO_PROJECT_SEED='six-projects-v1', DEMO_PRESENTATION_SEED='owners-progress-v3';
  const DEMO_PROJECTS=['PRJ-DEMO-001','PRJ-DEMO-002','PRJ-DEMO-003','PRJ-DEMO-004','PRJ-DEMO-005','PRJ-DEMO-006'];
  const DEMO_PROJECT_NAMES=['道路感知模型验证','道路图像鲁棒性验证','原始图像精度回归','补标数据联合验证','夜间场景准确性验证','噪声亮度重复性检查'];
  const DEMO_OWNERS=['测试负责人 A','测试工程师 B','算法工程师 C','数据工程师 D'];
  const clone = v => JSON.parse(JSON.stringify(v));
  const now = () => new Date().toISOString();
  const uid = () => Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).slice(2,6).toUpperCase();
  function read() { if(window.RegGaugeLive) return {schema:1,tasks:RegGaugeLive.tasks}; const s=JSON.parse(localStorage.getItem(KEY)||'null'); if(s && (s.schema!==1||!Array.isArray(s.tasks)))throw Error('项目记录格式无法读取');return s||{schema:1,tasks:[]}; }
  const write = s => { if(window.RegGaugeLive) throw Error('此操作需要服务器确认。'); localStorage.setItem(KEY,JSON.stringify(s)); };
  function fresh() {const id=uid();return {schema:1,draftId:'DRAFT-CFG-'+id,taskId:'TASK-CFG-'+id,name:'',project:'PRJ-DEMO-001',owner:'测试负责人 A',type:'combined',priority:'normal',timing:'now',schedule:'',notes:'',model:'MODELVER-DEMO-001',adapter:'ADP-DEMO-001 / r1',modelReady:true,selected:[],caseConfigs:{},source:'existing',dataName:'道路图像集',dataId:'DATA-DEMO-001',dataCount:100,registered:true,uploadFile:'',storage:'authorized',storageObject:'road-images-v1',annotation:'complete',range:'all',start:1,end:100,excludeReason:'',inputCheck:'stale',common:{m:null,decay:null,reason:''},override:{c2:{m:null,decay:null,reason:''}},methods:{noise:{enabled:true,mode:'levels',levels:[1,2,3],custom:.03},brightness:{enabled:true,mode:'levels',levels:[1,2,3],custom:.6}},repeat:1,seed:42,history:[],revision:0,preflight:false,submitted:null,pending:null};}
  const demoProject=n=>DEMO_PROJECTS[(n-1)%DEMO_PROJECTS.length],projectName=id=>DEMO_PROJECT_NAMES[DEMO_PROJECTS.indexOf(id)]||'道路感知模型验证';
  function seededDraft(n,name,type='combined'){const d=fresh();Object.assign(d,{draftId:'DRAFT-DEMO-'+String(n).padStart(3,'0'),taskId:'TASK-DEMO-'+String(n).padStart(3,'0'),name,project:demoProject(n),type,selected:type==='accuracy'?['c1']:type==='robustness'?['c2']:['c1','c2'],inputCheck:'ready'});return d;}
  function snapshot(d,runId,date){const cases=d.selected.map(id=>({id,code:id==='c1'?'CASE-DEMO-001':'CASE-DEMO-002',name:id==='c1'?'基础准确性验证':'噪声与亮度鲁棒性验证',rule:id==='c1'?'RULE-DEMO-BASE-v1':'RULE-DEMO-ROB-v1',m:id==='c1'?.75:.7,decay:id==='c1'?null:15}));const units=[];for(const c of cases){const add=(method,label,parameter,parameterText)=>units.push({id:units.length+1,caseId:c.id,caseName:c.name,method,label,parameter,parameterText,repeat:1,n:100,rule:c.rule,m:c.m,decay:c.decay});add('baseline',c.id==='c1'?'原始输入':'原始基线',null,'无扰动');if(c.id==='c2'){[.02,.05,.08].forEach((v,i)=>add('noise','高斯噪声 · L'+(i+1),v,'σ = '+v));[.9,.7,.5].forEach((v,i)=>add('brightness','亮度降低 · L'+(i+1),v,'系数 = '+v));}}return {schema:'reggauge-task-snapshot-v1',demo:true,taskId:d.taskId,taskName:d.name,projectId:d.project,projectName:projectName(d.project),owner:d.owner,type:d.type,priority:d.priority,schedule:d.timing==='scheduled'?d.schedule:null,notes:d.notes,modelVersion:d.model,modelName:'道路目标检测模型',modelLabel:'v1.0',adapter:d.adapter,environment:'ENV-DEMO-001',execution:'container-offline',data:{id:d.dataId,name:d.dataName,version:'v1',source:d.source,total:100,selected:100,start:1,end:100,excluded:0,reason:'',annotation:'ANN-DEMO-001 / v1'},cases,ruleSources:d.type==='accuracy'?{common:{},overrides:{},history:[]}:{common:clone(d.common),overrides:clone(d.override),history:[]},seed:42,repeat:1,units,role:'lead',createdAt:date,runId,configId:runId.replace('RUN-','SNAP-')};}
  function caseSnapshot(d,caseId,runId,date){const cfg=clone(d.caseConfigs?.[caseId]||{});if(!cfg.configured)throw Error('请先保存用例配置。');const total=Number(d.dataCount)||100,start=cfg.range==='custom'?Number(cfg.start):1,end=cfg.range==='custom'?Number(cfg.end):total;if(!Number.isInteger(start)||!Number.isInteger(end)||start<1||end>total||start>end)throw Error('当前用例的样本范围无效。');const count=end-start+1,isAccuracy=caseId==='c1',meta=isAccuracy?{id:'c1',code:'CASE-DEMO-001',name:'基础准确性验证',rule:'RULE-DEMO-BASE-v1'}:caseId==='c2'?{id:'c2',code:'CASE-DEMO-002',name:'噪声与亮度鲁棒性验证',rule:'RULE-DEMO-ROB-v1'}:null;if(!meta)throw Error('未识别的用例。');const m=isAccuracy?.75:Number.isFinite(Number(cfg.m))?Number(cfg.m):.7,decay=isAccuracy?null:Number.isFinite(Number(cfg.decay))?Number(cfg.decay):15,repeat=Math.max(1,Math.min(10,Number(cfg.repeat)||1)),seed=Number.isInteger(Number(cfg.seed))?Number(cfg.seed):42,units=[];const add=(method,label,parameter,parameterText,round)=>units.push({id:units.length+1,caseId:meta.id,caseName:meta.name,method,label,parameter,parameterText,repeat:round,n:count,rangeStart:start,rangeEnd:end,rule:meta.rule,m,decay});for(let round=1;round<=repeat;round++){add('baseline',isAccuracy?'原始输入':'原始基线',null,'无扰动',round);if(!isAccuracy){const templates={noise:{name:'高斯噪声',unit:'σ',parameters:[.02,.05,.08]},brightness:{name:'亮度降低',unit:'系数',parameters:[.9,.7,.5]}};for(const [key,template] of Object.entries(templates)){const method=cfg.methods?.[key];if(!method?.enabled)continue;const parameters=method.mode==='custom'?[{label:'自定义',value:Number(method.custom)}]:(method.levels||[]).map(level=>({label:'L'+level,value:template.parameters[level-1]})).filter(item=>Number.isFinite(item.value));for(const parameter of parameters)add(key,template.name+' · '+parameter.label,parameter.value,template.unit+' = '+parameter.value,round);}}}if(!units.length)throw Error('当前用例没有可执行单元。');return {schema:'reggauge-task-snapshot-v1',demo:true,taskId:d.taskId,taskName:(d.name||'未命名项目配置')+' · '+meta.name,projectId:d.project,projectName:projectName(d.project),owner:d.owner,type:isAccuracy?'accuracy':'robustness',priority:d.priority,schedule:null,notes:d.notes,modelVersion:d.model,modelName:d.modelName||'道路目标检测模型',modelLabel:d.modelLabel||'v1.0',modelBinding:d.modelBinding?clone(d.modelBinding):null,adapter:d.adapter,environment:d.environment||'ENV-DEMO-001',execution:'container-offline',data:{id:d.dataId||'DATA-DEMO-001',name:d.dataName||'道路图像集',version:'v1',source:d.source||'existing',total,start,end,selected:count,excluded:total-count,reason:cfg.range==='custom'?'按本条用例范围执行':'',annotation:cfg.annotation==='complete'?'ANN-DEMO-001 / v1':'ANN-DEMO-MISSING / v1'},cases:[{...meta,m,decay,caseConfig:clone(cfg),dataScope:{start,end,count,annotation:cfg.annotation}}],ruleSources:{common:{},overrides:{},history:[]},seed,repeat,units,role:'lead',createdAt:date,runId,configId:'SNAP-CASE-'+runId.replace('RUN-CASE-','')};}
  function runtime(p,state,reviewed=false){const reviews={},comments={};p.cases.forEach(c=>{reviews[c.id]=reviewed?[{revision:1,verdict:c.id==='c1'?'通过':'未通过',note:'认可演示自动判定。',mode:'agree',author:'测试负责人 A',self:true,files:[]}]:[];comments[c.id]=[];});return {run:state,snapshot:state==='SUCCEEDED'?(reviewed?'A3':'A2'):'A1',reviews,comments,reports:[],command:null,technical:state==='SUCCEEDED'?(p.type==='accuracy'?'通过':'未通过'):'待完整判定',reviewed:reviewed?p.cases.length:0,caseCount:p.cases.length};}
  function migrateDemoProjects(existing){
    if(existing.demoProjectSeed===DEMO_PROJECT_SEED)return false;
    let changed=false;
    existing.tasks.forEach(task=>{
      const number=Number((task.id||'').match(/^TASK-DEMO-(\d{3})$/)?.[1]);
      if(!number||task.draft?.project!=='PRJ-DEMO-001')return;
      const id=demoProject(number),name=projectName(id);
      task.draft.project=id;
      if(task.draft.submitted?.projectId==='PRJ-DEMO-001'){task.draft.submitted.projectId=id;task.draft.submitted.projectName=name;}
      task.runs?.forEach(record=>{if(record.snapshot?.projectId==='PRJ-DEMO-001'){record.snapshot.projectId=id;record.snapshot.projectName=name;}});
      changed=true;
    });
    existing.demoProjectSeed=DEMO_PROJECT_SEED;
    return changed;
  }
  function migrateDemoPresentation(existing){
    if(existing.demoPresentationSeed===DEMO_PRESENTATION_SEED)return false;
    const additions=[
      [10,'雨雾场景配置待执行','combined'],
      [11,'远距目标用例选择','accuracy'],
      [12,'多场景基础参数配置','combined'],
      [13,'阈值与扰动规则配置','robustness']
    ];
    additions.forEach(([number,name,type],index)=>{const draft=seededDraft(number,name,type);if(!existing.tasks.some(task=>task.id===draft.taskId)){const date=`2026-09-10T0${index+4}:20:00.000Z`;existing.tasks.push({id:draft.taskId,draft,step:1,savedAt:date,updatedAt:date,runs:[]});}});
    existing.tasks.forEach((task,index)=>{
      const draft=task.draft;
      if(!draft)return;
      const token=[...(task.id||String(index))].reduce((sum,char)=>sum+char.charCodeAt(0),index);
      const demoNumber=Number((task.id||'').match(/^TASK-DEMO-(\d{3})$/)?.[1]);
      const owner=DEMO_OWNERS[demoNumber?(demoNumber-1)%DEMO_OWNERS.length:token%DEMO_OWNERS.length];
      draft.owner=owner;
      if(draft.submitted)draft.submitted.owner=owner;
      task.runs?.forEach(record=>{if(record.snapshot)record.snapshot.owner=owner;});
      if(task.runs?.length)return;
      const phase=demoNumber?(demoNumber-1)%5:token%5;
      task.step=[1,2,3,4,5][phase];
      draft.pending=null;
      draft.annotation=phase===3?'missing':'complete';
      draft.inputCheck=phase===0||phase===1?'stale':phase===3?'failed':'ready';
      if(phase===0)draft.selected=[];
      else if(!draft.selected?.length)draft.selected=draft.type==='accuracy'?['c1']:draft.type==='robustness'?['c2']:['c1','c2'];
    });
    existing.demoPresentationSeed=DEMO_PRESENTATION_SEED;
    return true;
  }
  function seedData(){if(window.RegGaugeDemoProjects){if(!localStorage.getItem(KEY))write(RegGaugeDemoProjects.initial(KEY));return read();}const existing=read();if(existing.seeded){let changed=migrateDemoProjects(existing);changed=migrateDemoPresentation(existing)||changed;if(changed)write(existing);return existing;}const legacy=JSON.parse(localStorage.getItem('reggauge-config-v1')||'null');if(legacy?.draft?.schema===1&&!legacy.repositoryManaged&&!existing.tasks.some(t=>t.id===legacy.draft.taskId)){const d=clone(legacy.draft);existing.tasks.push({id:d.taskId,draft:d,step:legacy.step||1,savedAt:legacy.savedAt,updatedAt:now(),runs:d.submitted?[{snapshot:clone(d.submitted),runtime:runtime(d.submitted,d.submitted.schedule?'QUEUED':'RUNNING')}]:[]});}const defs=[
    ['目标检测准确性与鲁棒性验证','combined','SUCCEEDED',false,5],
    ['道路图像噪声与亮度验证','robustness','RUNNING',false,5],
    ['原始图像检测精度回归','accuracy','SUCCEEDED',true,5],
    ['道路图像补标后的联合验证','combined',null,false,3],
    ['夜间批次基础准确性验证','accuracy','QUEUED',false,5],
    ['噪声与亮度重复性检查','combined','PAUSED',false,5],
    ['新增道路样本准确性验证','accuracy',null,false,2],
    ['联合验证结果归档样例','combined','SUCCEEDED',false,5]
  ];
  defs.forEach(([name,type,state,reviewed,step],i)=>{const n=i+1,d=seededDraft(n,name,type),date=`2026-09-09T${String(3).padStart(2,'0')}:${String(56-i*6).padStart(2,'0')}:00.000Z`;if(n===4){d.annotation='missing';d.inputCheck='failed';}if(n===5){d.timing='scheduled';d.schedule='2026-09-11T22:00';}if(n===7){d.selected=[];d.inputCheck='stale';}const runs=[];if(state){const p=snapshot(d,'RUN-DEMO-'+String(n).padStart(3,'0'),date);d.submitted=p;runs.push({snapshot:p,runtime:runtime(p,state,reviewed)});if(n===1){const old=snapshot(d,'RUN-DEMO-000','2026-09-08T03:00:00.000Z');runs.push({snapshot:old,runtime:runtime(old,'SUCCEEDED',true)});}}
    if(!existing.tasks.some(t=>t.id===d.taskId))existing.tasks.push({id:d.taskId,draft:d,step,savedAt:date,updatedAt:date,runs});
  });existing.seeded=true;existing.demoProjectSeed=DEMO_PROJECT_SEED;migrateDemoPresentation(existing);write(existing);return existing;}
  const getTask=id=>read().tasks.find(t=>t.id===id);
  const getRun=id=>{for(const t of read().tasks){const r=t.runs.find(r=>r.snapshot.runId===id);if(r)return {...r,taskId:t.id};}return null;};
  // Runs and report sources are immutable history; only preparation drafts may be trimmed.
  function trimDraft(d,ids){d.selected=d.selected.filter(id=>ids.includes(id));d.caseConfigs=Object.fromEntries(Object.entries(d.caseConfigs||{}).filter(([id])=>ids.includes(id)));d.preflight=false;}
  function seed(){return window.RegGaugeLive ? read() : seedData();}
  function saveCurrentRun(d,record){
    const s=read(),p=record.snapshot;
    const active=s.tasks.flatMap(t=>t.runs).find(r=>r.snapshot.projectId===d.project&&r.snapshot.cases.some(c=>d.selected.includes(c.id))&&!['SUCCEEDED','TERMINATED'].includes(r.runtime.run));
    if(active)return clone(active);
    let task=s.tasks.find(t=>t.id===d.taskId);if(!task){task={id:d.taskId,runs:[]};s.tasks.unshift(task);}
    task.runs.unshift(clone(record));Object.assign(task,{draft:{...clone(d),submitted:clone(p)},step:5,savedAt:now(),updatedAt:now()});

    // Discard superseded preparation drafts without touching other cases or projects.
    s.tasks=s.tasks.filter(t=>{if(t.id===d.taskId||t.runs.length||t.draft.workflow!==NEW_FLOW||t.draft.project!==d.project)return true;const ids=t.draft.selected.filter(id=>!d.selected.includes(id));if(ids.length===t.draft.selected.length)return true;trimDraft(t.draft,ids);return ids.length>0;});
    write(s);return clone(record);
  }
  function saveDraft(d,step,savedAt){const s=read();if(d.submitted?.workflow===NEW_FLOW&&!s.tasks.some(t=>t.runs.some(r=>r.snapshot.runId===d.submitted.runId)))throw Error('来源运行不存在，请返回历史运行查看');let t=s.tasks.find(t=>t.id===d.taskId);if(!t){t={id:d.taskId,runs:[]};s.tasks.unshift(t);}Object.assign(t,{draft:clone(d),step,savedAt,updatedAt:now()});if(d.submitted&&!t.runs.some(r=>r.snapshot.runId===d.submitted.runId))t.runs.unshift({snapshot:clone(d.submitted),runtime:runtime(d.submitted,d.submitted.schedule?'QUEUED':'RUNNING')});write(s);return t;}
  function saveRuntime(p,state){const s=read(),t=s.tasks.find(t=>t.id===p.taskId),r=t?.runs.find(r=>r.snapshot.runId===p.runId);if(!r||JSON.stringify(r.snapshot)!==JSON.stringify(p))return false;if(JSON.stringify(r.runtime)!==JSON.stringify(state)){r.runtime=clone(state);t.updatedAt=now();write(s);}return true;}
  function startCaseRun(taskId,caseId){const s=read(),t=s.tasks.find(task=>task.id===taskId);if(!t)throw Error('项目配置不存在。');const existing=t.runs.find(record=>record.snapshot?.cases?.some(item=>item.id===caseId)&&['QUEUED','RUNNING','PAUSED'].includes(record.runtime?.run));if(existing)return {...existing,taskId:t.id};const runId='RUN-CASE-'+uid(),p=caseSnapshot(t.draft,caseId,runId,now()),record={snapshot:p,runtime:runtime(p,'RUNNING')};t.runs.unshift(record);t.updatedAt=now();write(s);return {...record,taskId:t.id};}
  function fromSnapshot(p){const d=fresh();Object.assign(d,{name:p.taskName,project:p.projectId,owner:p.owner,type:p.type,priority:p.priority,notes:p.notes,model:p.modelVersion,modelName:p.modelName,modelLabel:p.modelLabel,modelBinding:p.modelBinding||null,environment:p.environment,adapter:p.adapter,selected:p.cases.map(c=>c.id),caseBindings:Object.fromEntries(p.cases.filter(c=>c.knowledgeRef).map(c=>[c.id,{ref:c.knowledgeRef,code:c.code,version:c.version,rule:c.rule,name:c.name,source:'snapshot'}])),source:p.data.source,dataName:p.data.name,dataId:p.data.id,dataCount:p.data.total,range:p.data.excluded?'custom':'all',start:p.data.start,end:p.data.end,excludeReason:p.data.reason,annotation:p.data.annotation==='ANN-DEMO-001 / v1'?'complete':'missing',repeat:p.repeat,seed:p.seed,common:clone(p.ruleSources.common?.m!==undefined?p.ruleSources.common:d.common),override:clone(p.ruleSources.overrides?.c2?p.ruleSources.overrides:d.override),history:clone(p.ruleSources.history||[])});for(const k of ['noise','brightness']){const us=p.units.filter(u=>u.method===k&&u.repeat===1),pars=k==='noise'?[.02,.05,.08]:[.9,.7,.5];d.methods[k].enabled=us.length>0;d.methods[k].mode=us.every(u=>pars.includes(u.parameter))?'levels':'custom';d.methods[k].levels=us.map(u=>pars.indexOf(u.parameter)+1).filter(n=>n>0);d.methods[k].custom=us[0]?.parameter??d.methods[k].custom;}return d;}
  function copyTask(taskId,runId,selected,role){const t=getTask(taskId);if(!t)throw Error('来源项目不存在');if(t.draft.workflow===NEW_FLOW){if(role==='viewer')throw Error('当前为只读角色');const run=runId?t.runs.find(r=>r.snapshot.runId===runId):null;if(runId&&!run)throw Error('来源运行不存在');const d=clone(run?.snapshot.workflowDraft||t.draft),ids=fresh();Object.assign(d,{taskId:ids.taskId,draftId:ids.draftId,name:d.name+' · 复测',selected:selected||d.selected,submitted:null,pending:null,preflight:false,owner:role==='engineer'?'测试工程师 B':'测试负责人 A',origin:{taskId,runId:runId||null}});d.dataset.check=null;d.simulation.check=null;saveDraft(d,1,now());return d;}const p=runId?t.runs.find(r=>r.snapshot.runId===runId)?.snapshot:null;if(runId&&!p)throw Error('来源运行不存在');const d=p?fromSnapshot(p):clone(t.draft),id=uid();Object.assign(d,{taskId:'TASK-CFG-'+id,draftId:'DRAFT-CFG-'+id,name:(p?.taskName||d.name)+' · 复测',owner:role==='engineer'?'测试工程师 B':'测试负责人 A',selected:selected||d.selected,submitted:null,pending:null,preflight:false,inputCheck:'stale',revision:0,timing:'now',schedule:'',origin:{taskId,runId:runId||null,configId:p?.configId||null}});d.type=d.selected.length===2?'combined':d.selected[0]==='c1'?'accuracy':'robustness';saveDraft(d,1,now());return d;}
  function removeProject(projectId){const s=read();const count=s.tasks.filter(t=>t.draft?.project===projectId).length;s.tasks=s.tasks.filter(t=>t.draft?.project!==projectId);write(s);return count;}
  const configURL=(id,role='lead')=>(getTask(id)?.draft.workflow===NEW_FLOW?FLOW:CONFIG)+'?from=tasks&task='+encodeURIComponent(id)+'&role='+role;
  const newConfigURL=(project='PRJ-DEMO-001',role='lead',binding)=>{const q=new URLSearchParams({from:'tasks',mode:'new',project,role});if(binding?.modelVersion)q.set('modelVersion',binding.modelVersion);if(binding?.adapter)q.set('adaptation',binding.adapter);q.set('view','cases');q.delete('mode');return 'projects.html?'+q.toString();};
  const caseConfigURL=(id,caseId,role='lead')=>{if(getTask(id)?.draft.workflow===NEW_FLOW)return FLOW+'?'+new URLSearchParams({task:id,step:4,case:caseId,role});const task=getTask(id),d=task?.draft||{},q=new URLSearchParams({from:'project-cases',task:id,case:caseId,role,project:d.project||'PRJ-DEMO-001'}),revision=(d.adapter||'').split('/').at(-1).trim();if(d.model)q.set('version',d.model);if(/^r\d+$/.test(revision))q.set('revision',revision);return MODELS+'?'+q.toString();};
  /* Keep the immutable snapshot in the fragment for portable links, and its run id in
     the query so the execution page can recover it when a browser strips a long hash. */
  const caseRunURL=(r,caseId,role='lead',view='stages')=>r.snapshot.workflow===NEW_FLOW?FLOW+'?'+new URLSearchParams({run:r.snapshot.runId,role,view:view==='review'?'results':'run'}):EXEC+'?from=project-cases&role='+role+'&view='+view+'&project='+encodeURIComponent(r.snapshot.projectId)+'&case='+encodeURIComponent(caseId)+'&run='+encodeURIComponent(r.snapshot.runId)+'#configuration='+encodeURIComponent(JSON.stringify(r.snapshot));
  const runURL=(r,role='lead',view='stages')=>r.snapshot.workflow===NEW_FLOW?FLOW+'?'+new URLSearchParams({run:r.snapshot.runId,role,view:['results','review'].includes(view)?'results':'run'}):EXEC+'?from=tasks&role='+role+'&view='+view+'&run='+encodeURIComponent(r.snapshot.runId)+'#configuration='+encodeURIComponent(JSON.stringify(r.snapshot));
  // Local V3 simulation runs are scoped to the authorized account and project.
  // Use one storage entry per run so progress in one run cannot overwrite another.
  function forSimulation(){
    const live=window.RegGaugeLive;
    if(!live?.session?.user?.id||!live.projectId||!live.scopedPage||!live.projectRole)throw Error('请先进入已授权的项目。');
    const prefix='guiheng.simulation.demo.v1.'+JSON.stringify([live.session.user.id,live.projectId])+'.';
    function getDemo(id){
      if(typeof id!=='string'||!/^RUN-TEST-[A-Z0-9-]+$/.test(id))return null;
      const value=JSON.parse(localStorage.getItem(prefix+id)||'null');
      return value?.snapshot?.demo===true&&value.snapshot.projectId===live.projectId&&value.snapshot.runId===id?value:null;
    }
    function list(){
      const grouped=new Map();
      for(const key of Object.keys(localStorage)){
        if(!key.startsWith(prefix))continue;
        const r=getDemo(key.slice(prefix.length));
        if(!r)continue;
        const id=r.snapshot.taskId;
        if(!grouped.has(id))grouped.set(id,{id,draft:r.snapshot.workflowDraft,runs:[]});
        grouped.get(id).runs.push(r);
      }
      return {schema:1,tasks:[...grouped.values()]};
    }
    function persist(d,r){
      if(live.role==='viewer'||d.project!==live.projectId||r.snapshot.projectId!==d.project||
         !r.snapshot.demo||!['simulation','dataset'].includes(r.snapshot.execution))throw Error('当前项目无法保存此演示运行。');
      localStorage.setItem(prefix+r.snapshot.runId,JSON.stringify(r));
      return r;
    }
    function update(snapshot,runtime,expected){
      const current=getDemo(snapshot.runId);
      if(!current||live.role==='viewer'||JSON.stringify(current.snapshot)!==JSON.stringify(snapshot))return false;
      if(expected&&JSON.stringify(current.runtime)!==JSON.stringify(expected))return false;
      current.runtime=runtime;
      localStorage.setItem(prefix+snapshot.runId,JSON.stringify(current));
      return true;
    }
    return {...api,KEY:prefix,localDemo:true,projectId:live.projectId,read:list,seed:list,getRun:getDemo,
      getTask:id=>list().tasks.find(t=>t.id===id),saveCurrentRun:persist,saveRuntime:update};
  }
  const api={forSimulation,KEY,LIST,CONFIG,MODELS,EXEC,read,seed,getTask,getRun,saveDraft,saveCurrentRun,saveRuntime,startCaseRun,fresh,copyTask,removeProject,configURL:(...args)=>RegGaugeProjects.withUIVersion(configURL(...args)),newConfigURL:(...args)=>RegGaugeProjects.withUIVersion(newConfigURL(...args)),caseConfigURL:(...args)=>RegGaugeProjects.withUIVersion(caseConfigURL(...args)),caseRunURL:(...args)=>RegGaugeProjects.withUIVersion(caseRunURL(...args)),runURL:(...args)=>RegGaugeProjects.withUIVersion(runURL(...args))};
  const context=window.RegGaugeLive;
  const params=new URLSearchParams(location.search);
  if(context&&['testing','history','reports'].includes(context.page)&&params.get('demo')==='simulation'&&params.get('project')===context.projectId){
    return forSimulation();
  }
  return api;
})();
