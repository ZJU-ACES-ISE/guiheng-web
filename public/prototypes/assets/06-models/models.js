'use strict';
(()=>{
 const registryLayoutStyle=document.createElement('style');registryLayoutStyle.id='modelRegistryLayoutStyle';registryLayoutStyle.textContent='.model-registry-panel .registry-actions{margin-left:auto;display:flex;align-items:center;justify-content:flex-end;gap:12px}.model-registry-panel .registry-actions .registry-count{margin-left:0;white-space:nowrap}@media(max-width:600px){.model-registry-panel .registry-actions{width:100%;margin-left:0;justify-content:space-between}}';document.head.append(registryLayoutStyle);
 const M=window.RegGaugeModels,T=window.RegGaugeTasks,$=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),clone=M.clone;
 const P=RegGaugeProjects,entry=new URLSearchParams(location.search),taskId=entry.get('task'),caseId=entry.get('case');
 const live=window.RegGaugeLive;
 const oodUse=!!live&&entry.get('useCase')===RegGaugeOODContract.code;
 document.body.classList.toggle('live-contract-page',!!live);
 let projectId=entry.get('project')|| (entry.get('version')?M.get(entry.get('version'))?.model.project:null)||P.DEFAULT;
 let versionId=entry.get('version')||'MODELVER-DEMO-002',revisionId=entry.get('revision')||'draft',screen=entry.get('view')==='list'?'list':'work',step=Math.max(1,Math.min(3,Number(entry.get('step'))||1)),role=['lead','engineer','viewer'].includes(entry.get('role'))?entry.get('role'):'lead',model,version,cfg,identity,saved='',showErrors=false,error='',importError='',query='',stateFilter='all',scene='normal',leaveAction=null,opener=null,contractDrawerOpener=null,active=null,batchTab='check',timer=null,modalKind='',modalModel='',toastTimer,caseDraft=null,caseSaved='',caseError='';
 const tag=(t,c='neutral')=>`<span class="status-label ${c}">${esc(t)}</span>`,caseReturnURL=task=>entry.get('from')==='project-cases'?P.cases(task?.draft?.project||projectId,role):T.configURL(task.id,role),caseReturnLabel=()=>entry.get('from')==='project-cases'?'项目用例':'项目配置',stateText={QUEUED:'排队中',RUNNING:'进行中',SUCCEEDED:'通过',FAILED:'未通过',CANCELLED:'已取消',INTERRUPTED:'已中断',PENDING:'待检查'},stateColor=s=>s==='SUCCEEDED'?'green':s==='FAILED'?'red':s==='RUNNING'?'teal':'neutral';
 let serverAction='', fieldIssue=null, evidence=null, bindingId='', probe=null, revisionPoll=null, draftSamples=null;
 // Live contracts select an environment maintained by system management instead of free text.
 // Latest server draft after a 412; the page keeps its input until the user chooses how to resolve it.
 let draftConflict=null;
 // Editable copy of the sensor-fault declaration; saved and checked by the gateway against a frozen contract revision.
 let sensorDraft=null,sensorError='',sensorBusy=false;
 const sensorDefaults={cameraId:'',faultStartSeconds:'',faultDurationSeconds:'',recoveryObservationSeconds:'',signalGainLevel:'5',
   validityField:'',statusField:'',normalStatus:'',faultStatus:'',recoveredStatus:'',normalAt:'',normalValid:'true',normalState:'',
   faultAt:'',faultValid:'false',faultState:'',recoveredAt:'',recoveredValid:'true',recoveredState:'',evidence:''};
 const sensorEditable=()=>role!=='viewer'&&!version?.disabled;
 const sensorRevision=()=>rev()||version?.revisions.at(-1)||null;
 const runtimeText=value=>value&&typeof value==='object'?value.provider||'ONNX CPU':value;
 const environmentChoices=()=>{
   // The gateway pre-run executor currently opens only the ONNX CPU environment.
   const options=[['ENV-DEMO-CPU','CPU 检查环境 · ONNX CPU']];
   const current=String(cfg.environment||'').trim();
   if(current&&!options.some(([value])=>value===current))options.push([current,current+'（当前保存值，未开放）']);
   return current?options:[['','请选择运行环境'],...options];
 };
 const rev=()=>version?.revisions.find(r=>r.id===revisionId),editable=()=>role!=='viewer'&&!version?.disabled&&revisionId==='draft'&&!!version?.draft&&!active;
 const revisionWorkflow=()=>oodUse||!!rev()||revisionId==='draft'&&!!version?.revisions.length;
 const signature=()=>JSON.stringify({cfg,identity}),dirty=()=>editable()&&signature()!==saved;
 const current=()=>M.selection(versionId,revisionId==='draft'?undefined:revisionId);
 function load(id=versionId,rid){
   const x=M.get(id);
   if(!x||x.model.project!==projectId)throw Error('模型版本不属于当前项目或不存在。');
   model=x.model;version=x.version;versionId=id;
   if(live&&rid==='draft'&&!version.draft&&role!=='viewer'&&!version.disabled){
     version.draft={revision:0,identity:version.identity,config:{}};
   }
   const native=live&&versionBindings(id).find(item=>!item.disabled);
   const preferred=oodUse&&versionBindings(id).find(item=>!item.disabled&&RegGaugeOODContract.isReady(item));
   const fallback=version.revisions.at(-1)?.id||native?.adapterVersionId||(version.draft?'draft':'none');
   revisionId=rid||preferred?.adapterVersionId||(version.draft&&!oodUse?'draft':fallback);
   if(!(revisionId==='draft'&&version.draft)&&!rev()&&!runtimeRevision())revisionId=fallback;
   const selected=revisionId==='draft'?version.draft:rev();
   cfg=live?contractForm(selected?.config):clone(selected?.config||M.config());
   identity=selected?.identity||version.identity||'';
   saved=signature();showErrors=false;error='';importError='';draftConflict=null;sensorDraft=null;sensorError='';
   stopRevisionPolling();
   evidence=null;bindingId=entry.get('binding')||'';probe=null;fieldIssue=null;
 }

 function contractForm(values){
   const source=values||{};
   return {
     image:'',imageDigest:'',environment:'',cpu:1,memory:4,gpu:0,timeout:120,
     inputName:'',shape:'',layout:'NCHW',color:'RGB',preprocess:'adapter',
     resize:'letterbox',normalization:'0..1',outputParser:'detections-v1',
     boxes:'',scores:'',labels:'',coordinates:'xyxy',ignoreReason:'',
     oodOutput:'none',rejectField:null,oodScoreField:null,oodScoreDirection:'higher',
     fallbackInterface:'none',sampleSet:null,annotation:'none',...source,
     args:typeof source.args==='string'?source.args:JSON.stringify(source.args||[]),
     shape:Array.isArray(source.shape)?source.shape.join(','):source.shape||'',
     mapping:{...source.mapping},
     oodScoreDirection:source.oodScoreDirection||'higher',
   };
 }

 const connectionFields=new Set(['identity','image','imageDigest','args']);
 const inputShapeHint='填写模型实际输入尺寸，例如 1,3,640,640。最后两位分别是高度和宽度，须填写数字。';
 const contractFieldLabels={
   identity:'模型身份摘要声明',image:'容器镜像引用',imageDigest:'镜像不可变摘要声明',
   args:'容器启动入口',environment:'授权运行环境',cpu:'所需 CPU',memory:'所需内存',
   gpu:'所需 GPU',timeout:'单次调用超时',inputName:'输入字段',shape:'输入形状',
   layout:'张量布局',color:'颜色空间',preprocess:'预处理责任方',resize:'缩放策略',
   normalization:'归一化',pointFields:'点云字段',coordinateSystem:'坐标系',
   outputParser:'输出解析器',boxes:'检测框字段',scores:'置信度字段',labels:'类别字段',
   coordinates:'坐标格式',mapping:'类别映射',ignoreReason:'忽略类别的依据',
   oodOutput:'OOD 输出能力',oodScoreField:'未知分数字段',oodScoreDirection:'分数方向',
   rejectField:'拒识字段',fallbackInterface:'回退状态接口',sampleSet:'样例版本',
   annotation:'真值标注',expectedRevision:'草稿修订号',expectedHash:'草稿摘要',
 };
 function focusContractIssue(issue){
   fieldIssue=issue;
   step=connectionFields.has(issue.field)?1:2;
 }

 function invalidField(field,msg){
   focusContractIssue({field,msg});
   throw Error(msg);
 }

 function contractValidationIssues(details){
   const rows=Array.isArray(details)?details:[details?.fields,details?.errors].find(Array.isArray);
   if(!Array.isArray(rows))return [];
   const descriptions={
     missing:'为必填项',string_too_short:'长度不足',
     string_pattern_mismatch:'格式有误',int_parsing:'须为整数',int_type:'须为整数',
     greater_than_equal:'低于允许范围',less_than_equal:'超过允许范围',
     literal_error:'需要选择有效值',enum:'需要选择有效值',
   };
   return rows.flatMap(issue=>{
     const raw=issue?.message||issue?.msg;
     if(typeof raw!=='string'||!raw.trim())return [];
     const path=Array.isArray(issue.loc)?[...issue.loc]:String(issue.path||issue.field||'').split('.').filter(Boolean);
     if(path[0]==='body')path.shift();
     if(path[0]==='config')path.shift();
     const [key,mappingKey]=path;
     const label=Object.hasOwn(contractFieldLabels,key)?contractFieldLabels[key]:path.join('.');
     const code=issue.code||issue.type;
     const description=key==='shape'&&raw.includes('shape must be 1,3,H,W')
       ? inputShapeHint
       : Object.hasOwn(descriptions,code)?descriptions[code]:raw.replace(/^Value error,\s*/i,'');
     const message=description.trim().replace(/[.。]+$/,'');
     let field=null;
     if(key==='mapping')field='mapping-'+(mappingKey&&Object.hasOwn(cfg.mapping,mappingKey)?mappingKey:Object.keys(cfg.mapping)[0]||'0');
     else if(key==='identity'||(cfg&&Object.hasOwn(cfg,key)))field=key;
     return [{field,msg:label?`「${label}」${message}`:message}];
   });
 }

 function declaredConfig(args){
   return {
     ...cfg,args,shape:cfg.shape.split(/[,，]/).map(part=>part.trim()).join(','),
     mapping:Object.fromEntries(Object.entries(cfg.mapping).filter(([,value])=>value)),
     image:cfg.image.trim(),imageDigest:cfg.imageDigest.trim(),environment:cfg.environment.trim(),
     oodScoreField:cfg.oodOutput==='score'?cfg.oodScoreField||null:null,
     oodScoreDirection:cfg.oodOutput==='score'?cfg.oodScoreDirection:null,
     rejectField:cfg.oodOutput==='reject'?cfg.rejectField||null:null,
     sampleSet:cfg.sampleSet?.trim()||null,
   };
 }

 function contractPayload(){
   let args;
   try{args=JSON.parse(cfg.args);}
   catch{invalidField('args','容器启动入口须填写 JSON 字符串数组，例如 ["python", "/app/predict.py"]。');}
   if(!Array.isArray(args)||!args.length||args.length>64||args.some(value=>typeof value!=='string'||!value.trim())){
     invalidField('args','容器启动入口须包含 1～64 个非空字符串。');
   }
   if(!/^sha256:[0-9a-f]{64}$/.test(identity.trim()))invalidField('identity','填写 sha256: 加 64 位小写十六进制字符的模型摘要。');
   if(!cfg.image.trim())invalidField('image','请填写容器镜像引用。');
   if(!/^sha256:[0-9a-f]{64}$/.test(cfg.imageDigest.trim()))invalidField('imageDigest','填写 sha256: 加 64 位小写十六进制字符的镜像摘要。');
   if(!/^[A-Za-z_][A-Za-z0-9_]*$/.test(cfg.inputName))invalidField('inputName','请填写模型的输入字段名，使用字母或下划线开头。');
   const config=declaredConfig(args);
   if(!/^1,3,[1-9]\d*,[1-9]\d*$/.test(config.shape))invalidField('shape',inputShapeHint);
   for(const key of ['boxes','scores','labels']){
     if(!/^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$/.test(cfg[key])){
       invalidField(key,`请填写${contractFieldLabels[key]}的实际输出路径。`);
     }
   }
   if(!cfg.environment.trim())invalidField('environment','请选择授权运行环境。');
   if(!Object.keys(config.mapping).length)invalidField('mapping-'+(Object.keys(cfg.mapping)[0]||'0'),'请至少填写一项类别映射。');
   return {identity:identity.trim(),config,expectedRevision:version.draft.revision};
 }

 async function persistLiveDraft(){
   const detail=await live.api.saveContract(versionId,contractPayload());
   applyServerDraft(detail);
 }

 function applyServerDraft(detail){
   if(detail.id!==versionId||detail.projectId!==projectId||!detail.draft)throw Error('服务器未返回当前模型版本的契约草稿。');
   version.identity=detail.identity;
   version.identityLocked=detail.identityLocked;
   version.draft={...detail.draft,config:contractForm(detail.draft.config)};
   cfg=clone(version.draft.config);
   identity=version.draft.identity||version.identity||'';
   saved=signature();
 }

 async function performLive(label,operation){
   if(serverAction)return false;
   serverAction=label;error='';fieldIssue=null;draftConflict=null;
   render();
   try{
     await operation();
     return true;
   }catch(problem){
     const issues=problem.status===422?contractValidationIssues(problem.details):[];
     const firstField=issues.find(issue=>issue.field);
     if(!fieldIssue&&firstField)focusContractIssue(firstField);
     const explanation=[...new Set(issues.map(issue=>issue.msg))].join('。');
     if(explanation)error=explanation+'。';
     else if(problem.status===412){
       error='服务器上的草稿已更新。当前输入已保留，请核对最新草稿后再提交。';
       const latest=await live.api.version(versionId).catch(()=>null);
       if(latest?.id===versionId&&latest.projectId===projectId&&latest.draft){
         const local=version.draft?.revision;
         if(revisionId==='draft'&&editable()){
           draftConflict=latest;
           const d=latest.draft,at=d.savedAt?new Date(d.savedAt).toLocaleString('zh-CN',{hour12:false}):'';
           error=`服务器上的草稿已更新（服务器草稿 r${d.revision}${d.savedBy?' · '+d.savedBy:''}${at?' · '+at:''}；本页基于 r${local??0}）。当前输入已保留，请选择保留本页输入或采用服务器草稿。`;
         }else{
           version.draft={...latest.draft,config:contractForm(latest.draft.config)};
           error='服务器上的草稿已更新，已同步最新草稿修订，请重试。';
         }
       }
     }
     else if(problem.status===422)error='服务器未接受当前契约。请核对接入信息和输入输出配置'+(problem.traceId?`（追踪编号 ${problem.traceId}）`:'')+'。';
     else error=fieldIssue?.msg||problem.message||'操作失败，请重试。';
     return false;
   }finally{
     serverAction='';
     render();
     if(fieldIssue)$(fieldIssue.field)?.focus();
   }
 }

 function versionBindings(id){
   return live.bindings.filter(item=>item.projectId===projectId&&item.modelVersionId===id);
 }

 function runtimeRevision(){
   return live&&versionBindings(versionId).find(item=>item.adapterVersionId===revisionId);
 }

 function revisionBindings(){
   return versionBindings(versionId).filter(item=>item.adapterVersionId===revisionId);
 }

 function selectedBinding(){
   const bindings=revisionBindings();
   return bindings.find(item=>item.bindingId===bindingId)||
     (oodUse?bindings.find(item=>!item.disabled&&RegGaugeOODContract.isReady(item)):null)||
     bindings.find(item=>!item.disabled&&item.readiness?.valid===true)||bindings.find(item=>!item.disabled)||bindings[0];
 }

 function matchesRevision(state,record){
   const contract=state.contract;
   return !!contract&&record?.modelVersionId===contract.modelVersionId&&record.revisionId===contract.id&&
     record.revisionHash===contract.hash;
 }

 function updateRevisionContext(state,context){
   if(!matchesRevision(state,context))throw Error('服务器返回的预运行配置与当前契约修订不一致。');
   state.revisionContext=context;
 }

 function updateRevisionRun(state,record){
   if(!matchesRevision(state,record)||!matchesRevision(state,record.context)){
     throw Error('服务器返回的预运行批次与当前契约修订不一致。');
   }
   state.revisionRun=record;
   live.api.resolveRevisionPreRunIntent(projectId,live.session.user.id,versionId,revisionId,record.requestId);
 }

 function revisionRunPassed(state){
   const run=state?.revisionRun, context=state?.revisionContext;
   return context?.canStart===true&&run?.terminal===true&&run.status==='succeeded'&&run.result?.valid===true&&
     run.context.checks.fingerprint===context.checks.fingerprint;
 }

 async function readRevisionBinding(state){
   if(!revisionRunPassed(state))return;
   const run=state.revisionRun;
   const binding=await live.api.binding(run.bindingId);
   if(evidence!==state)return;
   if(binding.projectId!==projectId||binding.modelVersionId!==versionId||binding.adapterVersionId!==revisionId||
      binding.bindingId!==run.bindingId||binding.datasetVersionId!==run.context.sampleVersion?.id){
     throw Error('预运行返回的运行配置与当前修订的样例版本不一致。');
   }
   live.bindings=[...live.bindings.filter(item=>item.bindingId!==binding.bindingId),binding];
   bindingId=binding.bindingId;
   state.bindingId=binding.bindingId;
   const [readiness,options]=await Promise.all([live.api.readiness(versionId,binding),live.api.modelOptions(projectId)]);
   if(evidence!==state)return;
   state.readiness=readiness;
   live.options=options.items;
 }

 function stopRevisionPolling(){
   if(!revisionPoll)return;
   clearTimeout(revisionPoll.timer);
   revisionPoll.controller.abort();
   revisionPoll=null;
 }

 function scheduleRevisionPoll(){
   const state=evidence, run=state?.revisionRun;
   if(screen!=='work'||step!==3||serverAction||state?.pending||state?.pollPaused||!run||run.terminal){
     stopRevisionPolling();
     return;
   }
   if(revisionPoll?.state===state)return;
   stopRevisionPolling();
   const poll={state,controller:new AbortController()};
   revisionPoll=poll;
   poll.timer=setTimeout(async()=>{
     try{
       const current=await live.api.revisionPreRun(run.modelVersionId,run.revisionId,run.preRunId,poll.controller.signal);
       if(revisionPoll!==poll||evidence!==state)return;
       if(current.preRunId!==run.preRunId)throw Error('服务器返回了其他预运行批次。');
       updateRevisionRun(state,current);
       state.pollMessage='';
       if(current.terminal)await readRevisionBinding(state);
     }catch(problem){
       if(revisionPoll!==poll||evidence!==state)return;
       state.pollMessage=problem.message;
       state.pollPaused=![0,408,429].includes(problem.status)&&!(problem.status>=500);
     }finally{
       if(revisionPoll===poll&&evidence===state){
         revisionPoll=null;
         render();
       }
     }
   },Number.isFinite(run.pollAfterMs)&&run.pollAfterMs>0?run.pollAfterMs:2000);
 }

 async function readLiveEvidence(reload=false){
   const modelVersion=versionId;
   const revision=rev();
   const state={pending:true,contract:null,revisionContext:null,revisionRun:null,readiness:null,bindingId:null,datasets:[],annotation:null,manifest:null,message:''};
   evidence=state;
   if(step===3&&!serverAction)render();
   try{
     const declaration=revision?await live.api.contract(modelVersion,revision.id):null;
     if(evidence!==state)return;
     if(declaration){
       if(declaration.id!==revisionId||declaration.projectId!==projectId||declaration.modelVersionId!==modelVersion){
         throw Error('服务器返回了其他契约修订。');
       }
       state.contract=declaration;
     }
     if(declaration?.preRunContext){
       updateRevisionContext(state,declaration.preRunContext);
       const latest=await live.api.revisionPreRuns(modelVersion,revisionId,1,1);
       if(evidence!==state)return;
       state.revisionHistoryLoaded=true;
       if(latest.items[0]){
         updateRevisionRun(state,latest.items[0]);
         await readRevisionBinding(state);
       }
       return;
     }
     if(reload){
       const bindings=await live.allPages(page=>live.api.bindings(projectId,page));
       if(evidence!==state)return;
       live.bindings=bindings;
     }

     const selected=selectedBinding();
     if(!selected){
       const sampleSet=(state.contract||revision)?.config?.sampleSet;
       if(!sampleSet)return;
       const manifests=await live.allPages(page=>live.api.manifests(projectId,page));
       if(evidence!==state)return;
       const projectManifests=manifests.filter(item=>item.projectId===projectId);
       const byKey=projectManifests.filter(item=>item.datasetKey===sampleSet);
       state.manifest=projectManifests.find(item=>item.datasetVersionId===sampleSet||item.manifestId===sampleSet)||
         (byKey.length===1?byKey[0]:null);
       return;
     }
     const scope=await live.api.binding(selected.bindingId);
     if(evidence!==state)return;
     if(!sameLiveBinding(scope,selected))throw Error('运行绑定与当前模型或契约修订不一致。');
     live.bindings=live.bindings.map(item=>item.bindingId===scope.bindingId?scope:item);
     if(probe?.bindingId===scope.bindingId&&scope.readiness?.evidenceId&&scope.readiness.evidenceId!==probe.evidenceId)probe=null;

     state.bindingId=scope.bindingId;
     const annotationId=scope.provenance?.annotationAssetId;
     const [readiness,datasets,annotation]=await Promise.allSettled([
       live.api.readiness(modelVersion,scope),
       live.api.datasetOptions(projectId,modelVersion,scope.adapterVersionId),
       typeof annotationId==='string'&&annotationId?live.api.file(annotationId):null,
     ]);
     if(readiness.status==='fulfilled')state.readiness=readiness.value;
     else state.message||=readiness.reason.message;
     if(datasets.status==='fulfilled')state.datasets=datasets.value.items||[];
     if(annotation.status==='fulfilled'&&annotation.value?.projectId===projectId&&
        annotation.value.assetId===annotationId&&annotation.value.kind==='annotation')state.annotation=annotation.value;
   }catch(problem){
     state.message||=problem.message||'检查状态读取失败，请重试。';
     state.declarationFailed=!!revision&&!state.contract;
   }finally{
     state.pending=false;
     if(evidence===state&&screen==='work'&&!serverAction)render();
   }
 }

 function sameLiveBinding(value,selected){
   return value?.projectId===projectId&&value.modelVersionId===versionId&&value.adapterVersionId===revisionId&&
     value.bindingId===selected?.bindingId&&value.datasetVersionId===selected?.datasetVersionId;
 }

 function latestProbe(binding){
   if(binding&&probe?.bindingId===binding.bindingId)return probe;
   const last=binding?.readiness;
   return last?.evidenceId?last:null;
 }

 function probeLabel(result){
   if(!result)return '尚未预运行';
   return result.valid===true?'预运行通过':'预运行未通过';
 }

 function revisionRunLabel(run){
   if(!run)return '尚未预运行';
   return {queued:'排队中',running:'正在预运行…',succeeded:run.result?.valid===true?'样例链路通过':'预运行未通过',failed:'预运行未通过'}[run.status];
 }

 function runtimeReady(binding){
   return !!binding&&!binding.disabled&&!version.disabled&&!evidence?.pending&&evidence?.bindingId===binding.bindingId&&
     evidence?.readiness?.available===true&&binding.readiness?.valid===true&&binding.adapterVersionId===revisionId;
 }

 function necessaryCheckPassed(declaration,binding){
   const context=evidence?.revisionContext;
   return !version.disabled&&!evidence?.declarationFailed&&
     (context?context.checks.status==='passed':!!declaration||runtimeReady(binding));
 }

 function canUseLiveBinding(binding){
   return !evidence?.declarationFailed&&(!evidence?.revisionContext||revisionRunPassed(evidence))&&runtimeReady(binding)&&(oodUse?RegGaugeOODContract.isReady(binding):
     live.options.some(option=>option.modelVersionId===versionId&&option.adapterVersionId===binding.adapterVersionId&&option.selectable&&option.executionSupported));
 }

 function liveValidationStatus(declaration,binding){
   const context=evidence?.revisionContext, run=evidence?.revisionRun;
   if(evidence?.pending||declaration&&!evidence)return '正在读取校验状态';
   if(canUseLiveBinding(binding))return '可用';
   if(context?revisionRunPassed(evidence):runtimeReady(binding))return '样例链路通过';
   if(run&&!run.terminal)return revisionRunLabel(run);
   if(evidence?.declarationFailed)return '校验状态读取失败';
   if(necessaryCheckPassed(declaration,binding))return '待预运行';
   return context?'检查未通过':'未就绪';
 }

 function reusableBindings(){
   if(revisionWorkflow()||role==='viewer'||version.disabled||!version.identity||selectedBinding()||
      version.draft?.hash||version.revisions.length||version.legacyAdapterVersionIds?.length)return [];
   return live.bindings.filter(item=>item.projectId===projectId&&item.modelVersionId!==versionId&&
     item.modelIdentity===version.identity&&item.reuseAllowed&&!item.disabled);
 }

 function reuseForm(){
   const sources=reusableBindings();
   if(!sources.length)return '';
   return `<form id="contractReuseForm" class="form-section">
     <h3>复用已验证的运行绑定</h3>
     <label class="adapt-field"><span>来源运行协议</span><select name="binding" required ${serverAction?'disabled':''}>
       <option value="">选择来源</option>
       ${sources.map(item=>`<option value="${esc(item.bindingId)}">${esc(item.modelName)} · ${esc(item.modelVersionLabel)} · ${esc(item.sampleCount)} 个样本</option>`).join('')}
     </select></label>
     <details class="model-contract-example" id="reuseProtocol" open hidden>
       <summary>来源协议与模型摘要</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere"></pre>
     </details>
     <div class="actions"><label><input name="confirmed" type="checkbox" required disabled> 已核对输入、输出和类别映射</label>
       <button class="primary" disabled>复用运行绑定</button></div>
   </form>`;
 }

 function bindReuseForm(form){
   const sourceSelect=form.elements.namedItem('binding');
   const confirmation=form.elements.namedItem('confirmed');
   const createButton=form.querySelector('button');
   const protocol=form.querySelector('#reuseProtocol');
   sourceSelect.addEventListener('change',()=>{
     const source=reusableBindings().find(item=>item.bindingId===sourceSelect.value);
     protocol.hidden=!source;
     protocol.querySelector('pre').textContent=source?JSON.stringify({
       modelIdentity:source.modelIdentity,protocol:source.protocol,classes:source.classes,
     },null,2):'';
     confirmation.checked=false;
     confirmation.disabled=!source;
     createButton.disabled=true;
   });
   confirmation.addEventListener('change',()=>{createButton.disabled=!confirmation.checked;});
   form.addEventListener('submit',event=>{
     event.preventDefault();
     void reuseBinding(form);
   });
 }

 async function reuseBinding(form){
   const data=new FormData(form);
   const source=reusableBindings().find(item=>item.bindingId===data.get('binding'));
   if(!source||!data.get('confirmed'))return;
   await performLive('正在建立绑定…',async()=>{
     const latest=await live.api.binding(source.bindingId);
     if(latest.projectId!==projectId||latest.disabled||!latest.reuseAllowed||
        latest.modelIdentity!==version.identity||latest.bindingSha256!==source.bindingSha256){
       throw Error('来源运行协议已变化，请刷新状态后重新选择。');
     }
     const result=await live.api.reuseRuntime(versionId,{
       sourceBindingId:latest.bindingId,expectedSourceSha256:latest.bindingSha256,
       expectedModelIdentity:version.identity,confirmProtocol:true,
     });
     live.bindings.push(result);
     load(versionId,result.adapterVersionId);
     bindingId=result.bindingId;
     await readLiveEvidence();
     toast('运行绑定已建立。');
   });
 }

 function verificationRow(index,title,detail,status,tone){
   return `<div class="check-item"><span class="step-circle">${tone==='green'?'✓':index}</span>
      <div><strong>${title}</strong><p>${esc(detail)}</p></div>${tag(status,tone)}</div>`;
 }

 function necessaryChecks(declaration,binding,result,ready,checkPassed){
   const config=declaration?.config||{};
   const protocol=binding?.protocol||{};
   const identity=declaration?.identity||binding?.modelIdentity;
   const declared=checkPassed&&(!!declaration||!!identity);
   // A runtime binding is registered by the server before its first sample run; it is not waiting for a manual check.
   const registered=!!binding&&!declaration&&!checkPassed;
   const pending=registered?['已登记','neutral']:['待检查','neutral'];
   const resources=[config.environment,Number.isFinite(config.cpu)?config.cpu+' 核':'',
     Number.isFinite(config.memory)?config.memory+' GB':'',Number.isFinite(config.gpu)?config.gpu+' GPU':''].filter(Boolean);
   const runtime=typeof result?.facts?.runtime==='string'?result.facts.runtime:'';
   const fields=[config.inputName||protocol.input_layout,config.outputParser||protocol.output_format].filter(Boolean);
   const categories=Object.values(config.mapping||protocol.class_mapping||{}).filter(item=>typeof item==='string');
   const description=[fields.join(' → '),categories.length?[...new Set(categories)].join(' / ')+' 类别映射':''].filter(Boolean).join(' · ');
   return [
     verificationRow(1,'配置与身份声明',
       declared?(version.identityLocked?'模型身份已锁定。配置声明已由服务器校验。':'服务器已校验配置与模型身份声明。'):
         registered?'运行绑定已登记模型身份与 ONNX 文件，运行样例后确认。':'核对必填配置、摘要格式与模型身份。',
       ...(declared?['通过','green']:pending)),
     verificationRow(2,'环境与资源',
       [resources.length?'登记配置 '+resources.join(' · '):'',runtime?'预运行环境 '+runtime:'',
         ready?'当前样例链路已验证。':checkPassed?'资源声明已校验，实际运行情况由样例预运行确认。':
           registered?'由服务器的 ONNX CPU 执行器运行，运行样例后确认。':'待校验资源声明。'].filter(Boolean).join('。'),
       ...(checkPassed?['通过','green']:pending)),
     verificationRow(3,'容器调用契约',
       [description,ready?'当前绑定的推理调用已验证。':checkPassed?'输入、输出及类别映射声明已校验。':
         registered?'运行协议已登记，运行样例后验证输入、输出与类别映射。':'待验证输入、输出解析与类别映射。'].filter(Boolean).join('。'),
       ...(checkPassed?['通过','green']:pending)),
   ].join('');
 }

 function sampleChecks(binding,result,ready,running){
   const facts=result?.facts||{};
   const sampleCount=Number.isInteger(facts.sampleCount)?facts.sampleCount:null;
   const paired=ready&&sampleCount!=null&&facts.sampleInferenceVerified===true;
   const inference=ready&&facts.realModelInference===true;
   const metricLink=ready&&facts.metrics&&typeof facts.metrics==='object'&&Object.keys(facts.metrics).length>0;
   const state=complete=>complete?['通过','green']:running?['进行中','teal']:
     result?.valid===false?['待处理','amber']:['待检查','neutral'];
   return [
     verificationRow(1,'样例与标注',paired?`本次回执确认 ${sampleCount} 条样例。`:
       binding?`绑定已登记 ${binding.sampleCount} 条样例，配对结果以预运行回执为准。`:'等待登记样例版本和真值标注。',...state(paired)),
     verificationRow(2,'输入转换与推理',inference?'服务器已完成真实样例推理。':
       facts.message||facts.code||'按当前绑定核对输入转换和模型输出。',...state(inference)),
     verificationRow(3,'指标链路',metricLink?'服务器已返回样例指标计算记录。':'等待服务器返回样例指标计算记录。',...state(metricLink)),
   ].join('');
 }

 function draftSampleOptions(){
   return (draftSamples||[]).map(item=>`<option value="${esc(item.datasetVersionId)}">${esc([item.name,item.version].filter(Boolean).join(' '))}</option>`).join('');
 }

 async function readDraftSamples(){
   draftSamples=[];
   try{
     const manifests=await live.allPages(page=>live.api.manifests(projectId,page));
     draftSamples=manifests.filter(item=>item.projectId===projectId&&item.datasetVersionId);
     const list=$('contractDraftSamples');
     if(list)list.innerHTML=draftSampleOptions();
   }catch{
     // A known project dataset version can still be entered if its list is unavailable.
   }
 }

 function sampleFields(choices,binding,result,ready,declaration){
   if(editable())return `<div class="adapt-form-grid verification-sample-fields">
     ${field('样例版本 ID','sampleSet',{list:'contractDraftSamples',hint:'选择本项目的数据版本，或填写已接入图片和标注的数据版本 ID。'})}
     <datalist id="contractDraftSamples">${draftSampleOptions()}</datalist>
     ${field('真值标注','annotation',{options:[['none','暂未关联真值'],['complete','已配齐真值标注'],['missing','标注有缺失']]})}
   </div>`;
   const details=item=>evidence?.datasets?.find(option=>option.datasetVersionId===item.datasetVersionId);
   const label=item=>{
     const option=details(item);
     return [option?`${option.name} ${option.versionLabel||''}`.trim():'数据版本 '+item.datasetVersionId.slice(0,8),
       Number.isInteger(item.sampleCount)?item.sampleCount+' 张':'',item.disabled?'已停用':''].filter(Boolean).join(' · ');
   };
   const manifest=evidence?.manifest;
   const sampleSet=declaration?.config?.sampleSet;
   const declaredSample=manifest?[manifest.name,manifest.version,
     Number.isInteger(manifest.sampleCount)?manifest.sampleCount+' 张':''].filter(Boolean).join(' · '):sampleSet;
   const annotationCount=evidence?.annotation?.status==='stored'?evidence.annotation.validation?.annotations?.sampleCount:null;
   const verifiedCount=ready&&result?.facts?.sampleInferenceVerified===true?result.facts.sampleCount:null;
   const paired=Number.isInteger(binding?.sampleCount)&&[annotationCount,verifiedCount].includes(binding.sampleCount);
   const manifestTotal=manifest?.sampleCount, missing=manifest?.missingAnnotationCount;
   const manifestPaired=Number.isInteger(manifestTotal)&&manifestTotal>0&&Number.isInteger(missing)&&missing>=0&&missing<=manifestTotal;
   const declaredAnnotation={complete:'声明标注完整',missing:'声明标注有缺失'}[declaration?.config?.annotation];
   const context=evidence?.revisionContext, sample=context?.sampleVersion;
   const annotation=context?(sample?`检测框标注 · ${context.groundTruthPairCount} / ${context.sampleCount} 配对`:'当前修订未登记真值标注'):binding?[
     evidence?.annotation?.fileName||binding.provenance?.annotationFormat||binding.protocol?.annotation_format||'沿用绑定标注',
     paired?`${binding.sampleCount} / ${binding.sampleCount} 配对`:''
   ].filter(Boolean).join(' · '):manifestPaired?`检测框标注 · ${manifestTotal-missing} / ${manifestTotal} 配对`:
     declaredAnnotation||'当前修订未登记真值标注';
   return `<div class="adapt-form-grid verification-sample-fields">
     <label class="adapt-field"><span>样例版本</span>
       <select id="contractRuntimeBinding" ${context||choices.length<2||serverAction||evidence?.pending?'disabled':''}>
         ${context?`<option value="${esc(sample?.id||'')}">${esc(sample?`${sample.name} ${sample.version} · ${context.sampleCount} 张`:'当前修订未登记样例')}</option>`:
           choices.length?choices.map(item=>`<option value="${esc(item.bindingId)}" ${binding?.bindingId===item.bindingId?'selected':''}>${esc(label(item))}</option>`).join(''):
           `<option value="${esc(sampleSet||'')}">${esc(declaredSample||'当前修订未登记样例')}</option>`}
       </select>
     </label>
     <label class="adapt-field"><span>真值标注</span><select id="contractTruthAnnotation" disabled>
       <option>${esc(annotation)}</option></select></label>
   </div>`;
 }

 function liveVerification(){
   const declaration=evidence?.contract||rev();
   const context=evidence?.revisionContext, revisionRun=evidence?.revisionRun;
   const binding=selectedBinding(), result=context?revisionRun?.result:latestProbe(binding);
   const running=serverAction==='正在预运行…'||!!revisionRun&&!revisionRun.terminal;
   const checking=!!evidence?.pending||['正在提交…','正在读取状态…'].includes(serverAction);
   const ready=context?revisionRunPassed(evidence):runtimeReady(binding);
   const checkPassed=necessaryCheckPassed(declaration,binding);
   const checkLabel=checking?'正在检查…':evidence?.declarationFailed?'校验状态读取失败':checkPassed?'已通过':
     context?'未通过':binding?'已登记运行协议':'待提交声明';
   const canRun=(context?context.canStart&&evidence.revisionHistoryLoaded:binding?!binding.disabled:checkPassed)&&
     !version.disabled&&role!=='viewer'&&!serverAction&&!evidence?.pending&&!evidence?.declarationFailed&&!running;
   const checkColor=checking?'teal':checkPassed?'green':context?'red':'neutral';
   const runLabel=serverAction==='正在预运行…'?'正在提交预运行…':context?
     (revisionRun?.result?.valid&&!ready?'需重新预运行':revisionRunLabel(revisionRun)):
     ready?'样例链路通过':result?.valid&&!checking?'需核对当前预运行':probeLabel(result);
   const runColor=running?'teal':ready?'green':revisionRun?.status==='failed'||result&&!result.valid?'red':checkPassed||result?'amber':'neutral';
   const problem=result?.facts?.message||result?.errorCode||result?.facts?.code||result?.code;
   const choices=revisionBindings();
   const canRegister=role!=='viewer'&&!version.disabled;
   // A frozen revision whose check reported missing items can still be fixed by binding the ONNX file to a new model version.
   const showBindingAction=!oodUse&&!checkPassed&&(!revisionWorkflow()&&!context||!!context?.missingItems?.length);
   const registerButton=canRegister?`<button id="newRuntimeBinding" type="button" data-action="registerRuntime" ${serverAction||evidence?.pending?'disabled':''}>建立运行绑定</button>`:'';
   const summary=evidence?.declarationFailed?'请重新读取当前冻结修订的校验状态。':
     checkPassed?(context?'配置、环境与样例执行协议已通过检查。':'配置、资源与调用契约声明已通过检查。'):
     context?'请处理下方服务器返回的待补事项。':
     binding?'服务器已登记所选修订的运行协议。下一步运行样例，通过后可用于用例执行。':'提交后，服务器校验身份和契约字段并冻结修订。';
   const bindingMessage=binding
     ?binding.disabled?'运行绑定已停用。':`${binding.sampleCount} 个样本 · ${(binding.classes||[]).join('、')}`
     :'等待样例预运行。';
   const testedSamples=result?.facts?.sampleCount;
   return `
     ${revisionId==='draft'&&version.draft&&!declaration?`<div class="notice"><strong>提交检查将冻结当前草稿</strong><p>提交前核对模型身份、输入输出和运行资源。</p></div>`:''}
     <div class="check-overview">
       <div class="check-summary">${tag(checkLabel,checkColor)}<h3>必要检查</h3><strong>${checkLabel}</strong>
         <p>${summary}</p>${context?.checks.batchId?`<p>检查批次 ${esc(context.checks.batchId)}</p>`:
           declaration?`<p>修订 r${esc(declaration.revisionNo)} · ${esc(fmt(declaration.frozenAt))}</p>`:''}
       </div>
       <div class="check-summary">${tag(runLabel,runColor)}<h3>样例预运行</h3><strong>${runLabel}</strong>
         <p>${ready&&Number.isInteger(testedSamples)?(context?`${esc(testedSamples)} 张样例推理通过`:`${esc(testedSamples)} / ${esc(binding.sampleCount)} 样例链路通过`):
           checkPassed&&!result?'必要检查已通过，下一步运行样例。':esc(bindingMessage)}</p>
         ${revisionRun?`<p>预运行批次 ${esc(revisionRun.preRunId)}</p>`:result?.evidenceId?`<p>预运行回执 ${esc(result.evidenceId)}</p>`:''}
       </div>
     </div>
     <div class="batch-tabs">
       <button data-batch-tab="check" aria-pressed="${batchTab==='check'}">检查进度</button>
       <button data-batch-tab="pre" aria-pressed="${batchTab==='pre'}">预运行进度</button>
       <button class="ghost" data-action="history">全部记录 ↗</button>
     </div>
     ${evidence?.message?`<div class="notice warning" role="status">${esc(evidence.message)}</div>`:''}
     ${evidence?.pollMessage?`<div class="notice warning" role="status">${esc(evidence.pollMessage)}${evidence.pollPaused?' 可重新打开当前修订查询批次。':''}</div>`:''}
     <div class="check-list">${batchTab==='check'?necessaryChecks(declaration,binding,result,ready,checkPassed):sampleChecks(binding,result,ready,running)}</div>
     <section class="form-section">
       <div class="subline"><h3>预运行样例与标注</h3>
         <div class="actions">
           ${showBindingAction?registerButton:''}
           <button id="startPreRun" class="primary" data-action="pre" ${canRun?'':'disabled'}>${running?runLabel:revisionRun||result?'重新预运行':'运行样例'}</button>
         </div>
       </div>
       ${sampleFields(choices,binding,result,ready,declaration)}
       ${!result?`<div class="result-note">${context?'预运行使用当前样例版本中的首张配对样本。':'预运行验证输入、输出、标签与指标计算契约。'}<br>正式评价指标在用例执行后生成。</div>`:''}
       ${context?.missingItems.length?`<div class="notice warning" role="status"><strong>预运行待补事项</strong><ul>${context.missingItems.map(item=>
         `<li><span>${esc(item.message)}</span>${item.action?`<p>${esc(item.action)}</p>`:''}${item.mismatchedFields?.length?`<p>${esc(item.mismatchedFields.join('、'))}</p>`:''}</li>`).join('')}</ul></div>`:''}
       ${evidence?.preRunMessage?`<p class="notice warning" role="status">${esc(evidence.preRunMessage)}</p>`:''}
       ${oodUse&&(context?context.groundTruthPairCount<2:!binding||binding.sampleCount<2)?'<p class="notice warning">OOD 双组测试需要至少两张带真值标注的样例。</p>':''}
       ${result?`<div class="result-note" role="status">
         <strong>${runLabel}</strong>
         ${result.at?`<p>记录时间 ${esc(fmt(result.at))}</p>`:''}
         ${result.facts?.sampleCount!=null?`<p>实际验证 ${esc(result.facts.sampleCount)} 个样本</p>`:''}
         ${problem?`<p>${esc(problem)}</p>`:''}
         ${result.facts?`<details><summary>查看预运行证据</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(JSON.stringify(result.facts,null,2))}</pre></details>`:''}
       </div>`:''}
       ${result?.valid===true&&evidence?.readiness?.available===false?'<p class="notice warning">服务器尚未确认当前运行绑定就绪。</p>':''}
     </section>
     ${reuseForm()}`;
 }

 function openRuntimeBinding(){
   if(!live||oodUse||role==='viewer'||version.disabled)return;
   if(typeof live.api.nativeRuntime!=='function'||typeof live.api.importCoco!=='function'){
     toast('请刷新当前页面后建立运行绑定。');return;
   }
   const allowCurrent=!version.draft?.hash&&!version.revisions.length&&
     !version.legacyAdapterVersionIds?.length&&!versionBindings(versionId).length&&
     ['detection','detection2d'].includes(version.taskType)&&/^onnx$/i.test(version.format)&&
     /^sha256:[0-9a-f]{64}$/.test(version.identity||'');
   RegGaugeRuntimeBinding.open({live,projectId,model,version,allowCurrent,modal,onBound(binding){
     const url=new URL(location.href);
     url.searchParams.delete('view');
     url.searchParams.set('revision',binding.adapterVersionId);
     url.searchParams.set('binding',binding.bindingId);
     url.searchParams.set('project',projectId);
     url.searchParams.set('version',binding.modelVersionId);
     url.searchParams.set('step','3');
     location.assign(url.href);
   }});
 }

 function liveAside(){
   const declaration=evidence?.contract||rev();
   const context=evidence?.revisionContext, revisionRun=evidence?.revisionRun;
   const binding=selectedBinding(), result=latestProbe(binding);
   const available=context?revisionRunPassed(evidence):runtimeReady(binding);
   const checkPassed=necessaryCheckPassed(declaration,binding);
   const usable=canUseLiveBinding(binding);
   const running=!!revisionRun&&!revisionRun.terminal;
   const environment=context?[context.environment.declaredEnvironment,context.environment.provider].filter(Boolean).join(' / '):
     cfg.environment||runtimeText(result?.facts?.runtime);
   const identitySaved=Boolean(version.identity||binding?.modelIdentity);
   const revisionSaved=!!declaration||!!runtimeRevision();
   return `<section class="panel">
     <header class="aside-header"><h2>契约校验状态</h2><span class="aside-current-chip">当前修订</span></header>
     <div class="aside-body">
       <div id="readinessValue" class="readiness-title ${usable?'ready':'pending'}">${liveValidationStatus(declaration,binding)}</div>
       <p>${oodUse&&available&&!usable?'OOD 双组测试需要至少两张已标注样本和可用的预运行结果。':available?'当前契约修订已通过样例预运行。':
         running?'服务器正在处理当前修订的预运行批次。':checkPassed?'必要检查已通过，请执行当前修订的样例预运行。':
         context?'请处理服务器返回的预运行待补事项。':evidence?.message?esc(evidence.message):'提交契约声明以完成必要检查。'}</p>
       <ul class="readiness-checks">
         <li class="${identitySaved?'done':''}"><i>${identitySaved?'✓':'1'}</i>${version.identityLocked?'模型身份已锁定':'模型身份登记'}</li>
         <li class="${revisionSaved?'done':''}"><i>${revisionSaved?'✓':'2'}</i>${declaration?'契约修订已冻结':'运行契约登记'}</li>
         <li class="${checkPassed?'done':''}"><i>${checkPassed?'✓':'3'}</i>必要检查通过</li>
         <li class="${available?'done':''}"><i>${available?'✓':'4'}</i>当前上下文预运行通过</li>
       </ul>
       <button class="primary" data-action="use" id="useAdaptation" ${usable&&role!=='viewer'&&!serverAction?'':'disabled'}>${taskId?'使用此契约修订并返回项目配置':'用于用例执行'}</button>
       <div class="aside-identity">
         <div><span>环境</span><strong>${esc(environment||'—')}</strong></div>
         <div><span>配置修订</span><strong>${declaration?'r'+esc(declaration.revisionNo??declaration.number):runtimeRevision()?'运行契约':revisionId==='draft'?'草稿':'—'}</strong></div>
         <div><span>检查批次</span><strong>${esc((context?context.checks.batchId:declaration?.id)||'—')}</strong></div>
         <div><span>预运行批次</span><strong>${esc((context?revisionRun?.preRunId:result?.evidenceId)||'—')}</strong></div>
       </div>
     </div>
   </section>`;
 }

 async function showLiveRecords(){
   const state=evidence;
   if(state?.revisionContext){
     await performLive('正在读取记录…',async()=>{
       const records=await live.allPages(page=>live.api.revisionPreRuns(versionId,revisionId,page));
       const check=state.revisionContext.checks;
       const rows=records.filter(record=>matchesRevision(state,record)).map(record=>
         `<tr><td>${esc(revisionRunLabel(record))}</td><td>${esc(fmt(record.finishedAt||record.createdAt))}</td><td class="mono">${esc(record.preRunId)}</td></tr>`);
       if(check.batchId)rows.unshift(`<tr><td>必要检查 · ${check.status==='passed'?'已通过':'未通过'}</td><td>${esc(fmt(check.checkedAt))}</td><td class="mono">${esc(check.batchId)}</td></tr>`);
       modal('检查与预运行记录',`<div class="table-wrap"><table class="record-table">
         <thead><tr><th>服务器记录</th><th>时间</th><th>批次</th></tr></thead>
         <tbody>${rows.join('')||'<tr><td colspan="3">暂无服务器记录</td></tr>'}</tbody></table></div>`);
     });
     return;
   }
   const binding=selectedBinding(), result=latestProbe(binding);
   const rows=version.revisions.slice().reverse().map(item=>
     `<tr><td>契约修订 r${esc(item.revisionNo)}</td><td>${esc(fmt(item.frozenAt))}</td><td class="mono">${esc(item.id)}</td></tr>`);
   const recorded=new Map(versionBindings(versionId).map(item=>[item.bindingId,item.readiness]).filter(([,receipt])=>receipt?.evidenceId));
   if(result?.evidenceId)recorded.set(binding.bindingId,result);
   rows.unshift(...[...recorded].map(([id,receipt])=>
     `<tr><td>${probeLabel(receipt)}<small>绑定 ${esc(id)}</small></td><td>${esc(fmt(receipt.at))}</td><td class="mono">${esc(receipt.evidenceId)}</td></tr>`));
   modal('检查与预运行记录',`<div class="table-wrap"><table class="record-table">
     <thead><tr><th>服务器记录</th><th>时间</th><th>编号</th></tr></thead>
     <tbody>${rows.join('')||'<tr><td colspan="3">暂无服务器记录</td></tr>'}</tbody></table></div>`);
 }

 function openLiveContractDrawer(drawer){
   const binding=selectedBinding(), result=latestProbe(binding), revision=evidence?.contract||rev();
   const isDraft=revisionId==='draft', workflow=revisionWorkflow();
   const revisionLabel=revision?'已冻结 · r'+(revision.revisionNo??revision.number):isDraft?'编辑草稿':'未配置';
   const identityLabel=version.disabled?'已停用':version.identityLocked?'已锁定':version.identity?'已登记':'待登记';
   const status=liveValidationStatus(revision,binding);
   const statusTone=['可用','样例链路通过'].includes(status)?'green':status.includes('失败')||status==='检查未通过'?'red':'amber';
   const canEdit=role!=='viewer'&&!version.disabled;
   const draftExists=hasUnfrozenDraft();
   if(!drawer.open)contractDrawerOpener=document.activeElement;
   drawer.dataset.validationStatus=status;
   $('contractDrawerTitle').textContent=`契约说明与记录 · ${model.name} ${version.label}`;
   $('contractDrawerBody').innerHTML=`<section class="contract-drawer-section contract-drawer-intro"><h3>什么是契约校验</h3>
     <p>契约校验核对模型身份、输入输出映射和运行资源。样例预运行检查所选版本能否按登记的运行协议完成推理。</p>
   </section><section class="contract-drawer-section"><h3>当前状态</h3>
     <dl class="contract-drawer-details">
       <div><dt>模型身份</dt><dd>${tag(identityLabel,version.identity&&!version.disabled?'green':'neutral')}</dd><p>模型身份锁定后，变更权重需登记新版本。</p></div>
       <div><dt>契约修订</dt><dd>${tag(revisionLabel,revision?'teal':'neutral')}</dd><p>${isDraft?'提交检查时冻结当前配置。':'修改冻结配置时，请新建契约修订。'}</p></div>
       <div><dt>验证状态</dt><dd>${tag(status,statusTone)}</dd><p>${esc(evidence?.message||(
         status==='检查未通过'?'请处理检查页中的待补事项。':status==='待预运行'?'必要检查已通过，请运行当前修订的样例。':
         ['可用','样例链路通过'].includes(status)?'当前修订的样例预运行已通过。':'配置完成后执行必要检查和样例预运行。'))}</p></div>
       ${workflow?'':`<div><dt>运行绑定</dt><dd>${esc(binding?.bindingId||'待绑定')}</dd></div>
         <div><dt>样例预运行</dt><dd>${tag(probeLabel(result),result?.valid?'green':result?'red':'neutral')}</dd></div>`}
     </dl>
   </section><section class="contract-drawer-section"><h3>${isDraft?'草稿状态':'修订操作'}</h3>
     <p>${revision?`当前查看冻结的 r${esc(revision.revisionNo??revision.number)}。每次检查都可生成新的批次记录。`:
       '配置保存到草稿，提交检查后生成冻结修订。'}</p>
     <div class="contract-drawer-actions">
       ${!isDraft&&canEdit?draftExists?'<button data-action="draft">继续已有草稿</button>':
         '<button data-action="copyRevision">新建契约修订</button>':''}
       ${revision?'<button class="ghost" data-action="diff">查看修订差异</button>':''}
       <button class="ghost" data-action="history">查看服务器记录</button>
       ${!workflow&&canEdit?'<button class="ghost" data-action="registerRuntime">管理运行绑定</button>':''}</div>
   </section>${taskId?`<section class="contract-drawer-section"><h3>来源项目配置</h3><p class="mono">${esc(taskId)}</p>
     <div class="contract-drawer-actions"><button class="ghost" data-action="returnConfig">← 返回项目配置</button></div></section>`:''}`;
   if(!drawer.open){
     drawer.showModal();
     drawer.querySelector('[data-contract-drawer-close]')?.focus({preventScroll:true});
   }
 }

 function hasUnfrozenDraft(){
   const draft=version.draft;
   return !!draft?.hash&&!version.revisions.some(item=>item.id===draft.frozenRevisionId&&item.hash===draft.hash);
 }

 async function compareLiveRevision(){
   const revision=rev();
   if(!revision)return;
   const number=revision.revisionNo??revision.number;
   const previous=version.revisions.filter(item=>(item.revisionNo??item.number)<number).at(-1);
   if(!previous){modal('查看修订差异','<p>当前是该模型版本的首份冻结修订。</p>');return;}
   await performLive('正在读取修订差异…',async()=>{
     const compared=await live.api.compareContracts(versionId,previous.id,revision.id);
     if(compared.modelVersionId!==versionId||compared.revisionA!==previous.id||compared.revisionB!==revision.id){
       throw Error('服务器返回的比较结果与所选修订不一致。');
     }
     const value=entry=>entry==null?'—':typeof entry==='string'?entry:JSON.stringify(entry);
     modal('查看修订差异',`<p class="dialog-description">r${esc(previous.revisionNo??previous.number)} → r${esc(number)}</p>
       <div class="table-wrap"><table class="record-table"><thead><tr><th>字段</th><th>上一修订</th><th>当前修订</th></tr></thead>
       <tbody>${compared.changes.map(change=>`<tr><td>${esc(change.path)}</td><td>${esc(value(change.old))}</td><td>${esc(value(change.new))}</td></tr>`).join('')||
         '<tr><td colspan="3">配置内容一致</td></tr>'}</tbody></table></div>`);
   });
 }

 async function runRevisionBatch(kind,state){
   if(kind==='check'){
     await performLive('正在读取状态…',async()=>{
       const context=await live.api.checkRevision(versionId,revisionId);
       updateRevisionContext(state,context);
       state.pollPaused=false;
       state.pollMessage='';
       batchTab='check';
       if(!state.revisionHistoryLoaded)await readLiveEvidence();
     });
     return;
   }
   if(!state.revisionContext.canStart||!state.revisionHistoryLoaded||state.revisionRun&&!state.revisionRun.terminal)return;
   await performLive('正在预运行…',async()=>{
     let record;
     try{
       record=await live.api.startRevisionPreRun(projectId,live.session.user.id,versionId,revisionId);
     }catch(problem){
       if(problem.code!=='REVISION_PRE_RUN_NOT_READY'||!problem.details?.context)throw problem;
       updateRevisionContext(state,problem.details.context);
       batchTab='check';
       return;
     }
     updateRevisionRun(state,record);
     updateRevisionContext(state,record.context);
     state.readiness=null;
     state.pollMessage='';
     state.pollPaused=false;
     batchTab='pre';
     if(record.terminal)await readRevisionBinding(state);
   });
 }

 async function runLiveBatch(kind){
   if(evidence?.revisionContext)return runRevisionBatch(kind,evidence);
   if(rev()&&!evidence?.contract){
     await performLive('正在读取状态…',()=>readLiveEvidence(kind==='check'));
     if(evidence?.revisionContext)return runRevisionBatch(kind,evidence);
     if(!evidence?.contract||kind==='check')return;
   }
   if(kind==='pre'){
     await performLive('正在预运行…',async()=>{
       let selected=selectedBinding();
       if(!selected){
         await readLiveEvidence(true);
         selected=selectedBinding();
         if(!selected){
           if(!evidence.message)evidence.preRunMessage='当前契约修订没有可运行的样例。准备好该修订的样例版本和真值标注后，请重新运行。';
           return;
         }
       }
       if(selected.disabled)throw Error('所选样例版本已停用，请选择当前修订下可用的样例版本。');
       const binding=await live.api.binding(selected.bindingId);
       if(binding.disabled||!sameLiveBinding(binding,selected)){
         throw Error('运行绑定已变化，请刷新状态后重试。');
       }
       probe=await live.api.probeRuntime(binding.bindingId,binding.bindingSha256);
       batchTab='pre';
       await readLiveEvidence();
       try{
         live.options=(await live.api.modelOptions(projectId)).items;
       }catch(problem){
         if(evidence&&!evidence.message)evidence.message=problem.message;
       }
     });
     return;
   }
   if(revisionId!=='draft'||(selectedBinding()&&!version.draft?.hash)){
     await performLive('正在读取状态…',()=>readLiveEvidence(true));
     return;
   }
   await performLive('正在提交…',async()=>{
     if(!version.draft.hash||dirty())await persistLiveDraft();
     const {revision,hash,frozenRevisionId}=version.draft;
     const alreadyFrozen=version.revisions.some(item=>item.id===frozenRevisionId&&item.hash===hash);
     const frozen=alreadyFrozen
       ?await live.api.contract(versionId,frozenRevisionId)
       :await live.api.freezeContract(versionId,{expectedRevision:revision,expectedHash:hash});
     const persisted={
       ...frozen,number:frozen.revisionNo,at:frozen.frozenAt,
       config:contractForm(frozen.config),checks:[],preRuns:[],
     };
     // Freezing advances the server draft revision; sync it so the next draft save is not rejected with 412.
     const latest=await live.api.version(versionId).catch(()=>null);
     if(latest?.id===versionId&&latest.projectId===projectId&&latest.draft)version.draft={...latest.draft,config:contractForm(latest.draft.config)};
     else version.draft.frozenRevisionId=frozen.id;
     version.revisions=[...version.revisions.filter(item=>item.id!==frozen.id),persisted]
       .sort((a,b)=>a.revisionNo-b.revisionNo);
     load(versionId,frozen.id);
     step=3;batchTab='check';
     const currentURL=new URL(location.href);
     currentURL.searchParams.delete('view');
     currentURL.searchParams.set('version',versionId);
     currentURL.searchParams.set('project',projectId);
     currentURL.searchParams.set('revision',frozen.id);
     currentURL.searchParams.set('step','3');
     history.replaceState(history.state,'',currentURL);
     await readLiveEvidence();
     if(evidence?.revisionContext)updateRevisionContext(evidence,await live.api.checkRevision(versionId,revisionId));
     toast('契约修订已冻结。');
   });
 }
 try{M.read();if(!entry.get('version')){const m=M.read().models.find(m=>m.project===projectId&&m.versions.length);if(m){versionId=m.versions[0].id;load(versionId);}else{model=null;screen='list';}}else load(versionId,entry.get('revision'));}catch(e){error='无法读取模型记录。请检查本机数据后重新打开页面。';}
 function refresh(){const x=M.get(versionId);if(x){model=x.model;version=x.version;}}
 function toast(s){clearTimeout(toastTimer);$('toast').textContent=s;$('toast').hidden=false;toastTimer=setTimeout(()=>$('toast').hidden=true,2800);}
 function fmt(s){return s?new Date(s).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}):'—';}
 function errors(){const list=[],add=(field,msg,at=1)=>list.push({field,msg,step:at});if(!/^sha256:[a-f0-9]{64}$/i.test(identity))add('identity','请填写 sha256: 加 64 位十六进制的模型身份声明。');if(!/^registry\.demo\.local\/[^\s]+$/.test(cfg.image))add('image','请选择受控演示仓库 registry.demo.local 下的镜像引用。');for(const [key,values]of Object.entries({environment:['ENV-DEMO-001','ENV-DEMO-CPU'],layout:['NCHW'],color:['RGB'],preprocess:['adapter','model'],resize:['letterbox'],normalization:['0..1'],outputParser:['detections-v1'],coordinates:['xyxy'],oodOutput:['none','score','reject'],oodScoreDirection:['higher','lower'],fallbackInterface:['none','available'],sampleSet:['SAMPLESET-DEMO-001'],annotation:['complete','missing','none']}))if(!values.includes(cfg[key]))add(key,'配置值不在当前契约修订支持范围内。',key==='environment'?2:3);if(cfg.oodOutput==='score'&&!/^[a-zA-Z_]\w*(\.[a-zA-Z_]\w*)*$/.test(cfg.oodScoreField))add('oodScoreField','填写合法的未知分数输出字段路径。',3);if(cfg.oodOutput==='reject'&&!/^[a-zA-Z_]\w*(\.[a-zA-Z_]\w*)*$/.test(cfg.rejectField))add('rejectField','填写合法的拒识输出字段路径。',3);if(!/^sha256:[a-f0-9]{64}$/i.test(cfg.imageDigest))add('imageDigest','镜像摘要应为 sha256: 加 64 位十六进制字符。');try{const a=JSON.parse(cfg.args);if(!Array.isArray(a)||!a.length||a.some(v=>typeof v!=='string'||!v.trim()))throw Error();}catch{add('args','启动入口必须是非空字符串数组，例如 ["python", "/app/predict.py"]。');}if(!/^[a-zA-Z_][\w]*$/.test(cfg.inputName))add('inputName','输入名称需为有效字段名。',2);if(!/^1,3,\d+,\d+$/.test(cfg.shape.replace(/\s/g,''))||cfg.shape.split(',').slice(2).some(n=>+n<1||+n>4096))add('shape','当前演示支持 1,3,H,W，H/W 为 1～4096 的整数。',2);for(const k of ['boxes','scores','labels'])if(!/^[a-zA-Z_]\w*(\.[a-zA-Z_]\w*)*$/.test(cfg[k]))add(k,'请填写合法的输出字段路径。',2);for(const id of ['0','1','2'])if(![...M.categoryDictionary.map(category=>category.id),'ignore'].includes(cfg.mapping[id]))add('mapping-'+id,'每个模型标签需要映射或明确忽略。',2);if(Object.values(cfg.mapping).includes('ignore')&&!cfg.ignoreReason.trim())add('ignoreReason','忽略标签时请说明依据。',2);for(const [key,min,max]of [['cpu',1,64],['memory',1,256],['gpu',0,8],['timeout',1,3600]])if(!Number.isInteger(Number(cfg[key]))||+cfg[key]<min||+cfg[key]>max)add(key,`演示配置中 ${key} 应为 ${min}～${max} 的整数。`,2);return list;}
 function field(label,key,opts={}){const id=opts.id||key,value=key==='identity'?identity:key.startsWith('mapping.')?cfg.mapping[key.slice(8)]:cfg[key],e=fieldIssue?.field===id?fieldIssue:showErrors?errors().find(x=>x.field===id):null,disabled=!editable()||!!serverAction||(key==='identity'&&version.identityLocked);const attrs=`id="${esc(id)}" ${key.startsWith('mapping.')?`aria-label="模型标签 ${esc(key.slice(8))} 的标准类别"`:''} data-field="${esc(key)}" ${disabled?'disabled':''} ${opts.required?'required':''} aria-describedby="${esc(id)}-hint ${esc(id)}-error" ${e?'aria-invalid="true"':''}`;return `<label class="adapt-field ${opts.full?'full':''}"><span>${label}${opts.required?'<i class="required">*</i>':''}</span>${opts.options?`<select ${attrs}>${opts.options.map(([v,t])=>`<option value="${esc(v)}" ${String(value)===String(v)?'selected':''}>${esc(t)}</option>`).join('')}</select>`:opts.area?`<textarea ${attrs} rows="${opts.rows||3}">${esc(value)}</textarea>`:`<input ${attrs} type="${opts.number?'number':'text'}" value="${esc(value)}" ${opts.list?'list="'+esc(opts.list)+'"':''}>`}<small id="${esc(id)}-hint">${opts.hint||''}</small><span id="${esc(id)}-error" class="field-error">${e?esc(e.msg):''}</span></label>`;}
 let contractOpenedFromList=false;
 function navigation(){return screen==='list'?P.nav(projectId,'models',role):'';}
 function revisionSelector(){
   const records=version.revisions.slice().reverse().map(r=>[r.id,`r${r.number} · 已冻结`]);
   if(live){
     const referenced=new Set(records.map(([id])=>id));
     for(const item of versionBindings(versionId)){
       if(!item.adapterVersionId||referenced.has(item.adapterVersionId))continue;
       referenced.add(item.adapterVersionId);
       records.push([item.adapterVersionId,`运行契约 · ${item.adapterVersionId.slice(0,8)}${item.disabled?' · 已停用':''}`]);
     }
   }
   if(version.draft)records.unshift(['draft','新修订草稿']);
   if(!records.length)records.push(['none','无可用修订']);
   return records.map(([id,label])=>`<option value="${esc(id)}" ${id===revisionId?'selected':''}>${esc(label)}</option>`).join('');
 }

 function syncContractLocation(){
   if(!live)return;
   const url=new URL(location.href), binding=selectedBinding();
   url.searchParams.set('project',projectId);
   if(screen==='list'){
     url.searchParams.set('view','list');
     for(const key of ['version','revision','step','binding'])url.searchParams.delete(key);
   }else{
     url.searchParams.delete('view');
     url.searchParams.set('version',versionId);
     url.searchParams.set('revision',revisionId);
     url.searchParams.set('step',String(step));
     if(binding)url.searchParams.set('binding',binding.bindingId);
     else url.searchParams.delete('binding');
   }
   if(url.href!==location.href)history.replaceState(history.state,'',url);
 }

 function identityCard(){
   return `<div class="identity-card"><span class="identity-glyph" aria-hidden="true">◇</span><div>
     <strong>${esc(model.name)} · ${esc(version.label)}</strong>
     <p>${esc([version.framework,version.format].filter(Boolean).join(' / '))} · 目标检测 · ${esc(model.owner||'')}</p>
   </div>${tag(version.identityLocked?'身份已锁定':'待锁定')}</div>`;
 }

 function mappingTable(mapping,{native=false}={}){
   const demoLabels=new Map(M.categoryDictionary.map((category,index)=>[String(index),category.id]));
   const keys=[...new Set([...(live&&!editable()||native?[]:demoLabels.keys()),...Object.keys(mapping)])];
   const options=[['','请选择映射'],...M.categoryDictionary.map(category=>[category.id,category.label]),['ignore','按契约忽略此输出类别']];
   return `<div class="table-wrap contract-mapping-wrap" tabindex="0" role="region" aria-label="模型输出类别映射">
     <table class="mapping-table"><thead><tr><th scope="col">模型标签 ID</th><th scope="col">模型标签名称</th><th scope="col">${native?'绑定标注类别':'平台统一类别'}</th></tr></thead>
       <tbody>${keys.map(key=>{
         const value=mapping[key];
         const allowed=value&&!options.some(([id])=>id===value)?[...options,[value,value]]:options;
         const control=native?`<label class="adapt-field"><span class="sr-only">模型标签 ${esc(key)} 的绑定标注类别</span>
           <select disabled><option>${esc(value||'未登记')}</option></select></label>`:
           field('','mapping.'+key,{id:'mapping-'+key,options:allowed});
         return `<tr><td class="mono">${esc(key)}</td><td>${esc(live?'—':demoLabels.get(key)||'—')}</td><td>${control}</td></tr>`;
       }).join('')||'<tr><td colspan="3">当前契约暂无类别映射记录。</td></tr>'}</tbody>
     </table>
   </div>`;
 }

 const ioSummary=()=>'<div class="flow-summary"><span>原始输入</span><b>→</b><span>适配预处理</span><b>→</b><span>模型推理</span><b>→</b><span>标准化输出</span></div>';

 function runtimeDetails(binding,kind){
   const p=binding.protocol||{};
   const fields=rows=>`<div class="adapt-form-grid">${rows.map(([label,value])=>
     `<label class="adapt-field"><span>${label}</span><input value="${esc(value??'未登记')}" readonly></label>`).join('')}</div>`;
   if(kind==='access')return identityCard()+fields([
     ['模型身份摘要声明',binding.modelIdentity||version.identity],['登记格式',version.format],
     ['运行绑定',binding.bindingId],['数据版本',binding.datasetVersionId],
   ])+'<p class="field-legend">当前运行契约随绑定登记。调整模型或样例后，可建立新的运行绑定。</p>';
   const facts=binding.readiness?.facts||{};
   const inputSize=Array.isArray(p.input_size)?p.input_size.join(' × '):p.input_size;
   return `${ioSummary()}<h3>输入与预处理</h3>
     ${fields([['输入字段',p.input_name],['输入形状',inputSize],['张量布局',p.input_layout?.toUpperCase()],
       ['颜色空间',p.color_space],['缩放策略',p.resize_mode],['归一化 / 缩放系数',p.scale]])}
     <section class="form-section"><div class="subline"><h3>输出解析与类别映射</h3>${tag('运行绑定')}</div>
       ${fields([['输出格式',p.output_format],['坐标格式',p.box_coordinates],['OOD 输出能力',p.oodOutput],
         ['回退状态接口',p.fallbackInterface]])}
       ${mappingTable(p.class_mapping||{},{native:true})}</section>
     <section class="form-section"><h3>运行环境与资源声明</h3>
       ${fields([['运行环境',runtimeText(facts.runtime)||p.environment],['单次调用超时（秒）',p.timeout],['所需 CPU（核）',p.cpu],
         ['所需内存（GB）',p.memory],['所需 GPU（张）',p.gpu]])}</section>`;
 }
 function sensorFromRecord(record){
   const d=record?.declaration;if(!d)return {};
   const f=d.stateFields||{},text=value=>value==null?'':String(value),example=phase=>(d.stateExamples||[]).find(item=>item.phase===phase)||{};
   const values=phase=>example(phase).values||{};
   return {cameraId:text(d.cameraId),faultStartSeconds:text(d.faultStartSeconds),faultDurationSeconds:text(d.faultDurationSeconds),
     recoveryObservationSeconds:text(d.recoveryObservationSeconds),signalGainLevel:text(d.signalGainLevel??5),
     validityField:text(f.validityField),statusField:text(f.statusField),normalStatus:text(f.normalStatus),faultStatus:text(f.faultStatus),recoveredStatus:text(f.recoveredStatus),
     ...Object.fromEntries(['normal','fault','recovered'].flatMap(phase=>[[phase+'At',text(example(phase).timestampSeconds)],
       [phase+'Valid',text(values(phase)[f.validityField]??(phase==='fault'?'false':'true'))],[phase+'State',text(values(phase)[f.statusField])]])),
     evidence:text(d.evidence)};
 }
 function sensorDeclaration(d){
   const has=value=>String(value??'').trim()!=='',number=value=>Number(value),declaration={};
   if(has(d.cameraId))declaration.cameraId=d.cameraId.trim();
   for(const key of ['faultStartSeconds','faultDurationSeconds','recoveryObservationSeconds','signalGainLevel'])if(has(d[key]))declaration[key]=number(d[key]);
   const fields=Object.fromEntries(['validityField','statusField','normalStatus','faultStatus','recoveredStatus'].filter(key=>has(d[key])).map(key=>[key,d[key].trim()]));
   if(Object.keys(fields).length)declaration.stateFields=fields;
   const examples=['normal','fault','recovered'].filter(phase=>has(d[phase+'At'])).map(phase=>({phase,timestampSeconds:number(d[phase+'At']),
     cameraId:declaration.cameraId||'',values:{...(fields.validityField?{[fields.validityField]:d[phase+'Valid']==='true'}:{}),...(fields.statusField&&has(d[phase+'State'])?{[fields.statusField]:d[phase+'State'].trim()}:{})}}));
   if(examples.length)declaration.stateExamples=examples;
   if(has(d.evidence))declaration.evidence=d.evidence.trim();
   return declaration;
 }
 function sensorContractSection(){
   const saved=live.sensorContracts?.[versionId],target=sensorRevision();
   sensorDraft||={...sensorDefaults,...sensorFromRecord(saved?.record)};
   const d=sensorDraft,check=saved?.check,off=sensorEditable()&&target&&!sensorBusy?'':'disabled';
   const missing=(check?.missingItems||[]).filter(item=>item.field!=='execution.adapter');
   const state=check?.declarationValid?['声明校验通过','green']:saved?['声明校验未通过','amber']:['待填写','amber'];
   const input=(label,key,opts={})=>`<label class="adapt-field ${opts.full?'full':''}"><span>${label}${opts.required?'<i class="required">*</i>':''}</span>${opts.options?
     `<select id="sensor-${key}" data-sensor-field="${key}" ${off}>${opts.options.map(([v,t])=>`<option value="${esc(v)}" ${String(d[key])===v?'selected':''}>${esc(t)}</option>`).join('')}</select>`:
     opts.area?`<textarea id="sensor-${key}" data-sensor-field="${key}" rows="2" placeholder="${esc(opts.placeholder||'')}" ${off}>${esc(d[key])}</textarea>`:
     `<input id="sensor-${key}" data-sensor-field="${key}" type="${opts.number?'number':'text'}" ${opts.number?'step="any" min="0"':''} value="${esc(d[key]??'')}" placeholder="${esc(opts.placeholder||'')}" ${off}>`}${opts.hint?`<small>${opts.hint}</small>`:''}</label>`;
   const subhead=text=>`<h3 style="font-size:12px;margin:20px 0 12px">${text}</h3>`;
   const validity=[['true','true（有效）'],['false','false（无效）']];
   const example=(phase,label)=>`<tr><td>${label}</td><td>${`<input id="sensor-${phase}At" data-sensor-field="${phase}At" type="number" step="any" min="0" value="${esc(d[phase+'At'])}" aria-label="${label}示例时刻（秒）" ${off}>`}</td>
     <td><select id="sensor-${phase}Valid" data-sensor-field="${phase}Valid" aria-label="${label}示例有效性" ${off}>${validity.map(([v,t])=>`<option value="${v}" ${d[phase+'Valid']===v?'selected':''}>${t}</option>`).join('')}</select></td>
     <td><input id="sensor-${phase}State" data-sensor-field="${phase}State" value="${esc(d[phase+'State'])}" aria-label="${label}示例状态值" ${off}></td></tr>`;
   return `<section class="form-section" id="sensorContract" aria-labelledby="sensorContractTitle">
     <div class="subline"><h3 id="sensorContractTitle">用例专用契约 · 传感器故障与状态接口</h3>${tag(...state)}</div>
     <p>相机黑屏等传感器故障用例（TC-SEN-01）需要此项。保存后由服务器登记并校验，绑定 <strong>${esc(model.name)} ${esc(version.label)}</strong> 的冻结修订 ${target?`r${esc(target.number??target.revisionNo??'')}`:'（暂无）'}。时间单位为秒，相对同一段测试序列的起点。</p>
     ${target?'':'<div class="notice warning" role="status">当前模型版本还没有冻结的契约修订。请先新建契约修订并“提交并检查”冻结，再登记传感器声明。</div>'}
     ${subhead('故障时段')}<div class="adapt-form-grid">
       ${input('受测相机 ID','cameraId',{required:true,placeholder:'例如 front_rgb'})}
       ${input('有效信号增益强度等级','signalGainLevel',{options:[0,1,2,3,4,5].map(level=>[String(level),level===5?'5（全黑）':String(level)]),hint:'5 级为全黑；黑屏填充值固定为 0。'})}
       ${input('故障起始时刻（秒）','faultStartSeconds',{required:true,number:true,placeholder:'须大于 0，例如 10'})}
       ${input('故障持续时间（秒）','faultDurationSeconds',{required:true,number:true,placeholder:'例如 5'})}
       ${input('恢复观察时长（秒）','recoveryObservationSeconds',{required:true,number:true,placeholder:'例如 10'})}
     </div>
     ${subhead('有效性与状态字段')}<div class="adapt-form-grid">
       ${input('有效性字段','validityField',{required:true,placeholder:'布尔字段，例如 valid'})}
       ${input('状态字段','statusField',{required:true,placeholder:'字符串字段，例如 state'})}
       ${input('正常状态值','normalStatus',{required:true,placeholder:'例如 ok'})}
       ${input('故障状态值','faultStatus',{required:true,placeholder:'例如 blackout，须不同于正常 / 恢复'})}
       ${input('恢复状态值','recoveredStatus',{required:true,placeholder:'例如 ok'})}
     </div>
     ${subhead('正常 / 故障 / 恢复状态示例')}
     <div class="table-wrap"><table class="mapping-table"><thead><tr><th scope="col">阶段</th><th scope="col">时刻（秒）</th><th scope="col">有效性</th><th scope="col">状态值</th></tr></thead>
       <tbody>${example('normal','正常（故障前）')}${example('fault','故障')}${example('recovered','恢复')}</tbody></table></div>
     <p class="field-legend">示例须来自被测模型实际提供的字段说明；没有这些状态输出的模型不能靠填造示例通过。</p>
     <div class="adapt-form-grid" style="margin-top:12px">${input('声明依据','evidence',{required:true,full:true,area:true,placeholder:'例如：客户提供的字段说明文档名称与版本、故障配置依据'})}</div>
     ${missing.length?`<div class="notice warning" role="status"><strong>服务器校验未通过</strong><ul>${missing.map(item=>`<li>${esc(item.field)}：${esc(item.message)}</li>`).join('')}</ul></div>`:''}
     ${check?'<p class="field-legend">客户模型的故障注入与恢复执行器尚未接通（SENSOR_FAULT_ADAPTER_NOT_CONNECTED）：声明校验通过后仍不能运行客户模型的相机黑屏测试。</p>':''}
     <div style="display:flex;align-items:center;gap:12px;margin-top:16px"><button type="button" data-action="saveSensorContract" ${off}>${sensorBusy?'正在保存并校验…':'保存并校验'}</button>
       <small id="sensorContractState" aria-live="polite">${sensorError?`<span class="field-error">${esc(sensorError)}</span>`:saved?.record?.createdAt?'最近提交 '+esc(fmt(saved.record.createdAt)):'尚未提交'}</small></div>
   </section>`;
 }
 async function saveSensorContract(){
   const target=sensorRevision();
   if(!target||sensorBusy||!sensorDraft||!sensorEditable())return;
   const body={modelVersionId:versionId,revisionId:target.id,caseId:'TC-SEN-01',executionMode:'dataset',declaration:sensorDeclaration(sensorDraft)};
   // Retrying identical content reuses the requestId so the gateway treats it as the same submission.
   const key='guiheng.sensorRequest.'+versionId,signature=JSON.stringify(body);
   let pending={};try{pending=JSON.parse(sessionStorage.getItem(key)||'{}');}catch{}
   const requestId=pending.signature===signature&&pending.requestId?pending.requestId:crypto.randomUUID();
   try{sessionStorage.setItem(key,JSON.stringify({signature,requestId}));}catch{}
   sensorBusy=true;sensorError='';render();
   try{
     const record=await live.request(`/api/v1/projects/${encodeURIComponent(projectId)}/sensor-fault-contracts`,'POST',{requestId,...body});
     const check=await live.request(`/api/v1/sensor-fault-contracts/${encodeURIComponent(record.contractId)}/checks`,'POST',{expectedRecordSha256:record.recordSha256});
     (live.sensorContracts||={})[versionId]={record,check};
     try{sessionStorage.removeItem(key);sessionStorage.setItem('guiheng.sensorCheck.'+record.recordSha256,JSON.stringify(check));}catch{}
     sensorDraft=null;
     toast(check.declarationValid?'传感器声明已保存，服务器校验通过。':'传感器声明已保存，服务器校验未通过，请按提示补齐。');
   }catch(problem){
     const fields=Array.isArray(problem?.details?.fields)?problem.details.fields.map(item=>[item.path,item.message].filter(Boolean).join(' ')).join('；'):'';
     sensorError=[problem?.message||'保存失败，请重试。',fields,problem?.traceId&&`追踪编号 ${problem.traceId}`].filter(Boolean).join(' ');
   }finally{sensorBusy=false;render();}
 }
 function returnFromContract(){
  guard(()=>{
   if(contractOpenedFromList){screen='list';render();scrollTo(0,0);document.querySelector(`[data-version="${versionId}"]`)?.focus({preventScroll:true});return;}
   if(oodUse&&entry.get('from')==='ood-setup'){
     location.href=RegGaugeOODContract.testingURL(projectId,role,entry.get('binding'));
     return;
   }
   if(entry.get('from')==='project-cases'){location.href=P.cases(projectId,role);return;}
   if(entry.get('from')==='project-setup'){location.href=P.config(projectId,role);return;}
   if(taskId){location.href=T.configURL(taskId,role);return;}
   // Keep old entry links useful, with a project page as the direct-open fallback.
   try{const previous=new URL(document.referrer),here=new URL(location.href);if(previous.origin===here.origin&&previous.pathname.startsWith(here.pathname.slice(0,here.pathname.lastIndexOf('/')+1))&&previous.pathname!==here.pathname){location.href=previous.href;return;}}catch{}
   location.href=P.config(projectId,role);
  });
 }

 function caseDefinition(id){return id==='c1'?{id:'c1',code:'CASE-DEMO-001',name:'基础准确性验证',type:'准确性',rule:'RULE-DEMO-BASE-v1',baseline:.75,description:'基于原始图像评价目标检测准确性。'}:id==='c2'?{id:'c2',code:'CASE-DEMO-002',name:'噪声与亮度鲁棒性验证',type:'鲁棒性',rule:'RULE-DEMO-ROB-v1',baseline:.70,decay:15,description:'在匹配基准上独立施加噪声与亮度扰动。'}:null;}
 function caseDefaults(id){const base={configured:false,range:'all',start:1,end:100,annotation:'complete',inputCheck:'ready',repeat:1,seed:42,reason:''};return id==='c1'?{...base,m:.75,decay:null,methods:{}}:{...base,m:null,decay:null,methods:{noise:{enabled:true,mode:'levels',levels:[1,2,3],custom:.03},brightness:{enabled:true,mode:'levels',levels:[1,2,3],custom:.6}}};}
 function caseTask(){return taskId?T.getTask(taskId):null;}
 function mergeCaseConfig(id,saved={}){const base=caseDefaults(id);return {...base,...clone(saved),methods:id==='c2'?{noise:{...base.methods.noise,...clone(saved.methods?.noise||{})},brightness:{...base.methods.brightness,...clone(saved.methods?.brightness||{})}}:{}};}
 function caseScope(){const total=Number(caseTask()?.draft?.dataCount)||100,start=caseDraft.range==='all'?1:Number(caseDraft.start),end=caseDraft.range==='all'?total:Number(caseDraft.end);return {total,start,end,count:Math.max(0,Math.min(total,end)-Math.max(1,start)+1)};}
 function caseSet(path,value){const keys=path.split('.'),last=keys.pop(),target=keys.reduce((obj,key)=>obj[key],caseDraft);target[last]=value;}
 function caseErrors(){
  const out=[],add=(field,msg)=>out.push({field,msg}),scope=caseScope();
  if(!Number.isInteger(scope.start)||!Number.isInteger(scope.end)||scope.start<1||scope.end>scope.total||scope.start>scope.end)add('range','样本范围必须是输入版本内的有效整数区间。');
  if(caseDraft.annotation!=='complete')add('annotation','需要关联完整真值标注后才能保存。');
  if(!Number.isInteger(Number(caseDraft.repeat))||caseDraft.repeat<1||caseDraft.repeat>10)add('repeat','重复次数需为 1～10。');
  if(!Number.isInteger(Number(caseDraft.seed))||caseDraft.seed<0||caseDraft.seed>2147483647)add('seed','随机种子需为 0～2147483647。');
  if(caseId==='c2'){
   if(!Object.values(caseDraft.methods).some(method=>method.enabled))add('methods','至少选择一种扰动方法。');
   for(const [name,method] of Object.entries(caseDraft.methods)){
    if(!method.enabled)continue;
    if(method.mode==='levels'&&!method.levels.length)add('methods','已启用的方法至少选择一个等级。');
    const limit=name==='noise'?1:2;
    if(method.mode==='custom'&&(!Number.isFinite(Number(method.custom))||Number(method.custom)<0||Number(method.custom)>limit))add('methods','自定义方法参数超出支持范围。');
   }
   if(caseDraft.m!==null&&(!Number.isFinite(Number(caseDraft.m))||caseDraft.m<0||caseDraft.m>1))add('m','mAP 门槛应为 0～1。');
   if(caseDraft.decay!==null&&(!Number.isFinite(Number(caseDraft.decay))||caseDraft.decay<0||caseDraft.decay>100))add('decay','退化门槛应为 0～100%。');
   if((caseDraft.m!==null||caseDraft.decay!==null)&&!caseDraft.reason.trim())add('reason','修改规则阈值时需说明依据。');
  }
  return out;
 }
 function caseField(label,path,{type='text',options=[],min,max,step:increment,help='',wide=false}={}){const keys=path.split('.'),value=keys.reduce((obj,key)=>obj?.[key],caseDraft),e=caseError&&caseErrors().find(x=>x.field===path||x.field===keys[0]);const attrs=`data-case-field="${path}" ${min!==undefined?`min="${min}"`:''} ${max!==undefined?`max="${max}"`:''} ${increment!==undefined?`step="${increment}"`:''} ${e?'aria-invalid="true"':''}`;const control=options.length?`<select ${attrs}>${options.map(([v,t])=>`<option value="${esc(v)}" ${String(value)===String(v)?'selected':''}>${esc(t)}</option>`).join('')}</select>`:`<input type="${type}" value="${esc(value)}" ${attrs}>`;return `<label class="adapt-field ${wide?'full':''}"><span>${label}</span>${control}<small>${help}</small>${e?`<span class="field-error">${esc(e.msg)}</span>`:''}</label>`;}
 function renderCaseConfiguration(){const task=caseTask(),definition=caseDefinition(caseId);P.selectGlobal('工作台');if(!task||!definition||!task.draft.selected?.includes(caseId)){$('main').innerHTML=`${P.nav(projectId,'tasks',role)}<section class="panel case-config-page"><div class="panel-body"><h1>无法打开用例配置</h1><p>该用例未加入当前项目配置，或配置草稿已不可用。</p><a class="button-link" href="${esc(T.configURL(taskId,role))}">返回项目配置</a></div></section>`;return;}if(!caseDraft){caseDraft=mergeCaseConfig(caseId,task.draft.caseConfigs?.[caseId]);caseSaved=JSON.stringify(caseDraft);}const scope=caseScope(),errs=caseError?caseErrors():[],binding=task.draft.modelBinding||M.selection(task.draft.model),saved=caseDraft.configured;document.title=`规衡 AI · 用例名称 · ${definition.name}`;
 $('main').innerHTML=`${P.nav(projectId,'tasks',role)}<section class="case-config-page" aria-labelledby="caseConfigurationName"><div class="case-config-heading"><a class="back-link" href="${esc(caseReturnURL(task))}">← 返回${caseReturnLabel()}</a><div class="case-heading-status"><button class="ghost" data-case-action="info" aria-haspopup="dialog" aria-controls="kbCaseDrawer">查看用例说明</button>${tag(saved?'已保存':'待配置',saved?'green':'amber')}<button class="ghost" data-case-action="save">保存用例配置</button></div></div><div class="case-config-layout"><div><section class="panel adapt-panel"><div class="case-name-row"><span>用例名称</span><h1 id="caseConfigurationName">${esc(definition.name)}</h1></div><header class="panel-header"><div><div class="work-kicker">01 / 输入范围与真值</div><h2>本条用例的输入范围</h2><p>使用本次项目配置已登记的数据版本；范围和标注只影响本用例。</p></div>${tag(`${scope.count} 张`,scope.count?'teal':'amber')}</header><div class="panel-body"><div class="adapt-form-grid">${caseField('样本范围','range',{options:[['all',`全部 ${scope.total} 张`],['custom','指定连续范围']]})}<div class="adapt-field"><span>当前数据版本</span><input value="${esc(task.draft.dataName||'道路图像集')} / v1 · ${scope.total} 张" disabled><small>本次项目配置已固定的数据版本</small></div>${caseDraft.range==='custom'?`${caseField('起始样本序号','start',{type:'number',min:1,max:scope.total})}${caseField('结束样本序号','end',{type:'number',min:1,max:scope.total})}`:''}${caseField('真值标注','annotation',{options:[['complete','检测框标注 / v1 · 完整配对'],['missing','B1 标注 · 存在缺失'],['none','暂不关联标注']]})}<div class="adapt-field"><span>输入就绪性</span><input value="必要检查通过（演示记录）" disabled><small>保存时校验范围与真值配对</small></div></div></div></section>${definition.id==='c2'?`<section class="panel adapt-panel case-method-panel"><header class="panel-header"><div><div class="work-kicker">02 / 方法与判定</div><h2>鲁棒性方法与阈值</h2><p>仅作用于本条鲁棒性用例，不会覆盖同一项目配置中的其他用例。</p></div></header><div class="panel-body"><div class="case-methods">${[['noise','高斯噪声','σ','0.02 / 0.05 / 0.08'],['brightness','亮度降低','系数','0.9 / 0.7 / 0.5']].map(([key,name,unit,levels])=>{const method=caseDraft.methods[key];return `<div class="case-method"><label><input type="checkbox" data-case-field="methods.${key}.enabled" ${method.enabled?'checked':''}> ${name}</label><select data-case-field="methods.${key}.mode" ${!method.enabled?'disabled':''}><option value="levels" ${method.mode==='levels'?'selected':''}>预设等级</option><option value="custom" ${method.mode==='custom'?'selected':''}>自定义参数</option></select><small>${method.mode==='levels'?`可用等级：${levels}`:`自定义范围：${key==='noise'?'0–1':'0–2'} ${unit}`}</small>${method.mode==='custom'?`<input type="number" data-case-field="methods.${key}.custom" value="${method.custom}" min="0" max="${key==='noise'?1:2}" step="0.01" ${!method.enabled?'disabled':''}>`:''}</div>`}).join('')}</div><div class="adapt-form-grid case-rule-fields">${caseField('mAP@0.50 门槛','m',{type:'number',min:0,max:1,step:.01,help:'留空时采用知识库基线 0.70。'})}${caseField('相对退化门槛（%）','decay',{type:'number',min:0,max:100,step:.1,help:'留空时采用知识库基线 15%。'})}${caseField('修改依据','reason',{help:'仅在修改阈值时必填。',wide:true})}${caseField('每个单元重复次数','repeat',{type:'number',min:1,max:10})}${caseField('随机种子','seed',{type:'number',min:0,max:2147483647})}</div></div></section>`:`<section class="panel adapt-panel case-method-panel"><header class="panel-header"><div><div class="work-kicker">02 / 判定规则</div><h2>准确性基线</h2><p>该用例只执行原始输入，并沿用知识库锁定的基线规则。</p></div>${tag('源条件锁定','neutral')}</header><div class="panel-body"><div class="case-readonly-rule"><div><small>mAP@0.50 门槛</small><strong>≥ 0.75</strong></div><div><small>扰动方法</small><strong>不适用</strong></div><div>${caseField('每个单元重复次数','repeat',{type:'number',min:1,max:10})}${caseField('随机种子','seed',{type:'number',min:0,max:2147483647})}</div></div></div></section>`}<div class="case-save-bar">${errs.length?`<div class="notice error"><strong>${errs[0].msg}</strong></div>`:`<span>保存后仅更新当前用例；返回${caseReturnLabel()}后可继续查看或启动该用例的运行。</span>`}<div><button class="ghost" data-case-action="save">保存用例配置</button><button class="primary" data-case-action="save-return">保存并返回${caseReturnLabel()}</button></div></div></div><aside class="case-config-aside"><section class="panel"><header class="aside-header"><h2>本条用例状态</h2>${tag(saved?'已配置':'待配置',saved?'green':'amber')}</header><div class="aside-body"><div class="readiness-title ${saved?'ready':''}">${saved?'可纳入计划':'等待保存'}</div><p>保存后可纳入下一次执行计划；已启动的运行不会受本页修改影响。</p><ul class="readiness-checks"><li class="${caseDraft.annotation==='complete'?'done':''}"><i>${caseDraft.annotation==='complete'?'✓':'1'}</i>真值标注完整配对</li><li class="${scope.count>0?'done':''}"><i>${scope.count>0?'✓':'2'}</i>样本范围有效</li><li class="${definition.id==='c1'||Object.values(caseDraft.methods).some(m=>m.enabled)?'done':''}"><i>${definition.id==='c1'||Object.values(caseDraft.methods).some(m=>m.enabled)?'✓':'3'}</i>方法与规则可执行</li></ul></div></section></aside></div></section>`;}
 function openCaseInfoDrawer(){const task=caseTask();if(!task||!caseDefinition(caseId))return;RegGaugeKnowledgeView.open(RegGaugeKnowledge.selectedRef(task.draft,caseId),{lockVersion:true,sourceNote:'当前用例绑定的知识库版本 · 用例详情与知识库保持一致。'});}
 function saveCaseConfiguration(back=false){const task=caseTask();if(!task||role==='viewer')return;caseError=true;const errs=caseErrors();if(errs.length){renderCaseConfiguration();return;}const draft=clone(task.draft);draft.caseConfigs={...(draft.caseConfigs||{}),[caseId]:{...clone(caseDraft),configured:true,updatedAt:new Date().toISOString()}};draft.revision=(draft.revision||0)+1;draft.preflight=false;try{T.saveDraft(draft,Math.max(task.step||1,3),new Date().toISOString());caseDraft=mergeCaseConfig(caseId,draft.caseConfigs[caseId]);caseSaved=JSON.stringify(caseDraft);caseError='';if(back)location.href=caseReturnURL(task);else{renderCaseConfiguration();toast('本条用例配置已保存到项目配置草稿。');}}catch{caseError='保存失败，请重试。';renderCaseConfiguration();}}
 function render(){ scheduleRevisionPoll(); $('roleName').textContent={lead:'测试负责人 A',engineer:'测试工程师 B',viewer:'只读查看者 C'}[role];$('roleAvatar').textContent={lead:'A',engineer:'B',viewer:'C'}[role];$('demoRole').value=role;P.selectGlobal('工作台');if(!P.get(projectId)){$('main').innerHTML=`<section class="project-empty"><h1>项目不可用</h1><p>请返回项目列表重新选择。</p><a href="${esc(P.cards(role))}">返回项目列表</a></section>`;return;}if(screen==='list'){renderList();return;}if(!model){$('main').innerHTML=`<div class="notice error"><h1>模型记录不可用</h1><p>${esc(error)}</p></div>`;return;}if(screen==='list'){renderList();return;}const s=current(),r=rev(),isDraft=revisionId==='draft',binding=live?selectedBinding():null,useReady=live?canUseLiveBinding(binding):s?.ready&&!isDraft&&!active;document.title=`规衡 AI · ${model.name} ${version.label}`;
 $('main').innerHTML=navigation()+`<p class="sr-only">当前模型：${esc(model.name)} ${esc(version.label)}</p><div class="model-context model-toolbar"><div class="model-toolbar-start"><button type="button" class="model-page-back" data-action="backFromContract"><span aria-hidden="true">←</span> 返回上一步</button><h1 class="model-page-title">契约校验</h1><label>模型版本<select id="versionSelect">${model.versions.map(v=>`<option value="${v.id}" ${v.id===versionId?'selected':''}>${esc(v.label)} · ${v.disabled?'已停用':v.identityLocked?'身份已锁定':'已登记'}</option>`).join('')}</select></label><label>契约修订<select id="revisionSelect">${revisionSelector()}</select></label></div><span class="context-note">同一模型版本可保留多个契约修订</span><div class="actions model-toolbar-actions"><button data-action="list">返回模型列表</button><button data-action="newVersion" ${role==='viewer'?'disabled':''}>＋ 新建版本</button></div></div><div class="contract-summary-bar"><div class="contract-summary-state"><span>模型身份 ${tag(version.disabled?'已停用':version.identityLocked?'已锁定':'已登记',version.disabled?'neutral':version.identityLocked?'green':'neutral')}</span><span>契约修订 ${tag(isDraft?'编辑草稿':r?'已冻结 · r'+r.number:runtimeRevision()?'运行契约':'未配置',isDraft?'neutral':'teal')}</span><span>验证状态 ${tag(live?liveValidationStatus(evidence?.contract||r,binding):isDraft?'未就绪':s?.status||'未就绪',useReady?'green':s?.status?.includes('失败')?'red':'amber')}</span></div><p>用于确认模型调用、输入输出与资源可调通；不代表准确性或鲁棒性结论。</p><button class="ghost small" data-action="contractInfo" aria-haspopup="dialog" aria-controls="contractDrawer">查看说明与记录 →</button></div>${role==='viewer'?'<div class="notice warning">当前为只读查看者，可查看模型、配置和检查记录，不能修改、检查或回填项目配置。</div>':''}${version.disabled?'<div class="notice warning">此版本已停用，仅保留历史查看。请选择启用版本用于用例执行。</div>':''}${error?`<div class="notice error" role="alert">${esc(error)}${draftConflict?`<div class="actions"><button class="ghost small" data-action="keepDraftInput">保留本页输入并保存</button><button class="ghost small" data-action="useServerDraft">采用服务器草稿</button></div>`:''}</div>`:''}<div class="adapt-layout"><div class="adapt-primary"><section class="panel adapt-panel"><nav class="adapt-steps" aria-label="契约校验步骤">${['接入信息','输入输出与资源','检查与预运行'].map((n,i)=>`<button data-step="${i+1}" ${step===i+1?'aria-current="step"':''}><span class="step-circle">0${i+1}</span>${n}</button>`).join('')}</nav><header class="panel-header"><div><h2 id="stepTitle" tabindex="-1">${['接入信息','输入输出与资源','检查与预运行'][step-1]}</h2><p>${['绑定模型身份与容器调用契约','明确输入转换、输出解析和执行资源','检查固定修订，在同一环境验证样例链路'][step-1]}</p></div><div class="panel-header-actions">${step===1?importControls():''}<button class="ghost small" data-action="manifest">查看配置清单 ↗</button></div></header><div class="panel-body">${live&&!r&&binding&&step<3?runtimeDetails(binding,step===1?'access':'io'):[connection,io,live?liveVerification:verification][step-1]()}${live&&step===2?sensorContractSection():''}${contractGuide()}</div></section><div class="adapt-footer"><div><button id="saveAdaptation" data-action="save" ${!editable()||serverAction?'disabled':''}>保存草稿</button><small id="saveState" aria-live="polite">${serverAction||(dirty()?'有未保存修改':isDraft?(live?(version.draft?.hash?'草稿已保存':'草稿尚未保存'):'本机草稿已载入'):r?'已冻结只读':runtimeRevision()?'运行契约只读':'暂无可用修订')}</small></div><div>${step>1?'<button data-step="'+(step-1)+'">上一步</button>':''}${step<3?'<button class="primary" data-step="'+(step+1)+'">下一步 →</button>':active?'<button class="danger" id="cancelBatch" data-action="cancelBatch">取消当前批次</button>':`<button class="primary" id="startCheck" data-action="check" ${role==='viewer'||version.disabled||serverAction||revisionId==='none'&&!binding?'disabled':''}>${isDraft&&!(live&&binding&&!version.draft?.hash)?'提交并检查':live&&binding&&!rev()?'刷新状态':'重新检查'}</button>`}</div></div></div><aside class="adapt-aside" id="adaptAside">${live?liveAside():aside()}</aside></div>`;
 const file=$('manifestFile');if(file)file.addEventListener('change',()=>importFile(file.files[0]));
 const reuse=$('contractReuseForm');
 if(reuse)bindReuseForm(reuse);
 syncContractLocation();
 if(live&&!serverAction&&!evidence&&(binding||r))void readLiveEvidence();
 const drawer=$('contractDrawer');
 if(live&&drawer?.open&&drawer.dataset.validationStatus!==liveValidationStatus(evidence?.contract||r,binding))openLiveContractDrawer(drawer);
 if(live&&editable()&&step===3&&!draftSamples)void readDraftSamples();
 }
 function contractGuide(){
  if(live){
    const messages=[
      ['接入准备与身份边界','模型身份使用已登记文件的 SHA-256。同一模型版本可以保存多个契约修订。','保存草稿后设置输入输出与资源，再提交服务器检查。'],
      ['输入输出契约示例','核对模型的实际输入、输出解析路径与类别映射。运行环境字段记录契约中的资源声明。','OOD 评价范围与来源依据在双组测试的数据配置中登记。'],
      ['检查失败时如何处理','在检查进度中核对身份、环境和调用契约，再根据样例预运行回执检查输入、标注与输出。','修订已冻结时可另建草稿，运行绑定与预运行回执会按各自的修订保存。'],
    ][step-1];
    return `<details class="model-contract-example"><summary>${messages[0]}</summary>
      <p>${messages[1]}</p><p>${messages[2]}</p>
      <button class="ghost" data-action="history">查看检查与预运行历史</button></details>`;
  }
  const messages=[['接入准备与身份边界','模型名称用于管理，版本标识用于区分模型内容；同一版本下调整输入输出或资源时新建契约修订。模型或镜像摘要锁定后保持只读。','保存草稿 → 配置输入输出与资源 → 提交并检查；新建版本不会继承旧版本的通过结论。'],['输入输出契约示例','下列字段示例用于核对解析路径和坐标约定，不是模型实测输出。预处理责任只选择一方，避免重复归一化。','boxes、scores、labels 必须数量一致；坐标与置信度必须为有限数值；每个类别需映射或写明忽略原因。'],['检查失败时如何处理','必要检查验证身份声明、环境资源与调用约定；样例预运行验证配对、输出解析与指标链路。两个阶段都通过后才能用于执行。','环境不兼容：新建修订调整资源；输出解析失败：核对字段路径与类别映射；样例缺标注：补齐后重新检查。旧修订和批次记录仍保留。']][step-1];
  return `<details class="model-contract-example"><summary>${messages[0]}</summary><p>${messages[1]}</p>${step===2?`<pre>${esc(JSON.stringify({input:{field:cfg.inputName,shape:cfg.shape,layout:cfg.layout,color:cfg.color},outputExample:{predictions:{boxes:[[100,120,220,260]],scores:[0.92],labels:[0]}},coordinates:cfg.coordinates,classMapping:cfg.mapping},null,2))}</pre>`:''}<p>${messages[2]}</p><button class="ghost" data-action="history">查看检查与预运行历史</button></details>`;
 }
 function aside(){const isDraft=revisionId==='draft',s=current(),r=rev(),check=r?.checks.at(-1),pre=r?.preRuns.at(-1),ready=!isDraft&&s?.ready&&!active;return `<section class="panel"><header class="aside-header"><h2>契约校验状态</h2><span class="aside-current-chip">当前修订</span></header><div class="aside-body"><div class="readiness-title ${ready?'ready':s?.status?.includes('失败')?'failed':'pending'}" id="readinessValue">${isDraft?'等待提交检查':s?.status||'未就绪'}</div><p>${isDraft?'配置完成后先检查，再运行样例。保存草稿不会使契约可用。':esc(s?.reason||'暂无检查依据')}</p><ul class="readiness-checks"><li class="${version.identityLocked?'done':''}"><i>${version.identityLocked?'✓':'1'}</i>模型身份已锁定</li><li class="${r?'done':''}"><i>${r?'✓':'2'}</i>契约修订已冻结</li><li class="${check?.state==='SUCCEEDED'&&check.envRevision===M.read().envRevision?'done':''}"><i>${check?.state==='SUCCEEDED'?'✓':'3'}</i>必要检查通过</li><li class="${ready?'done':''}"><i>${ready?'✓':'4'}</i>当前上下文预运行通过</li></ul><button class="primary" data-action="use" id="useAdaptation" ${!ready||role==='viewer'?'disabled':''}>${taskId?'使用此契约修订并返回项目配置':'用于用例执行'}</button><div class="aside-identity"><div><span>环境</span><strong>${cfg.environment} / e${M.read().envRevision}</strong></div><div><span>配置修订</span><strong>${r?'r'+r.number:'草稿'}</strong></div><div><span>检查批次</span><strong>${esc(check?.id||'—')}</strong></div><div><span>预运行批次</span><strong>${esc(pre?.id||'—')}</strong></div></div></div></section><div class="boundary-note"><strong>接通链路，再评价模型</strong>契约校验通过表示具备测试条件。准确性与鲁棒性是否达到门槛，在正式项目中单独判定。<p style="margin-top:10px">摘要、资源与检查结果为演示声明；未连接真实容器运行服务。</p></div>`;}
 function importControls(){const canImport=editable(),importState=role==='viewer'?'只读角色不能上传适配清单。':version.disabled?'当前版本已停用，不能新建契约修订。':revisionId==='draft'?'当前草稿不可编辑。':'当前修订已冻结',importAction=canImport?'<label class="manifest-file-control"><span>上传 JSON 清单</span><input type="file" accept=".json,application/json" id="manifestFile" aria-describedby="manifestHint"></label>':`<div class="manifest-locked"><span>${importState}</span>${role!=='viewer'&&!version.disabled&&revisionId!=='draft'?`<button class="small primary" data-action="${(live?hasUnfrozenDraft():version.draft)?'draft':'copyRevision'}" ${active?'disabled':''}>${(live?hasUnfrozenDraft():version.draft)?'继续草稿后上传':'新建契约修订后上传'}</button>`:''}</div>`;return `<div class="manifest-actions" aria-label="适配清单操作"><button class="small" data-action="template" ${role==='viewer'?'disabled':''}>下载 JSON 模板</button>${importAction}</div>`;}
 function connection(){return `${identityCard()}<div class="adapt-form-grid">${field('模型身份摘要声明','identity',{required:true,full:true,hint:version.identityLocked?'此身份已锁定，模型内容改变需新建版本。':live?'填写实际模型文件的 SHA-256。':'首次提交检查时锁定。演示仅校验格式，不证明真实制品完整性。'})}${field('容器镜像引用','image',{required:true,full:true,hint:live?'填写契约声明使用的镜像引用。':'受控镜像引用；原型不连接仓库、不拉取镜像。'})}${field('镜像不可变摘要声明','imageDigest',{required:true,full:true,hint:'使用明确摘要标识镜像，不将动态标签作为冻结身份。'})}${field('容器启动入口','args',{required:true,full:true,area:true,rows:2,hint:'以字符串数组声明入口和参数；在容器内使用，不拼接宿主机命令。'})}</div>${importError?`<div class="import-error" role="alert">${esc(importError)}</div>`:''}<p class="field-legend" id="manifestHint">${live?'此处保存容器契约声明。样例预运行使用本模型版本的运行绑定。':'容器接入主路径。上传仅填入当前草稿，仍需保存、检查与预运行。API 专用字段与 YAML 导入留待后续图纸。'}</p>`;}
 function io(){return `${ioSummary()}<h3 style="margin-bottom:16px">输入与预处理</h3><div class="adapt-form-grid">${field('输入字段','inputName',{required:true})}${field('输入形状','shape',{required:true,hint:live?inputShapeHint:'当前可运行示例为图像 1,3,H,W；输入契约按模型版本冻结。'})}${field('张量布局','layout',{options:[['NCHW','NCHW']]})}${field('颜色空间','color',{options:[['RGB','RGB']]})}${field('预处理责任方','preprocess',{options:[['adapter','平台契约修订'],['model','模型内部']],hint:'模型内部处理时，平台不重复缩放或归一化。'})}${field('缩放策略','resize',{options:[['letterbox','Letterbox 等比例填充'],...(live?[['stretch','拉伸至目标尺寸']]:[])]})}${field('归一化','normalization',{required:true,hint:'此值来自模型契约；数据页只读继承，不重复填写。'})}</div><details class="form-section"><summary>点云 / 融合输入字段（接口预留）</summary><p>当前交互原型只执行图像 2D 检测；点云与融合字段用于后续契约扩展，不能在本流程启动。</p><div class="adapt-form-grid">${field('点云字段（顺序与单位）','pointFields')}${field('坐标系','coordinateSystem')}</div></details><div class="form-section"><div class="subline"><h3>输出解析与类别映射</h3>${tag('检测框契约 v1')}</div><p>模型输出标签独立映射到平台统一类别；数据真值在数据配置中独立映射。未知分数 / 拒识能力单独按 OOD 契约声明，不能把‘忽略’当作未知类。</p><div class="adapt-form-grid">${field('检测框字段','boxes',{required:true})}${field('置信度字段','scores',{required:true})}${field('类别字段','labels',{required:true})}${field('坐标格式','coordinates',{options:[['xyxy','xyxy · 左上 / 右下坐标']]})}</div><div class="adapt-form-grid">${field('OOD 输出能力','oodOutput',{options:[['none','无未知分数 / 拒识输出'],['score','提供未知分数'],['reject','提供未知 / 拒识标签']]})}${cfg.oodOutput==='score'?`${field('未知分数字段','oodScoreField',{required:true})}${field('分数方向','oodScoreDirection',{options:[['higher','分数越高越异常'],['lower','分数越低越异常']]})}`:''}${cfg.oodOutput==='reject'?field('拒识 / 未知标签字段','rejectField',{required:true}):''}${field('回退状态接口','fallbackInterface',{options:[['none','未提供'],['available','已提供（需另行检查状态机）']]})}</div><p class="field-hint">模型契约只声明输出能力与类别映射，不代表训练分布。每次 OOD 评价在数据配置中登记参照依据；没有训练范围资料时可登记“训练分布未知”。</p>${mappingTable(cfg.mapping)}${Object.values(cfg.mapping).includes('ignore')?`<div style="margin-top:15px">${field('忽略类别的依据','ignoreReason',{required:true,full:true})}</div>`:''}</div><div class="form-section"><h3>运行环境与资源声明</h3><div class="adapt-form-grid">${live?field('授权运行环境','environment',editable()?{required:true,options:environmentChoices(),hint:'环境配置由系统管理维护，本页仅选择。'}:{options:[[cfg.environment,cfg.environment||'未登记']] }):field('授权运行环境','environment',{options:[['ENV-DEMO-001','离线推理环境 · GPU'],['ENV-DEMO-CPU','CPU 检查环境 · 无 GPU']],hint:'环境配置由系统管理维护，本页仅选择。'})}${field('单次调用超时（秒）','timeout',{number:true})}${field('所需 CPU（核）','cpu',{number:true})}${field('所需内存（GB）','memory',{number:true})}${field('所需 GPU（张）','gpu',{number:true,hint:'GPU 暂缺进入排队；不自动降级至 CPU。'})}${live?'':`<div class="result-note">${cfg.environment==='ENV-DEMO-CPU'?'演示环境能力：4 核 / 8 GB / 无 GPU。':'演示环境能力：8 核 / 32 GB / 1 张 GPU。'}<br>实时资源占用：—<br>容器内挂载：/workspace/input 只读，/workspace/output 写入。</div>`}</div></div>`;}
 function verification(){const r=rev(),check=r?.checks.at(-1),pre=r?.preRuns.at(-1),cur=batchTab==='check'?check:pre,validation=M.validationState(r);const preready=!!check&&check.state==='SUCCEEDED'&&check.envRevision===M.read().envRevision&&cfg.annotation==='complete'&&!active&&!version.disabled;return `${revisionId==='draft'?'<div class="notice"><strong>提交检查将冻结当前草稿</strong><p>先检查必要字段和资源，再执行样例；修改冻结配置需新建修订。</p></div>':''}${showErrors&&errors().length?`<div class="notice error" role="alert"><strong>${errors().length} 项配置待处理</strong><div class="actions">${errors().slice(0,3).map(e=>`<button class="ghost small" data-fix="${e.field}" data-fix-step="${e.step}">${esc(e.msg)}</button>`).join('')}</div></div>`:''}<div class="check-overview"><div class="check-summary">${tag(validation.check.label,validation.check.color)}<h3>必要检查</h3><strong>${validation.check.passed?'已通过':validation.check.label}</strong><p>${esc(validation.check.detail)}</p><p>${esc(check?.id||'尚未创建检查批次')}</p></div><div class="check-summary">${tag(validation.pre.label,validation.pre.color)}<h3>样例预运行</h3><strong>${validation.pre.passed?'样例链路通过':validation.pre.label}</strong><p>${esc(validation.pre.detail)}</p><p>${esc(pre?.id||'需先通过当前环境检查')}</p></div></div><div class="batch-tabs"><button data-batch-tab="check" aria-pressed="${batchTab==='check'}">检查进度</button><button data-batch-tab="pre" aria-pressed="${batchTab==='pre'}">预运行进度</button><button class="ghost" data-action="history">全部记录 ↗</button></div>${active?.record.state==='QUEUED'?'<div class="notice warning"><strong>资源暂忙，批次正在排队</strong><p>所需能力匹配，等待空闲资源。排队不代表配置失败。</p><div class="actions"><button data-action="releaseQueue">演示：资源释放后继续</button></div></div>':''}<div class="check-list">${(cur?.items||[{name:'配置与身份声明',state:'PENDING',detail:'检查必填字段、摘要格式与模型身份'},{name:'环境与资源',state:'PENDING',detail:'区分能力不兼容与资源暂忙'},{name:'容器调用契约',state:'PENDING',detail:'批次文件输入与标准输出契约'}]).map((x,i)=>`<div class="check-item"><span class="step-circle">${x.state==='SUCCEEDED'?'✓':i+1}</span><div><strong>${x.name}</strong><p>${esc(x.detail)}</p></div>${tag(stateText[x.state],stateColor(x.state))}</div>`).join('')}</div><div class="form-section"><div class="subline"><h3>预运行样例与标注</h3><button id="startPreRun" class="primary" data-action="pre" ${!preready||role==='viewer'?'disabled':''}>${pre?'重新预运行':'运行样例'}</button></div><div class="adapt-form-grid" style="margin-top:15px">${field('样例版本','sampleSet',{options:[['SAMPLESET-DEMO-001','道路样例集 v1 · 5 张']]})}${field('真值标注','annotation',{options:[['complete','检测框标注 v1 · 5 / 5 配对'],['missing','缺失标注 · 4 / 5 配对'],['none','尚未关联真值']]})}</div>${cfg.annotation!=='complete'?'<div class="notice warning">样例真值未配齐，不能将完整预运行标为通过。请在草稿修订中修复后重新检查。</div>':''}<div class="result-note" style="margin-top:15px">${validation.pre.passed?'演示链路确认：5 / 5 样例输出可解析，必要字段有限且类别映射完整。':validation.pre.record?'历史预运行记录仍可查看；当前需完成上述校验后重新确认链路。':'预运行验证输入、输出、标签与指标计算契约。'}<br>正式评价指标：—。链路通过不代表模型准确性或鲁棒性达标。</div></div>`;}
 function registryCheckCell(v,kind,envRevision){
  if(!v)return `<div class="registry-check-cell" data-check-state="${kind}">${tag('待建版本')}<small>先登记模型版本</small></div>`;
  if(live){
    const revision=v.revisions.at(-1);
    const binding=versionBindings(v.id).find(item=>!item.disabled);
    const result=binding?.readiness;
    const checked=kind==='check';
    const label=checked?(revision?'声明已校验':binding?'运行协议已登记':'待提交声明'):probeLabel(result?.evidenceId?result:null);
    const color=checked?(revision||binding?'green':'neutral'):result?.valid===true?'green':result?.evidenceId?'red':'neutral';
    return `<div class="registry-check-cell" data-check-state="${kind}">${tag(label,color)}</div>`;
  }
  const result=M.validationState(v.revisions.at(-1),envRevision)[kind];
  return `<div class="registry-check-cell" data-check-state="${kind}">${tag(result.label,result.color)}<small>${result.detail}</small>${result.record?`<small class="mono">${esc(result.record.id)}</small>`:''}</div>`;
 }
 function registryReadinessCell(version,state){
   let label=state?.status||'待建版本';
   let reason=state?.reason||'先登记模型版本';
   if(live&&version&&label==='draft'&&!state.ready&&!version.disabled&&version.revisions.length&&!versionBindings(version.id).length){
     const option=live.options.find(item=>item.modelVersionId===version.id&&item.adapterVersionId===state.adapter);
     const blockers=(option?.blockers||[])
       .filter(item=>!['ADAPTER_REQUIRED','INPUT_BINDING_REQUIRED'].includes(item.code))
       .map(item=>item.message||item.code);
     label='待契约校验';
     reason=['契约已冻结，请完成必要检查和样例预运行',...blockers].filter(Boolean).join('。');
   }
   const tone=state?.ready?'green':state?.disabled?'neutral':label.includes('失败')?'red':'amber';
   return `<td${live?' class="registry-readiness-cell"':''}>${tag(state?.ready?'校验通过 · 可执行':label,tone)}<small>${esc(reason)}</small></td>`;
 }

 function registryCheckAt(version){
   const revision=version?.revisions.at(-1);
   return live?revision?.frozenAt:revision?.checks.at(-1)?.at;
 }
 function renderList(){
  syncContractLocation();
  contractOpenedFromList=true;
  const stored=M.read(),data={...stored,models:scene==='empty'?[]:stored.models.filter(m=>m.project===projectId)};
  const all=data.models.flatMap(m=>m.versions.length?m.versions.map(v=>({m,v,s:M.selection(v.id)})):[{m,v:null,s:null}]);
  const versions=all.filter(x=>x.v),ready=versions.filter(x=>x.s.ready),pending=versions.filter(x=>!x.s.ready&&!x.s.disabled),disabled=versions.filter(x=>x.s.disabled),withoutVersion=data.models.filter(m=>!m.versions.length);
  const rows=all.filter(x=>(!query||[x.m.name,x.m.id,x.v?.label,x.v?.id].some(v=>v?.toLowerCase().includes(query.toLowerCase())))&&(stateFilter==='all'||stateFilter==='pending'&&x.v&&!x.s.ready&&!x.s.disabled||x.s?.status===stateFilter));
  const statusName=k=>k==='all'?'全部校验状态':k==='pending'?'待完成 / 需处理':k==='可用'?'校验通过 · 可执行':k==='适配草稿'?'契约草稿':k;
  const count=n=>scene==='error'?'—':n;
  const summary=`<section class="registry-summary" aria-label="当前项目模型数量与校验概览"><div class="registry-summary-card"><span>已登记模型</span><strong id="registryModelCount">${count(data.models.length)}<small>个</small></strong><p>按模型档案计数</p></div><div class="registry-summary-card"><span>模型版本</span><strong id="registryVersionCount">${count(versions.length)}<small>个</small></strong><p>同一模型可登记多个版本</p></div><button type="button" class="registry-summary-card ready" data-registry-filter="可用" aria-pressed="${stateFilter==='可用'}" ${scene==='error'?'disabled':''}><span>校验通过版本</span><strong id="registryReadyCount">${count(ready.length)}<small>个</small></strong><p>必要检查 + 样例预运行均通过</p></button><button type="button" class="registry-summary-card pending" data-registry-filter="pending" aria-pressed="${stateFilter==='pending'}" ${scene==='error'?'disabled':''}><span>待完成 / 需处理版本</span><strong id="registryPendingCount">${count(pending.length)}<small>个</small></strong><p>草稿、未完成、失败或需重检</p></button></section><div class="registry-summary-note"><p>项目总数不随筛选变化；校验按各版本最新冻结修订与当前环境统计。${withoutVersion.length?`另有 ${withoutVersion.length} 个模型尚未创建版本。`:''}${disabled.length?`${disabled.length} 个已停用版本不计入可执行或待处理数量。`:''}</p><p><b>可执行条件：</b>必要检查通过 → 同一检查对应的样例预运行通过。校验通过表示调用链路可用，模型指标是否达标需执行测试用例。</p></div>`;
  const toolbar=`<div class="registry-tools"><label class="registry-search"><span class="sr-only">搜索模型名称或版本</span><input id="modelSearch" placeholder="搜索模型名称 / 模型编号 / 版本" value="${esc(query)}"></label><label><span class="sr-only">模型校验状态</span><select id="modelStateFilter">${['all','可用','pending','适配草稿','未配置','未就绪','检查中','待预运行','预运行中','检查失败','预运行失败','需重检','已停用'].map(k=>`<option value="${k}" ${k===stateFilter?'selected':''}>${statusName(k)}</option>`).join('')}</select></label>${query||stateFilter!=='all'?'<button class="ghost" data-action="clearSearch">重置筛选</button>':''}<div class="registry-actions"><span class="registry-count" role="status">${scene==='error'?'暂无法读取':`当前显示 ${new Set(rows.map(x=>x.m.id)).size} 个模型 · ${rows.filter(x=>x.v).length} 个版本`}</span><button class="primary" data-action="newModel" ${role==='viewer'?'disabled':''}>＋ 新建模型</button></div></div>`;
  const body=scene==='error'?'<div class="model-empty"><h3>模型列表加载失败</h3><p>已保存的模型和修订不会被清空。</p><button data-action="reload">重新加载</button></div>':!all.length?`<div class="model-empty"><h3>登记第一个测试模型</h3><p>先建立模型档案，再添加模型版本与契约。</p><button data-action="newModel" class="primary" ${role==='viewer'?'disabled':''}>新建模型</button></div>`:!rows.length?'<div class="model-empty"><h3>没有匹配的模型版本</h3><p>调整模型名称或校验状态筛选。</p><button data-action="clearSearch">清空筛选</button></div>':`<div class="registry-scroll-hint">逐版本查看校验结果 · 窄屏可左右滚动表格</div><div class="table-wrap" tabindex="0" aria-label="模型版本与校验结果，可横向滚动"><table class="model-table registry-validation-table"><thead><tr><th>模型档案</th><th>模型版本</th><th>模型类型 / 接入</th><th>契约修订</th><th>必要检查</th><th>样例预运行</th><th>执行就绪状态</th><th>最近检查</th><th>操作</th></tr></thead><tbody>${rows.map(({m,v,s})=>`<tr data-model-row="${v?.id||m.id}"><td><strong>${esc(m.name)}</strong>${m.demo?'<small>演示案例 · 非实测</small>':''}<small class="mono">${esc(m.id)}</small></td><td>${esc(v?.label||'暂无版本')}<small>${v?.identityLocked?'身份已锁定':'登记后仍需验证'}</small></td><td>目标检测<small>容器离线</small></td><td>${v?.revisions.length?'r'+v.revisions.at(-1).number:v?.draft?'契约草稿':'—'}<small>${v?.revisions.length||0} 个已冻结修订${v?.draft&&v?.revisions.length?' · 另有草稿':''}</small></td><td>${registryCheckCell(v,'check',data.envRevision)}</td><td>${registryCheckCell(v,'pre',data.envRevision)}</td>${registryReadinessCell(v,s)}<td>${fmt(registryCheckAt(v))}</td><td><div class="model-row-actions">${v?`<button class="ghost" data-version="${v.id}">${v.disabled?'查看版本':'配置契约'} ↗</button><button class="ghost" data-contract-check="${v.id}" data-contract-batch="${['待预运行','预运行失败','预运行中'].includes(s?.status)?'pre':'check'}">${s?.ready?'查看验证结果':s?.status==='待预运行'?'继续样例预运行':'检查与预运行'} →</button>`:''}<button class="ghost" data-new-version="${m.id}" ${role==='viewer'?'disabled':''}>新建版本</button></div></td></tr>`).join('')}</tbody></table></div>`;
  $('main').innerHTML=navigation()+`${role==='viewer'?'<div class="notice warning">当前为只读查看者，不能新增、编辑或发起用例执行。</div>':''}${error?`<div class="notice error" role="alert">${esc(error)}</div>`:''}<section class="panel model-registry-panel"><div class="model-registry-heading"><div><h1>模型管理与契约</h1><p>模型档案 → 模型版本 → 契约配置 → 必要检查 → 样例预运行</p></div></div>${summary}${toolbar}${body}</section>`;
 }
 function caseDirty(){return !!caseId&&!!caseDraft&&role!=='viewer'&&JSON.stringify(caseDraft)!==caseSaved;}
 function returnFromCase(){if(caseDirty())modal('返回前处理用例修改','<p>本条用例有未保存修改，可以保存后返回，或放弃本次修改。</p>','<button data-close>继续编辑</button><button data-case-action="discard-return">不保存并返回</button><button class="primary" data-case-action="save-return">保存并返回</button>');else location.href=caseReturnURL(caseTask());}
 function guard(fn){if(serverAction){toast('正在等待服务器返回，请稍候。');return;}if(active){toast('当前批次尚未结束，请先完成或取消。');return;}if(dirty()){leaveAction=fn;$('leaveError').textContent='';$('leaveDialog').showModal();}else fn();}
 async function save(){
   if(!editable()||serverAction)return false;
   if(live)return performLive('正在保存…',async()=>{
     if(dirty()||!version.draft.hash)await persistLiveDraft();
     toast('契约草稿已保存。');
   });
   try{
     if($('demoSaveFail').checked)throw Error();
     M.saveDraft(versionId,cfg,identity);saved=signature();refresh();error='';render();toast('适配草稿已保存。');return true;
   }catch(e){error=e.message||'草稿保存失败，当前输入已保留，请重试。';render();return false;}
 }
 async function saveAndContinue(){
   const dialog=$('leaveDialog');
   if(await save()){
     dialog.close();
     leaveAction?.();
     return;
   }
   const input=fieldIssue&&$(fieldIssue.field);
   if(input){
     dialog.close();
     input.focus();
   }else $('leaveError').textContent=error;
 }
 function modal(title,body,footer='<button data-close>关闭</button>'){if(!$('modelDialog').open)opener=document.activeElement;document.querySelector('#modelDialog .eyebrow').textContent=P.name(projectId);$('modelDialogTitle').textContent=title;$('modelDialogBody').innerHTML=body;$('modelDialogFooter').innerHTML=footer;if(!$('modelDialog').open)$('modelDialog').showModal();}
 function openContractDrawer(){const drawer=$('contractDrawer');if(!drawer)return;if(live){openLiveContractDrawer(drawer);return;}const s=current(),r=rev(),isDraft=revisionId==='draft',useReady=s?.ready&&!isDraft&&!active,identityState=version.disabled?'已停用':version.identityLocked?'已锁定':'已登记',revisionState=isDraft?'编辑草稿':r?'已冻结 · r'+r.number:'未配置',readinessState=isDraft?'未就绪':s?.status||'未就绪';contractDrawerOpener=document.activeElement;$('contractDrawerTitle').textContent=`契约说明与记录 · ${model.name} ${version.label}`;$('contractDrawerBody').innerHTML=`<section class="contract-drawer-section contract-drawer-intro"><h3>什么是契约校验</h3><p>契约校验确认模型在本项目中可按声明完成调用：包括模型身份、输入输出映射、镜像入口和运行资源。它不代表模型准确性或鲁棒性已经达标。</p></section><section class="contract-drawer-section"><h3>当前状态</h3><dl class="contract-drawer-details"><div><dt>模型身份</dt><dd>${tag(identityState,version.disabled?'neutral':version.identityLocked?'green':'neutral')}</dd><p>登记模型身份；锁定后模型内容变化需新建版本。</p></div><div><dt>契约修订</dt><dd>${tag(revisionState,isDraft?'neutral':'teal')}</dd><p>${isDraft?'提交检查时冻结当前配置。':'冻结修订保持只读；变更需新建修订。'}</p></div><div><dt>验证状态</dt><dd>${tag(readinessState,useReady?'green':s?.status?.includes('失败')?'red':'amber')}</dd><p>${isDraft?'完成配置后提交检查与样例预运行。':esc(s?.reason||'暂无验证记录')}</p></div></dl></section>${!isDraft&&r?`<section class="contract-drawer-section"><h3>修订操作</h3><p>当前查看已冻结的 r${r.number}。可以继续追加检查批次，配置内容不会被直接改写。</p>${!version.disabled?`<div class="contract-drawer-actions"><button data-action="copyRevision" ${role==='viewer'||active||version.draft?'disabled':''}>新建契约修订</button>${version.draft?'<button class="ghost" data-action="draft">继续已有草稿</button>':''}<button class="ghost" data-action="diff">查看修订差异</button></div>`:''}</section>`:isDraft?'<section class="contract-drawer-section"><h3>草稿状态</h3><p>当前修改只保存在草稿中。完成检查与样例预运行后，草稿会冻结为可回填项目配置的精确修订。</p></section>':''}${taskId?`<section class="contract-drawer-section"><h3>来源项目配置</h3><p class="mono">${esc(taskId)}</p><p>回填通过契约校验的精确修订时，原项目配置中的用例、输入与规则会保留，并要求重新检查。</p><div class="contract-drawer-actions"><button class="ghost" data-action="returnConfig">← 返回项目配置</button></div></section>`:''}`;if(!drawer.open)drawer.showModal();drawer.querySelector('[data-contract-drawer-close]')?.focus({preventScroll:true});}
 function register(kind,mid){if(role==='viewer')return;modalKind=kind;modalModel=mid||model?.id;modal(kind==='model'?'新建模型档案':'新建模型版本',`<form id="registrationForm" novalidate><p class="dialog-description">${kind==='model'?'模型档案保存名称与责任信息，版本和适配在后续单独登记。':'新版本不会继承旧版本的验证通过结论。登记后还需完善身份与适配。'}</p><div class="adapt-form-grid">${kind==='model'?`<label class="adapt-field full"><span>模型名称 <i class="required">*</i></span><input id="registrationName" required autofocus aria-describedby="registrationError" placeholder="例如：道路目标检测模型"></label><label class="adapt-field"><span>当前项目</span><strong>${esc(P.name(projectId))}</strong><small>新模型将归入当前项目；切换项目请返回项目列表。</small></label><label class="adapt-field"><span>负责人</span><select id="registrationOwner"><option>测试负责人 A</option><option ${role==='engineer'?'selected':''}>测试工程师 B</option></select></label><label class="adapt-field full"><span>模型说明</span><textarea id="registrationDescription" rows="3"></textarea></label>`:`<label class="adapt-field full"><span>所属模型</span><input value="${esc(M.read().models.find(m=>m.id===modalModel)?.name||'')}" disabled></label><label class="adapt-field"><span>版本标识 <i class="required">*</i></span><input id="registrationName" required autofocus aria-describedby="registrationError" placeholder="例如：v1.2"></label><label class="adapt-field"><span>模型框架</span><select id="registrationFramework"><option>ONNX Runtime</option></select></label><label class="adapt-field full"><span>模型类型</span><input disabled value="目标检测 · 单路图像输入"></label>`}</div><p id="registrationError" class="form-error" role="alert"></p></form>`, '<button data-close>取消</button><button class="primary" id="confirmRegistration" type="submit" form="registrationForm">'+(kind==='model'?'创建模型':'登记版本')+'</button>');if(window.RegGaugeLive && kind==='model'){
  const owner=$('registrationOwner');owner.replaceChildren(new Option(RegGaugeLive.session.user.name));owner.disabled=true;
  const field=document.createElement('label');field.className='adapt-field';field.textContent='首个版本标识';const input=document.createElement('input');input.id='firstVersion';input.value='v1';input.required=true;field.append(input);owner.closest('.adapt-form-grid').append(field);
}
if(live){
  const field=document.createElement('label');
  field.className='adapt-field full';
  field.textContent='模型身份 SHA-256（选填）';
  const input=document.createElement('input');
  input.id='registrationIdentity';input.placeholder='sha256:…';
  field.append(input);
  $('registrationForm').querySelector('.adapt-form-grid').append(field);
}
$('registrationForm').addEventListener('submit',async e=>{e.preventDefault();const n=$('registrationName').value.trim();if(!n){$('registrationError').textContent='请填写'+(kind==='model'?'模型名称':'版本标识')+'。';$('registrationName').setAttribute('aria-invalid','true');return;}try{if($('demoSaveFail').checked)throw Error('本机保存失败，请重试。');if(window.RegGaugeLive){
  const button=$('confirmRegistration');if(button.disabled)return;button.disabled=true;
  try{
    const declared=$('registrationIdentity').value.trim();
    if(declared&&!/^sha256:[0-9a-f]{64}$/.test(declared)){
      $('registrationIdentity').focus();
      throw Error('模型身份须为 sha256: 加 64 位小写十六进制字符。');
    }
    const values={label:kind==='model'?$('firstVersion').value.trim():n,framework:'ONNX',format:'ONNX',taskType:'detection2d',...(declared?{identity:declared}:{})};
    const registered=kind==='model'
      ?await live.api.createModel(projectId,{name:n,description:$('registrationDescription').value.trim(),firstVersion:values})
      :await live.api.createVersion(modalModel,values);
    const newVersion=kind==='model'?registered.latestVersion?.id:registered.id;
    if(oodUse&&newVersion){
      const url=new URL(location.href);
      for(const key of ['view','binding'])url.searchParams.delete(key);
      for(const [key,value] of Object.entries({project:projectId,version:newVersion,revision:'draft',step:'1'}))url.searchParams.set(key,value);
      location.assign(url.href);
    }else location.href=P.models(projectId,role);
  }finally{button.disabled=false;}
  return;
}if(kind==='model'){M.addModel({project:projectId,name:n,owner:$('registrationOwner').value,organization:'示例实验室',description:$('registrationDescription').value});screen='list';query='';stateFilter='all';scene='normal';$('modelDialog').close();render();toast('模型档案已创建，请为它新建版本。');}else{const v=M.addVersion(modalModel,{label:n,framework:$('registrationFramework').value});$('modelDialog').close();screen='work';step=1;load(v.id,'draft');render();toast('版本已登记，尚未具备执行条件。');}}catch(e){$('registrationError').textContent=e.message;}});$('registrationName').focus();}
 function configManifest(){
   const document={schema:'reggauge-adaptation-v1',modelVersion:version.id,config:clone(cfg)};
   if(live){
     let args=cfg.args;
     try{args=JSON.parse(cfg.args);}catch{}
     return {...document,identity,config:declaredConfig(args)};
   }
   return document;
 }

 async function copyLiveRevision(){
   if(version.disabled||role==='viewer')return;
   if(!rev()||hasUnfrozenDraft()){
     load(versionId,'draft');step=1;render();
     return;
   }
   await performLive('正在建立契约草稿…',async()=>{
     const detail=await live.api.importContract(versionId,{
       manifest:configManifest(),expectedRevision:version.draft?.revision??0,
     });
     applyServerDraft(detail);
     load(versionId,'draft');step=1;
   });
 }
 function download(value,name){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}
 // Strict JSON scanner catches duplicate keys before JSON.parse normalizes them.
 function strictJSON(text){let i=0;const ws=()=>{while(/\s/.test(text[i]||'!'))i++;};function str(){const start=i++;while(i<text.length){if(text[i]==='\\'){i+=2;continue;}if(text[i++]==='"')return JSON.parse(text.slice(start,i));}throw Error('JSON 字符串未闭合。');}function value(depth){if(depth>25)throw Error('清单嵌套过深。');ws();if(text[i]==='{'){i++;const keys=new Set();ws();if(text[i]==='}'){i++;return;}while(i<text.length){ws();if(text[i]!=='"')throw Error('JSON 对象键格式错误。');const k=str();if(keys.has(k))throw Error('清单存在重复键，请删除重复字段。');keys.add(k);ws();if(text[i++]!==':')throw Error('JSON 字段缺少冒号。');value(depth+1);ws();const ch=text[i++];if(ch==='}')return;if(ch!==',')throw Error('JSON 对象分隔符错误。');}}else if(text[i]==='['){i++;ws();if(text[i]===']'){i++;return;}while(i<text.length){value(depth+1);ws();const ch=text[i++];if(ch===']')return;if(ch!==',')throw Error('JSON 数组分隔符错误。');}}else if(text[i]==='"')str();else{const m=text.slice(i).match(/^(?:true|false|null|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/);if(!m)throw Error('JSON 值格式错误。');i+=m[0].length;}}value(0);ws();if(i!==text.length)throw Error('JSON 清单包含多余内容。');return JSON.parse(text);}
 async function importFile(file){if(live){
    if(!file||!editable()||serverAction)return;
    await performLive('正在导入…',async()=>{
      const value=strictJSON(await file.text());
      const result=await live.api.importContract(versionId,{manifest:value,expectedRevision:version.draft.revision});
      applyServerDraft(result);
      importError='';
      toast('清单已导入当前契约草稿。');
    });
    return;
  }if(!file||!editable())return;try{if(!file.name.endsWith('.json'))throw Error('本轮原型仅支持 JSON 清单。');if(file.size>131072)throw Error('演示导入上限为 128 KB。');const o=strictJSON(await file.text());if(o.schema!=='reggauge-adaptation-v1')throw Error('schema：不支持的清单版本。');if(o.modelVersion!==versionId)throw Error('modelVersion：清单与当前模型版本不一致，未导入。');if(Object.keys(o).some(k=>!['schema','modelVersion','config'].includes(k)))throw Error('清单存在未知顶层字段。');const shape=M.config();if(!o.config||Object.keys(shape).some(k=>!(k in o.config))||Object.keys(o.config).some(k=>!(k in shape)))throw Error('config：字段缺失或存在未知配置字段。');for(const k of Object.keys(shape)){if(k==='mapping'){if(!o.config.mapping||Object.keys(o.config.mapping).sort().join()!=='0,1,2'||Object.values(o.config.mapping).some(v=>typeof v!=='string'))throw Error('config.mapping：映射结构不正确。');}else if(typeof o.config[k]!==typeof shape[k])throw Error('config.'+k+'：字段类型不正确。');}cfg=clone(o.config);importError='';render();toast('清单已填入草稿，尚未保存或通过检查。');}catch(e){importError=e.message.startsWith('Unexpected')?'JSON 语法错误，未导入。':e.message;render();}}
 function showHistory(){if(live){showLiveRecords();return;}const rows=version.revisions.flatMap(r=>[...r.checks,...r.preRuns].map(b=>({...b,revision:r.id}))).sort((a,b)=>b.at.localeCompare(a.at));modal('检查与预运行记录',`<p class="dialog-description">同一修订重检追加批次，历史结果保留。</p><div class="table-wrap"><table class="record-table"><thead><tr><th>批次 / 时间</th><th>修订</th><th>类别</th><th>状态</th><th>环境版本</th></tr></thead><tbody>${rows.map(b=>`<tr><td class="mono">${esc(b.id)}<small style="display:block">${fmt(b.at)}</small></td><td>${esc(b.revision.split(' / ')[1])}</td><td>${b.kind==='check'?'必要检查':'样例预运行'}</td><td>${tag(stateText[b.state],stateColor(b.state))}</td><td>e${b.envRevision}</td></tr>`).join('')||'<tr><td colspan="5">暂无检查记录</td></tr>'}</tbody></table></div>`);}
 function diff(){const target=revisionId==='draft'?version.draft:rev(),source=version.revisions.find(r=>r.id===target?.source);if(!source){modal('修订差异','<p>当前为首份配置，没有来源修订可比较。</p>');return;}const delta=Object.keys(cfg).filter(k=>JSON.stringify(cfg[k])!==JSON.stringify(source.config[k]));modal('与来源修订对比',`<p class="dialog-description">来源：${esc(source.id)}。更改后的配置需重新检查和预运行。</p><div class="table-wrap"><table class="record-table"><thead><tr><th>字段</th><th>来源值</th><th>当前值</th></tr></thead><tbody>${delta.map(k=>`<tr><td>${k}</td><td>${esc(JSON.stringify(source.config[k]))}</td><td>${esc(JSON.stringify(cfg[k]))}</td></tr>`).join('')||'<tr><td colspan="3">当前配置与来源一致，检查结果仍需重新生成。</td></tr>'}</tbody></table></div>`);}
 async function runBatch(kind){
   if(role==='viewer'||version.disabled||active||serverAction)return;
   if(live)return runLiveBatch(kind);
   showErrors=true;if(errors().length){step=3;render();return;}try{if($('demoSaveFail').checked)throw Error('本机保存失败，尚未创建检查批次。');if(kind==='check'&&revisionId==='draft'){const r=M.freeze(versionId,cfg,identity);revisionId=r.id;refresh();saved=signature();}const r=rev(),c=r?.checks.at(-1);if(!r)throw Error('需要先提交有效契约修订。');if(kind==='pre'&&(!c||c.state!=='SUCCEEDED'||c.envRevision!==M.read().envRevision||cfg.annotation!=='complete'))throw Error('当前检查或样例标注未就绪。');const record={id:(kind==='check'?'CHECK-':'PRE-')+M.uid(),kind,state:$('demoQueue').checked?'QUEUED':'RUNNING',at:new Date().toISOString(),envRevision:M.read().envRevision,checkId:kind==='pre'?c.id:undefined,items:(kind==='check'?['配置与身份声明','环境与资源','容器调用契约']:['样例与标注','输入转换与推理','指标链路']).map(name=>({name,state:'PENDING',detail:'等待执行'}))};M.batch(versionId,revisionId,kind,record);active={id:record.id,versionId,revisionId,record,outcome:$('demoPreOutcome').value,index:0};batchTab=kind;step=3;refresh();render();if(record.state!=='QUEUED')tick();}catch(e){error=e.message;render();}}
 function tick(){const a=active;if(!a)return;a.record.state='RUNNING';a.record.items[a.index].state='RUNNING';a.record.items[a.index].detail='正在验证演示契约…';persistBatch(a);timer=setTimeout(()=>{if(active!==a)return;let failed=false,detail='通过（演示）';if(a.record.envRevision!==M.read().envRevision){failed=true;detail='检查期间环境发生变化，请重新检查。';}else if(a.record.kind==='check'){if(a.index===0)detail='模型与镜像摘要格式正确；声明值未经真实制品测量。';if(a.index===1){const cpu=cfg.environment==='ENV-DEMO-CPU';failed=cfg.cpu>(cpu?4:8)||cfg.memory>(cpu?8:32)||cfg.gpu>(cpu?0:1);detail=failed?'环境能力不兼容，请新建修订调整环境或资源声明。':'环境能力满足资源声明（演示），实时占用未测量。';}if(a.index===2)detail='入口参数数组与批次文件交换契约有效（演示）。';}else{if(a.index===0){failed=cfg.annotation!=='complete';detail=failed?'样例真值不完整。':'SAMPLESET-DEMO-001 · 5 / 5 样例与标注配对。';}if(a.index===1){failed=a.outcome==='inference'||a.outcome==='output'||cfg.scores!=='predictions.scores'||cfg.boxes!=='predictions.boxes'||cfg.labels!=='predictions.labels';detail=a.outcome==='inference'?'演示模型调用失败，未生成完整输出。':failed?'输出契约不匹配：请核对 predictions.boxes / scores / labels。':'5 / 5 输出可解析，数值有限且类别映射完整（演示）。';}if(a.index===2)detail='指标链路可用（演示），不输出正式准确性与鲁棒性结论。';}a.record.items[a.index].state=failed?'FAILED':'SUCCEEDED';a.record.items[a.index].detail=detail;if(failed||a.index===2){a.record.state=failed?'FAILED':'SUCCEEDED';persistBatch(a);active=null;refresh();render();toast(failed?'当前批次未通过，请查看原因。':'当前批次完成（演示）。');}else{a.index++;persistBatch(a);tick();}},550);}
 function persistBatch(a){try{M.batch(a.versionId,a.revisionId,a.record.kind,a.record);refresh();render();}catch{clearTimeout(timer);active=null;error='当前批次状态未能保存，请刷新后重新检查。';render();}}
 function cancel(){if(!active)return;clearTimeout(timer);const a=active;a.record.state='CANCELLED';a.record.items.forEach(i=>{if(i.state==='RUNNING')i.state='CANCELLED';});persistBatch(a);active=null;refresh();render();}
 function use(){if(live){const binding=selectedBinding();if(canUseLiveBinding(binding)&&role!=='viewer')guard(()=>location.href=oodUse?RegGaugeOODContract.testingURL(projectId,role,binding.bindingId):taskId?T.configURL(taskId,role):P.cases(projectId,role));return;}const b=current();if(role==='viewer'||revisionId==='draft'||!b?.ready||active)return;if(taskId){const t=T.getTask(taskId);if(!t||t.draft.submitted||t.draft.pending){modal('无法回填此项目配置','<p>该项目配置已提交或等待确认，请返回工作台复制为新的项目配置草稿。</p>');return;}modal('使用此适配',`<div class="detail-grid"><div><small>模型版本</small>${esc(b.modelName)} · ${esc(b.modelLabel)}</div><div><small>精确契约修订</small>${esc(b.adapter)}</div><div><small>检查依据</small>${esc(b.checkId)}</div><div><small>预运行依据</small>${esc(b.preRunId)}</div></div><p class="dialog-description">回填 ${esc(t.draft.name||'当前项目配置')}。保留已有用例、输入和规则，输入就绪性需要重新检查。</p><p id="bindingError" class="form-error" role="alert"></p>`, '<button data-close>取消</button><button id="confirmBinding" class="primary">确认并返回配置</button>');}else location.href=T.newConfigURL(projectId,role,b);}
 document.addEventListener('click',async e=>{const b=e.target.closest('button,a');if(!b||b.disabled)return;if(serverAction){e.preventDefault();return;}if(b.dataset.registryFilter){stateFilter=b.dataset.registryFilter;query='';renderList();document.querySelector('[data-registry-filter="'+stateFilter+'"]')?.focus({preventScroll:true});return;}if(b.dataset.contractCheck){guard(()=>{screen='work';const selected=M.get(b.dataset.contractCheck);load(b.dataset.contractCheck,oodUse?undefined:selected?.version.revisions.at(-1)?.id||undefined);batchTab=b.dataset.contractBatch||'check';step=3;render();scrollTo(0,0);});return;}if(b.dataset.step){step=+b.dataset.step;render();scrollTo(0,0);$('stepTitle').focus({preventScroll:true});return;}if(b.dataset.fix){step=+b.dataset.fixStep;render();$(b.dataset.fix)?.focus();return;}if(b.dataset.version){guard(()=>{screen='work';step=1;load(b.dataset.version);render();scrollTo(0,0);});return;}if(b.dataset.newVersion){guard(()=>register('version',b.dataset.newVersion));return;}if(b.dataset.batchTab){batchTab=b.dataset.batchTab;render();return;}if(b.hasAttribute('data-contract-drawer-close')){$('contractDrawer')?.close();return;}if(b.closest('#contractDrawer')&&b.dataset.action&&b.dataset.action!=='contractInfo')$('contractDrawer')?.close();if(b.hasAttribute('data-close')){$('modelDialog').close();return;}if(b.matches('a[href]')&&(dirty()||active)){e.preventDefault();guard(()=>location.href=b.getAttribute('href'));return;}
 switch(b.dataset.action){case 'backFromContract':returnFromContract();break;case 'contractInfo':openContractDrawer();break;case 'registerRuntime':guard(openRuntimeBinding);break;case 'returnConfig':guard(()=>location.href=T.configURL(taskId,role));break;case 'list':guard(()=>{screen='list';render();scrollTo(0,0);});break;case 'newModel':guard(()=>register('model'));break;case 'newVersion':guard(()=>register('version'));break;case 'save':save();break;case 'saveSensorContract':void saveSensorContract();break;case 'keepDraftInput':if(draftConflict){const d=draftConflict.draft;version.draft={...version.draft,revision:d.revision,hash:d.hash,frozenRevisionId:d.frozenRevisionId};draftConflict=null;error='';void save();}break;case 'useServerDraft':if(draftConflict){applyServerDraft(draftConflict);draftConflict=null;error='';render();toast('已采用服务器草稿。');}break;case 'draft':guard(()=>{load(versionId,'draft');render();});break;case 'copyRevision':if(live){void copyLiveRevision();break;}try{M.copyRevision(versionId,revisionId);load(versionId,'draft');step=1;render();}catch(e){error=e.message;render();}break;case 'check':runBatch('check');break;case 'pre':runBatch('pre');break;case 'cancelBatch':cancel();break;case 'releaseQueue':if(active){active.record.state='RUNNING';tick();}break;case 'history':showHistory();break;case 'diff':if(live)void compareLiveRevision();else diff();break;case 'use':use();break;case 'manifest':modal('当前配置清单',`<p class="dialog-description">当前模型与契约的登记配置。</p><pre>${esc(JSON.stringify(live&&!rev()&&selectedBinding()?selectedBinding().protocol:configManifest(),null,2))}</pre>`);break;case 'template':if(role!=='viewer')download(configManifest(),'模型契约-'+version.label+'-演示模板.json');break;case 'reload':scene='normal';$('demoScene').value='normal';render();break;case 'clearSearch':query='';stateFilter='all';render();break;}
 switch(b.id){case 'continueEdit':$('leaveDialog').close();break;case 'discardLeave':$('leaveDialog').close();load(versionId,revisionId);leaveAction?.();break;case 'saveLeave':await saveAndContinue();break;case 'closeDemoTools':$('demoTools').open=false;$('demoToolsToggle').focus();break;case 'changeEnvironment':M.changeEnvironment();refresh();render();toast('演示环境版本已变化，已有验证需重新检查。');break;case 'confirmBinding':{const binding=current(),t=T.getTask(taskId);if(!binding?.ready||!t||t.draft.project!==projectId||t.draft.submitted||t.draft.pending){$('bindingError').textContent='适配或项目状态已变化，请重新选择。';break;}try{if($('demoSaveFail').checked)throw Error();T.saveDraft(M.bind(t.draft,binding),t.step||1,new Date().toISOString());location.href=T.configURL(t.id,role);}catch{$('bindingError').textContent='项目配置草稿未保存，当前适配选择保留，可重试。';}break;}}
 if(b.dataset.nav)guard(()=>{
   const destination={'工作台':P.hall,'首页':r=>P.cards(r,projectId),'知识库':P.knowledge,'结果与报告':P.center,'系统管理':P.system}[b.dataset.nav];
   if(!destination){modal(b.dataset.nav,'<p>此全局页面尚未绘制。</p>');return;}
   const href=destination(role);
   if(window.RegGaugeNavigate)void window.RegGaugeNavigate(href,b);
   else location.href=href;
 });});
 document.addEventListener('input',e=>{const k=e.target.dataset.field;if(k&&editable()&&!serverAction){if(k==='identity'&&!version.identityLocked)identity=e.target.value;else if(k.startsWith('mapping.'))cfg.mapping[k.slice(8)]=e.target.value;else if(k!=='identity')cfg[k]=['cpu','memory','gpu','timeout'].includes(k)?Number(e.target.value):e.target.value;if(fieldIssue?.field===(k.startsWith('mapping.')?'mapping-'+k.slice(8):k)){fieldIssue=null;e.target.removeAttribute('aria-invalid');const message=$(e.target.id+'-error');if(message)message.textContent='';}
 if($('saveState'))$('saveState').textContent=dirty()?'有未保存修改':live?'草稿已保存':'本机草稿已保存';}if(e.target.id==='modelSearch'){const caret=e.target.selectionStart;query=e.target.value;renderList();$('modelSearch').focus();$('modelSearch').setSelectionRange(caret,caret);}});
 document.addEventListener('change',e=>{if(e.target.dataset.field&&e.target.tagName==='SELECT'&&editable())render();switch(e.target.id){case 'contractRuntimeBinding':bindingId=e.target.value;evidence=null;probe=null;render();break;case 'versionSelect':{const id=e.target.value;e.target.value=versionId;guard(()=>{load(id);step=1;render();});break;}case 'revisionSelect':{const id=e.target.value;e.target.value=revisionId;guard(()=>{load(versionId,id);render();});break;}case 'modelStateFilter':stateFilter=e.target.value;renderList();break;case 'demoRole':{const next=e.target.value;guard(()=>{role=next;render();});break;}case 'demoScene':scene=e.target.value;guard(()=>{screen='list';render();});break;}});
 $('modelDialog').addEventListener('close',()=>{if(opener?.isConnected)opener.focus({preventScroll:true});});$('contractDrawer').addEventListener('close',()=>{if(contractDrawerOpener?.isConnected)contractDrawerOpener.focus({preventScroll:true});});window.addEventListener('pagehide',stopRevisionPolling);window.addEventListener('beforeunload',e=>{if(dirty()||active||caseDirty()||serverAction){e.preventDefault();e.returnValue='';}});
 document.addEventListener('click',e=>{if($('demoTools').open&&!$('demoTools').contains(e.target))$('demoTools').open=false;});document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('demoTools').open&&!document.querySelector('dialog[open]')){$('demoTools').open=false;$('demoToolsToggle').focus();}});
 document.addEventListener('input',e=>{if(!caseId||!e.target.dataset.caseField)return;const path=e.target.dataset.caseField,value=e.target.type==='number'?(e.target.value===''&&['m','decay'].includes(path)?null:Number(e.target.value)):e.target.value;caseSet(path,value);caseError='';});
 document.addEventListener('change',e=>{if(!caseId||!e.target.dataset.caseField)return;const path=e.target.dataset.caseField,value=e.target.type==='checkbox'?e.target.checked:e.target.type==='number'?(e.target.value===''&&['m','decay'].includes(path)?null:Number(e.target.value)):e.target.value;caseSet(path,value);caseError='';renderCaseConfiguration();});
 document.addEventListener('change',e=>{if(caseId&&e.target.id==='demoRole')setTimeout(renderCaseConfiguration,0);});
 document.addEventListener('click',e=>{if(!caseId)return;const b=e.target.closest('[data-case-action]');if(!b||b.disabled)return;if(b.dataset.caseAction==='info'){openCaseInfoDrawer();return;}if(b.dataset.caseAction==='save')saveCaseConfiguration(false);if(b.dataset.caseAction==='save-return'){$('modelDialog').close();saveCaseConfiguration(true);}if(b.dataset.caseAction==='discard-return'){caseSaved=JSON.stringify(caseDraft);location.href=caseReturnURL(caseTask());}});
 if(caseId)setTimeout(renderCaseConfiguration,0);
 window.addEventListener('reggauge-back',e=>{e.detail.handled=true;if(caseId){returnFromCase();return;}if(screen==='work'&&step>1){step--;render();return;}guard(()=>{if(screen==='work'){screen='list';render();scrollTo(0,0);}else location.href=P.config(projectId,role);});});
 document.addEventListener('input',e=>{const k=e.target.dataset?.sensorField;if(!k||!sensorDraft||!sensorEditable()||sensorBusy)return;sensorDraft[k]=e.target.value;sensorError='';});
 // A page reload cannot continue a simulated worker; preserve its batch as interrupted.
 if(version){for(const r of version.revisions)for(const b of [...r.checks,...r.preRuns])if(['QUEUED','RUNNING'].includes(b.state)){b.state='INTERRUPTED';b.items.forEach(i=>{if(i.state==='RUNNING')i.state='INTERRUPTED';});M.batch(versionId,r.id,b.kind,b);}refresh();}render();
})();
