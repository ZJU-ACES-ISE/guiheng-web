'use strict';
/* Local workflow prototype. Dataset manifests are metadata; results are explicit fixtures. */
window.RegGaugeTesting = (() => {
  const P=RegGaugeProjects,T=RegGaugeTasks,M=RegGaugeModels,D=RegGaugeRegulations;
  const PAGE='testing.html',FLOW='catalog-testing-v1',ASSETS='reggauge-dataset-manifests-v1';
  const clone=x=>JSON.parse(JSON.stringify(x)),uid=()=>Date.now().toString(36).toUpperCase()+'-'+Math.random().toString(36).slice(2,6).toUpperCase();
  const SPECIAL_MAPPING='__per_case__',categoryDictionary=M.categoryDictionary;
  const TEMPLATE_VERSION='KB-'+D.snapshotVersion;
  const metric=(id,name,unit,direction,min,max,step)=>({id,name,unit,direction,min,max,step});
  const ratio=(id,name,direction='min')=>metric(id,name,'比例（0–1）',direction,0,1,0.01);
  const metricCatalog={
    detection:[ratio('ap50','AP50'),ratio('map5095','mAP@[0.50:0.95]'),ratio('precision','Precision'),ratio('recall','Recall')],
    detection3d:[ratio('bev-ap','BEV AP'),ratio('3d-ap','3D AP'),ratio('3d-recall','3D Recall')],
    classification:[ratio('accuracy','Accuracy'),ratio('macro-precision','Macro Precision'),ratio('macro-recall','Macro Recall'),ratio('macro-f1','Macro F1')],
    segmentation:[ratio('miou','mIoU'),ratio('pixel-accuracy','Pixel Accuracy'),ratio('mean-dice','Mean Dice')],
    'instance-segmentation':[ratio('instance-precision','Instance Precision'),ratio('instance-recall','Instance Recall'),ratio('mean-mask-iou','Mean Mask IoU')],
    tracking:[ratio('mota','MOTA'),ratio('motp','MOTP'),ratio('idf1','IDF1')],
    lane:[metric('lane-iou','Lane IoU','比例（0–1）','min',0,1,0.01),metric('lateral-error','横向误差','m','max',0,10,0.01)]
  };
  const branchMetricCatalog={
    oodRecognition:[ratio('ood-auroc','OOD AUROC'),ratio('ood-aupr','OOD AUPR'),metric('ood-fpr95','OOD FPR@95TPR','%','max',0,100,0.1)],
    fallback:[ratio('fallback-success-rate','回退成功率'),metric('recovery-time','故障恢复时间','s','max',0,600,0.1),metric('unsafe-fallback-rate','不安全回退率','%','max',0,100,0.1)],
    attack:[metric('attack-success-rate','攻击成功率','%','max',0,100,0.1),ratio('attack-detection-rate','攻击检出率'),metric('attack-latency','攻击响应时间','ms','max',0,60000,1)],
    recovery:[metric('recovery-time','故障恢复时间','s','max',0,600,0.1),ratio('recovery-success-rate','恢复成功率'),metric('failure-rate','故障率','%','max',0,100,0.1)]
  };
  const resolvedLevelValues={'TC-ROB-01':{label:'σ',values:{1:'0.01',2:'0.03',3:'0.05',4:'0.08',5:'0.12'}}};
  function templateResolvedParameter(c,p){const label=p.label+' '+p.name;return /随机种子/.test(label)||(c?.id?.startsWith('TC-ROB')&&(/等级映射/.test(label)||/重复次数/.test(label)));}
  function editableCaseParameters(c){return c.parameters.filter(p=>p.owner!=='platform'&&!templateResolvedParameter(c,p));}
  function caseSampleCount(d,id){if(d.executionMode==='dataset'&&id?.startsWith('TC-OOD')){if(d.ood?.assessment==='recognition'){const p=oodRecognitionPlan(d);return p.normal.samples.length+p.ood.samples.length;}const rows=datasetRows(d);return d.ood?.referenceType==='training-unknown'?rows.length:rows.filter(s=>d.ood?.sampleStatus?.[s.id]==='outside-reference').length;}return sampleCount(d);}
  function resolvedParameterText(c,cfg,level,label){const template=cfg.templateVersion||TEMPLATE_VERSION,levelValue=resolvedLevelValues[c.id]?.values?.[level],resolved=editableCaseParameters(c).flatMap(p=>{const value=cfg.fields?.[p.name];if(p.owner==='select'&&String(value??'').trim())return [`${p.label}=${value}`];if(p.owner==='fill'&&cfg.overrides?.[p.name]&&String(value??'').trim())return [`${p.label}=${value}`];return [];});const head=level?`${label} · ${levelValue?`${resolvedLevelValues[c.id].label}=${levelValue}`:`按模板 ${template} 解析`}`:label;return [head,...resolved].filter(Boolean).join(' · ');}
  const defaultOod=()=>({referenceType:'training-unknown',referenceDescription:'',referenceEvidence:'',referenceDatasetId:'',scopeAcknowledged:false,trainingUnknownAcknowledged:false,assessment:'impact',sampleStatus:{},recognition:{normal:{datasetId:'',split:'all'},ood:{datasetId:'',split:'all'},calibration:{datasetId:'',split:'all'},thresholdMode:'ranking',threshold:'',thresholdSource:'',targetFpr:5,granularity:'image',reviews:{},audit:[],conflicts:[]}});
  const oodReferenceLabels={'output-contract':'模型输出类别契约','manufacturer-declared':'车企声明的适用范围（ODD）','project-reference':'本项目参考数据分布','training-unknown':'训练分布未知'};
  function referenceAsset(d){return d.ood?.referenceDatasetId?assets(d.project).find(a=>a.id===d.ood.referenceDatasetId)||null:null;}
  function oodReferenceDetails(d){const o=d.ood||defaultOod(),type=oodReferenceLabels[o.referenceType]?o.referenceType:'training-unknown',binding=modelBinding(d),config=binding?.config||{},classes=Object.entries(config.mapping||{}).filter(([,name])=>String(name||'').trim()&&name!=='ignore').map(([id,name])=>`${id} → ${name}`).join('、'),ref=type==='project-reference'?referenceAsset(d):null;
    const description=type==='output-contract'?`模型输出类别：${classes||'契约未登记类别映射'}`:type==='manufacturer-declared'?o.referenceDescription||'未填写车企声明范围':type==='project-reference'&&ref?`${ref.name} / ${ref.version} · ${ref.format||ref.modality} · ${ref.samples.length} 条样本`:'训练分布未知，未声明训练数据或场景边界';
    const evidence=type==='output-contract'?`${binding?.modelName||'被测模型'} ${binding?.modelLabel||''} · 契约 ${binding?.adapter||'未记录'}`:type==='manufacturer-declared'?o.referenceEvidence||'未提供声明文件或版本':type==='project-reference'&&ref?`数据版本 ${ref.id} · 指纹 ${ref.fingerprint}`:'用户登记为未知；不推断训练分布';
    return {type,label:oodReferenceLabels[type],description,evidence,referenceDataset:ref?{id:ref.id,name:ref.name,version:ref.version,format:ref.format,modality:ref.modality,taskType:ref.taskType,fingerprint:ref.fingerprint}:null,trainingDistribution:type==='training-unknown'?'unknown':'not-verified'};
  }
  const modeLabel=m=>m==='simulation'?'仿真测试':m==='dataset'?'数据集测试':'待选择方式';
  const caseById=id=>D.catalog.find(c=>c.id===id);
  function applicableModes(id){
    const modes=caseById(id)?.modes||[];
    const live=window.RegGaugeLive;
    const datasetSuite=live?.generalization?.caseId===id||live?.robustness?.cases?.some(c=>c.caseId===id);
    return datasetSuite?modes.filter(mode=>mode==='dataset'):modes;
  }
  const oodSampleKey=(assetId,id)=>assetId+'::'+id;
  function oodRoleRows(d,role){const cfg=d.ood?.recognition?.[role],a=cfg&&assets(d.project).find(x=>x.id===cfg.datasetId);return a?(a.samples.filter(x=>cfg.split==='all'||x.split===cfg.split).map(sample=>({...sample,datasetId:a.id,key:oodSampleKey(a.id,sample.id)}))):[];}
  function oodRecognitionPlan(d){
    const cfg=d.ood.recognition,ref=oodReferenceDetails(d),signature=JSON.stringify([ref.type,ref.description,ref.evidence]),result={referenceSignature:signature,granularity:cfg.granularity||'image',positiveClass:'OOD',negativeClass:'正常',scoreDirection:modelBinding(d)?.config?.oodScoreDirection||'higher',thresholdMode:cfg.thresholdMode,threshold:cfg.thresholdMode==='fixed'?Number(cfg.threshold):null,thresholdSource:cfg.thresholdSource||'',targetFpr:cfg.targetFpr};
    for(const role of ['normal','ood','calibration']){const a=assets(d.project).find(x=>x.id===cfg[role]?.datasetId),rows=oodRoleRows(d,role),expected=role==='ood'?'outside-reference':'in-reference';result[role]={datasetId:a?.id||'',version:a?.version||'',fingerprint:a?.fingerprint||'',split:cfg[role]?.split||'all',samples:rows.filter(x=>{const review=cfg.reviews[x.key];return review?.status===expected&&review.basis?.trim()&&review.referenceSignature===signature;}),excluded:rows.filter(x=>{const review=cfg.reviews[x.key];return !(review?.status===expected&&review.basis?.trim()&&review.referenceSignature===signature);}).map(x=>({id:x.id,key:x.key,status:cfg.reviews[x.key]?.status||'candidate'}))};}
    if(cfg.thresholdMode!=='calibrate')result.calibration={datasetId:'',samples:[],excluded:[]};
    return result;
  }
  function recognitionSummary(p){return {thresholdMode:p.thresholdMode,normal:{sampleCount:p.normal.samples.length},ood:{sampleCount:p.ood.samples.length},calibration:{sampleCount:p.calibration.samples.length}};}
  function inputSamplesFor(record,unit){if(unit.inputSamples)return unit.inputSamples;const p=record.snapshot.data.ood?.recognitionPlan;return unit.recognitionPlan&&p?[...p.normal.samples,...p.ood.samples]:record.snapshot.data.samples||[];}
  function oodRecognitionErrors(d){
    const cfg=d.ood.recognition,p=oodRecognitionPlan(d),cap=modelBinding(d)?.config?.oodOutput,errors=[];
    for(const role of ['normal','ood',...(cfg.thresholdMode==='calibrate'?['calibration']:[])]){const asset=assets(d.project).find(a=>a.id===cfg[role]?.datasetId);if(asset&&(asset.modality!=='image'||asset.taskType!==modelBinding(d)?.taskType))errors.push(role+' 数据版本与当前模型模态 / 任务不匹配');}
    if(!p.normal.samples.length)errors.push('正常对照集需要至少一条有依据的范围内样本');if(!p.ood.samples.length)errors.push('OOD 测试集需要至少一条有依据的范围外样本');
    const identities=x=>['key:'+x.key,'file:'+x.file,...(x.sha256?['hash:'+x.sha256]:[]),...(x.sequenceId||x.groupId?['group:'+(x.sequenceId||x.groupId)]:[])],overlap=(a,b)=>{const known=new Set(b.flatMap(identities));return a.some(x=>identities(x).some(key=>known.has(key)));};
    if(overlap(oodRoleRows(d,'normal'),oodRoleRows(d,'ood')))errors.push('正常与 OOD 测试范围存在重复样本 / 文件 / 序列');
    if(!['ranking','fixed','calibrate','reject'].includes(cfg.thresholdMode))errors.push('选择有效的分数判别方式');
    if(cfg.granularity!=='image')errors.push('当前识别流程仅支持整图 / 帧级，目标级未知类评价尚未接入');
    if(cap==='reject'&&cfg.thresholdMode!=='reject')errors.push('仅有二元拒识输出，请选择模型拒识工作点');if(cap==='score'&&cfg.thresholdMode==='reject')errors.push('未知分数输出请选择排序、固定阈值或独立校准');
    if(cfg.thresholdMode==='fixed'&&(!String(cfg.threshold).trim()||!Number.isFinite(Number(cfg.threshold))||!cfg.thresholdSource.trim()))errors.push('固定分数阈值需要有限数值和来源版本');
    if(cfg.thresholdMode==='calibrate'){if(!p.calibration.samples.length)errors.push('独立校准集需要有依据的正常样本');if(!(Number(cfg.targetFpr)>0&&Number(cfg.targetFpr)<100))errors.push('校准目标正常误报率须大于 0 且小于 100%');if(overlap(oodRoleRows(d,'calibration'),[...oodRoleRows(d,'normal'),...oodRoleRows(d,'ood')]))errors.push('校准与测试范围存在重复样本 / 文件 / 序列，需按片段隔离');}
    const active=new Set([...oodRoleRows(d,'normal'),...oodRoleRows(d,'ood'),...(cfg.thresholdMode==='calibrate'?oodRoleRows(d,'calibration'):[])].map(x=>x.key));if(cfg.conflicts.some(c=>active.has(c.key)))errors.push('存在未解决的导入标签冲突，请逐条复核');
    return errors;
  }
  function metricOptions(d,c){
    const task=modelBinding(d)?.taskType,base=metricCatalog[task]||[];
    if(c?.id?.startsWith('TC-OOD'))return d.ood?.assessment==='recognition'?(modelBinding(d)?.config?.oodOutput==='reject'?[metric('normal-fpr','正常样本误报率','%','max',0,100,0.1),ratio('ood-recall','OOD 检出率'),metric('ood-miss','OOD 漏检率','%','max',0,100,0.1)]:[...branchMetricCatalog.oodRecognition,...(d.ood.recognition?.thresholdMode==='ranking'?[]:[metric('normal-fpr','正常样本误报率','%','max',0,100,0.1),ratio('ood-recall','OOD 检出率')])]):d.ood?.assessment==='fallback'?branchMetricCatalog.fallback:base;
    if(c?.id?.startsWith('TC-ADV'))return branchMetricCatalog.attack;
    if(c?.id?.startsWith('TC-SAFE')||c?.id?.startsWith('TC-SEN')||c?.id?.startsWith('TC-FUS'))return branchMetricCatalog.recovery;
    if(c?.id?.startsWith('TC-ROB'))return [...base,metric('relative-degradation','相对性能下降','%','max',0,100,0.1)];
    return base;
  }
  const metricByName=(defs,name)=>defs.find(m=>m.name===name||m.id===name);
  function normalizeMetricConfig(cfg,caseId,d){
    const c=caseById(caseId),defs=metricOptions(d,c),byId=new Map(defs.map(m=>[m.id,m]));
    if(!cfg.selectedMetrics?.length){const legacy=metricByName(defs,cfg.metric);cfg.selectedMetrics=legacy?[legacy.id]:(defs[0]?[defs[0].id]:[]);}
    cfg.selectedMetrics=cfg.selectedMetrics.filter(id=>byId.has(id));
    if(!cfg.selectedMetrics.length&&defs[0])cfg.selectedMetrics=[defs[0].id];
    if(!cfg.thresholds||typeof cfg.thresholds!=='object')cfg.thresholds={};
    if(cfg.decisionMode==='approved'&&cfg.m!==null&&cfg.m!==undefined&&cfg.selectedMetrics[0]&&cfg.thresholds[cfg.selectedMetrics[0]]===undefined)cfg.thresholds[cfg.selectedMetrics[0]]=Number(cfg.m);
    if(c?.id.startsWith('TC-ROB')&&Number.isFinite(Number(cfg.decay))&&cfg.decay!==null&&byId.has('relative-degradation')){if(!cfg.selectedMetrics.includes('relative-degradation'))cfg.selectedMetrics.push('relative-degradation');if(cfg.thresholds['relative-degradation']===undefined)cfg.thresholds['relative-degradation']=Number(cfg.decay);}
    cfg.metric=byId.get(cfg.selectedMetrics[0])?.name||defs[0]?.name||cfg.metric||'';
    return cfg;
  }
  function ensureDraft(d){
    if(!d.dataset)d.dataset={id:'',split:'all',scope:'all',start:1,end:100,excludeReason:'',mapping:{},mappingConfirmed:false,baseline:'new',baselineRun:'',check:null};
    if(!d.dataset.mapping)d.dataset.mapping={};
    if(!d.dataset.specialHandling)d.dataset.specialHandling={};
    for(const [classId,policies] of Object.entries(d.dataset.specialHandling))if(!policies||typeof policies!=='object'||Array.isArray(policies))d.dataset.specialHandling[classId]={};
    if(!d.ood)d.ood=defaultOod();
    if(!d.ood.referenceType){const legacy=[d.ood.knownClassScope,d.ood.knownSceneScope,d.ood.scopeBasis].filter(Boolean).join('；');d.ood.referenceType='training-unknown';d.ood.legacyScopeNote=legacy;d.ood.trainingUnknownAcknowledged=false;d.ood.scopeAcknowledged=false;d.ood.sampleStatus={};}
    if(!oodReferenceLabels[d.ood.referenceType])d.ood.referenceType='training-unknown';
    d.ood.referenceDescription=String(d.ood.referenceDescription||'');d.ood.referenceEvidence=String(d.ood.referenceEvidence||'');d.ood.referenceDatasetId=String(d.ood.referenceDatasetId||'');
    d.ood.scopeAcknowledged=!!d.ood.scopeAcknowledged;d.ood.trainingUnknownAcknowledged=!!d.ood.trainingUnknownAcknowledged;
    if(!['impact','recognition','fallback'].includes(d.ood.assessment))d.ood.assessment='impact';
    if(!d.ood.sampleStatus)d.ood.sampleStatus={};
    if(!d.ood.recognition)d.ood.recognition=defaultOod().recognition;
    for(const role of ['normal','ood','calibration'])if(!d.ood.recognition[role])d.ood.recognition[role]={datasetId:'',split:'all'};
    for(const key of ['reviews','audit','conflicts'])if(!d.ood.recognition[key])d.ood.recognition[key]=key==='reviews'?{}:[];
    for(const [id,status] of Object.entries(d.ood.sampleStatus)){if(status==='confirmed')d.ood.sampleStatus[id]='outside-reference';else if(status==='known')d.ood.sampleStatus[id]='in-reference';}
    if(d.ood.referenceType==='training-unknown'){d.ood.assessment='impact';Object.keys(d.ood.sampleStatus).forEach(id=>d.ood.sampleStatus[id]='candidate');}
    for(const [caseId,cfg] of Object.entries(d.caseConfigs||{})){
      if(!cfg.fields)cfg.fields={};
      normalizeMetricConfig(cfg,caseId,d);
      if(!cfg.metricVersion)cfg.metricVersion=TEMPLATE_VERSION;
      if(cfg.decisionMode===undefined){cfg.decisionMode='result-only';cfg.legacyExampleThreshold=cfg.m??null;cfg.m=null;cfg.decay=null;}
      if(!cfg.templateVersion)cfg.templateVersion=TEMPLATE_VERSION;
      if(!Array.isArray(cfg.levels))cfg.levels=Array.isArray(d.levels)?[...d.levels]:[1,2,3];
      if(!cfg.overrides)cfg.overrides=Object.fromEntries(Object.entries(cfg.fields||{}).map(([key,value])=>[key,!!String(value??'').trim()]));
      if(!d.submitted&&cfg.decisionMode==='approved'&&!cfg.ruleRef){cfg.legacyGate={name:cfg.gateBasis,version:cfg.gateVersion,thresholds:clone(cfg.thresholds||{})};cfg.decisionMode='result-only';cfg.gateApproved=false;cfg.configured=false;}
      if(!cfg.gateBasis)cfg.gateBasis='';if(!cfg.gateVersion)cfg.gateVersion='';
    }
    return d;
  }
  function deriveSeed(seed,key){let h=2166136261;for(const ch of String(key))h=Math.imul(h^ch.charCodeAt(0),16777619);return (Number(seed)+((h>>>0)%2147483647))%2147483647;}
  const classes=categoryDictionary.map((category,index)=>({id:String(index),name:category.id}));
  function samples(count,missing=0){return Array.from({length:count},(_,i)=>({id:'road-'+String(i+1).padStart(4,'0'),file:'images/'+String(i+1).padStart(4,'0')+'.jpg',annotation:i>=count-missing?'':'labels/'+String(i+1).padStart(4,'0')+'.json',split:'test',scene:i%3===0?'夜间':'日间'}));}
  const fixtures=[
    {id:'DATA-ROAD-DEMO-v1',project:'PRJ-DEMO-001',name:'道路目标检测测试集',version:'v1.0',modality:'image',taskType:'detection',format:'COCO Detection',classes,samples:samples(100),origin:'平台示例',demo:true,fingerprint:'DEMO-ROAD-100-v1'},
    {id:'DATA-NIGHT-DEMO-v1',project:'PRJ-DEMO-001',name:'夜间道路补标测试集',version:'v1.0',modality:'image',taskType:'detection',format:'COCO Detection',classes,samples:samples(60,2).map(s=>({...s,scene:'夜间'})),origin:'平台示例 · 2 条缺失标注',demo:true,fingerprint:'DEMO-NIGHT-60-v1'},
    {id:'DATA-LIDAR-DEMO-v1',project:'PRJ-DEMO-001',name:'道路点云测试集',version:'v1.0',modality:'pointcloud',taskType:'detection3d',format:'点云清单',classes,samples:samples(40).map(s=>({...s,file:s.file.replace('.jpg','.bin')})),origin:'平台示例',demo:true,fingerprint:'DEMO-LIDAR-40-v1'}
  ];
  function assets(project){const custom=JSON.parse(localStorage.getItem(ASSETS)||'[]');if(!Array.isArray(custom))throw Error('数据集登记记录无法读取，请检查本机存储。');return [...fixtures,...custom].filter(a=>a.project===project);}
  const asset=d=>assets(d.project).find(a=>a.id===d.dataset.id);
  function modelChoices(project){return M.bindingChoices(project);}
  function modelBinding(d){
    if(window.RegGaugeLive&&d.runtimeBindingId){
      const b=RegGaugeLive.bindings.find(item=>item.bindingId===d.runtimeBindingId&&item.projectId===d.project&&item.modelVersionId===d.model&&item.adapterVersionId===d.adapter);
      if(!b)return null;
      return {project:b.projectId,modelVersion:b.modelVersionId,modelName:b.modelName,modelLabel:b.modelVersionLabel,
        adapter:b.adapterVersionId,taskType:'detection',ready:!!(b.reuseAllowed&&b.readiness?.valid&&!b.disabled),config:{}};
    }
    return d.model?M.selection(d.model,d.adapter):null;
  }
  function fresh(project=P.DEFAULT,mode='',caseId=''){
    const d=T.fresh(),b=modelChoices(project).find(x=>x.ready);
    Object.assign(d,{workflow:FLOW,project,name:'',executionMode:mode,selected:caseId&&caseById(caseId)?[caseId]:[],caseConfigs:{},model:b?.modelVersion||'',adapter:b?.adapter||'',modelName:b?.modelName||'',modelLabel:b?.modelLabel||'',modelReady:!!b?.ready,submitted:null,preflight:false});
    d.dataset={id:'',split:'all',scope:'all',start:1,end:100,excludeReason:'',mapping:Object.fromEntries(categoryDictionary.map((category,index)=>[String(index),category.id])),specialHandling:{},mappingConfirmed:false,baseline:'new',baselineRun:'',check:null};
    d.simulation={environment:'CARLA-DEMO',map:'Town04',scene:'straight-perception',weather:'clear',control:'scenario',duration:60,fixedDelta:0.05,sensorHz:20,check:null};
    d.repeat=1;d.seed=42;d.levels=[1,2,3];d.ood=defaultOod();d.reporting='exploratory';d.step=1;return d;
  }
  function compatibility(c,d){
    if(!d.executionMode)return '先选择测试方式';
    if(!applicableModes(c.id).includes(d.executionMode))return '不支持'+modeLabel(d.executionMode);
    const b=modelBinding(d);
    if(!b?.ready)return '先选择已验证的模型契约';
    if(b.taskType!=='detection')return '此模型尚无本流程的样例评价协议';
    if(['TC-ACC-02','TC-ACC-10'].includes(c.id)||/^TC-ROB-(0[1-9]|1[0-7])$/.test(c.id))return '';
    if(c.id==='TC-ROB-18')return '需先登记连续强度标定档案';
    if(c.id.startsWith('TC-SAFE'))return '当前模型没有车辆决策与控制接口';
    if(c.id.startsWith('TC-ADV'))return '当前模型未登记攻击适配能力';
    if(c.id.startsWith('TC-OOD'))return '';
    if(c.id.startsWith('TC-SEN')){
      // Live: sensor cases follow the same dataset / simulation wizard as other cases (local demo run).
      if(!window.RegGaugeLive)return '当前契约未登记传感器状态／融合接口';
      return '';
    }
    if(c.id.startsWith('TC-FUS'))return '当前契约未登记传感器状态／融合接口';
    return '与当前 2D 目标检测契约不匹配';
  }
  function datasetRows(d){
    const a=asset(d);if(!a)return [];
    const rows=a.samples.filter(s=>d.dataset.split==='all'||s.split===d.dataset.split);
    if(d.dataset.scope==='valid')return rows.filter(s=>s.annotation);
    if(d.dataset.scope==='range')return rows.slice(Number(d.dataset.start)-1,Number(d.dataset.end));
    return rows;
  }
  const sampleCount=d=>d.executionMode==='dataset'?(d.ood?.assessment==='recognition'&&d.selected?.length&&d.selected.every(id=>id.startsWith('TC-OOD'))?oodRecognitionPlan(d).normal.samples.length+oodRecognitionPlan(d).ood.samples.length:datasetRows(d).length):Math.round(Number(d.simulation.duration)*Number(d.simulation.sensorHz));
  function inputFingerprint(d){return JSON.stringify({mode:d.executionMode,project:d.project,model:d.model,adapter:d.adapter,dataset:{...d.dataset,check:null},simulation:{...d.simulation,check:null},ood:d.ood||null});}
  function preflightFingerprint(d){return JSON.stringify({input:inputFingerprint(d),name:d.name,selected:d.selected,caseConfigs:d.caseConfigs,repeat:d.repeat,seed:d.seed,levels:d.levels});}
  function mappingAssets(d){const ids=[d.dataset.id];if(d.ood?.assessment==='recognition')for(const role of ['normal','ood',...(d.ood.recognition?.thresholdMode==='calibrate'?['calibration']:[])])ids.push(d.ood.recognition?.[role]?.datasetId);return assets(d.project).filter(a=>ids.includes(a.id));}
  function mappingConfig(d,id){if(id===d.dataset.id)return d.dataset;if(!d.dataset.additionalClassMappings)d.dataset.additionalClassMappings={};if(!d.dataset.additionalClassMappings[id]){const a=assets(d.project).find(a=>a.id===id);d.dataset.additionalClassMappings[id]={mapping:Object.fromEntries((a?.classes||[]).map(c=>[c.id,categoryDictionary.some(v=>v.id===c.name)?c.name:SPECIAL_MAPPING])),specialHandling:{},mappingConfirmed:false};}return d.dataset.additionalClassMappings[id];}
  function frozenClassMappings(d){return mappingAssets(d).map(a=>({datasetId:a.id,name:a.name,version:a.version,fingerprint:a.fingerprint,classes:clone(a.classes),mapping:clone(mappingConfig(d,a.id).mapping),specialHandling:clone(mappingConfig(d,a.id).specialHandling),confirmed:!!mappingConfig(d,a.id).mappingConfirmed}));}
  function categoryMappingReview(d,a){
    const config=mappingConfig(d,a?.id||d.dataset.id),classes=a?.classes||[],supported=new Set(Object.values(modelBinding(d)?.config?.mapping||{}).filter(value=>value&&value!=='ignore')),cases=(d.selected||[]).map(caseById).filter(Boolean).filter(c=>a?.id===d.dataset.id||c.id.startsWith('TC-OOD')),issues=[];let specialCount=0;
    for(const item of classes){
      const target=config.mapping?.[item.id];
      if(categoryDictionary.some(category=>category.id===target)){if(supported.has(target))continue;issues.push(`${item.name} → ${target}：当前模型契约没有该统一类别的输出映射`);continue;}
      if(target!==SPECIAL_MAPPING){issues.push(`${item.name}：请映射到统一类别，或选择“无法映射，按用例处理”`);continue;}
      specialCount++;
      if(!cases.length){issues.push(`${item.name}：先选择测试用例，再指定逐用例处理`);continue;}
      for(const testCase of cases){
        const policy=config.specialHandling?.[item.id]?.[testCase.id]||{};
        if(policy.mode==='block'){issues.push(`${item.name} / ${testCase.name}：已选择阻止执行`);continue;}
        if(policy.mode==='unknown'&&!testCase.id.startsWith('TC-OOD')){issues.push(`${item.name} / ${testCase.name}：未知类只适用于 OOD 用例`);continue;}
        if(policy.mode==='ignore'&&!String(policy.protocol||'').trim()){issues.push(`${item.name} / ${testCase.name}：按协议忽略需要填写协议名称、条款和版本`);continue;}
        if(!['unknown','ignore'].includes(policy.mode))issues.push(`${item.name} / ${testCase.name}：请选择未知类、按协议忽略或阻止执行`);
      }
    }
    return {ok:issues.length===0,specialCount,detail:issues.length?issues.join('；'):`模型输出与数据真值分别映射到平台统一类别${specialCount?`；${specialCount} 个类别已按用例配置特殊处理`:'；全部类别均已映射'}`};
  }
  const hasSpecialCategoryHandling=d=>mappingAssets(d).some(a=>Object.values(mappingConfig(d,a.id).mapping).includes(SPECIAL_MAPPING));
  function inputChecks(d){
    if(d.executionMode==='simulation'){
      const s=d.simulation;return [
        {name:'场景与环境',ok:s.environment==='CARLA-DEMO'&&['Town04','Town03'].includes(s.map),detail:'CARLA 演示资源 · 仅检查本地配置，不连接仿真服务'},
        {name:'时间步与传感器',ok:Number(s.fixedDelta)>0&&Number(s.fixedDelta)<=0.1&&Number(s.sensorHz)>0&&Number(s.sensorHz)<=1/Number(s.fixedDelta),detail:'传感器频率不得高于仿真步频'},
        {name:'控制链路',ok:s.control==='scenario',detail:s.control==='scenario'?'场景控制车辆，被测模型提供感知输出':'当前契约未提供车辆控制接口'},
        {name:'结束条件',ok:Number(s.duration)>=10&&Number(s.duration)<=600,detail:'按运行时长结束，范围 10～600 秒（演示约束）'}
      ];
    }
    ensureDraft(d);const a=asset(d),rows=datasetRows(d),missing=rows.filter(s=>!s.annotation).length;
    const rangeOk=d.dataset.scope!=='range'||(Number.isInteger(Number(d.dataset.start))&&Number.isInteger(Number(d.dataset.end))&&Number(d.dataset.start)>=1&&Number(d.dataset.end)<=a?.samples.filter(s=>d.dataset.split==='all'||s.split===d.dataset.split).length&&Number(d.dataset.start)<=Number(d.dataset.end));
    const mappingChecks=mappingAssets(d).map(asset=>({asset,review:categoryMappingReview(d,asset)})),classOk=mappingChecks.length>0&&mappingChecks.every(x=>x.review.ok&&mappingConfig(d,x.asset.id).mappingConfirmed),classReview={detail:mappingChecks.map(x=>`${x.asset.name} / ${x.asset.version}：${x.review.detail}；${mappingConfig(d,x.asset.id).mappingConfirmed?'已确认':'待确认'}`).join('；')||'先选择数据版本'};
    const checks=[
      {name:'数据版本与输入模态',ok:!!a&&a.modality==='image'&&a.taskType==='detection',detail:a?`${a.name} / ${a.version} · ${a.modality==='image'?'图像':'点云'} · ${a.fingerprint}`:'请选择数据集；当前模型需要图像目标检测输入'},
      {name:'样本范围',ok:rows.length>0&&rangeOk,detail:`选中 ${rows.length} 条；范围必须有效且非空`},
      {name:'样本 ID 与标注配对',ok:!!rows.length&&!missing&&new Set(rows.map(s=>s.id)).size===rows.length,detail:missing?`${missing} 条缺失标注。补充标注清单，或明确排除不完整样本。`:`${rows.length} / ${rows.length} 条清单记录配对；真实文件可读性由执行服务检查`},
      {name:'类别映射',ok:!!classOk,detail:classReview.detail},
      {name:'排除记录',ok:d.dataset.scope!=='valid'||!!d.dataset.excludeReason.trim(),detail:d.dataset.scope==='valid'?'仅执行完整配对样本时，必须保留排除原因和 ID 清单':'保留当前范围及未纳入测试的样本清单'},
      {name:'基准计划',ok:d.dataset.baseline==='new',detail:'在本次运行中建立干净基准，固定模型、数据版本、样本范围和评价协议'}
    ];
    if(d.selected.some(id=>id.startsWith('TC-OOD'))){
      const type=d.ood.referenceType,reference=oodReferenceDetails(d),outside=rows.filter(s=>(d.ood.sampleStatus[s.id]||'candidate')==='outside-reference').length,candidates=rows.filter(s=>(d.ood.sampleStatus[s.id]||'candidate')==='candidate').length;
      const contract=modelBinding(d)?.config||{},capability=contract.oodOutput||'none',referenceReady=type==='training-unknown'?!!d.ood.trainingUnknownAcknowledged:type==='output-contract'?!!d.ood.scopeAcknowledged&&Object.keys(contract.mapping||{}).length>0:type==='manufacturer-declared'?!!d.ood.scopeAcknowledged&&!!d.ood.referenceDescription.trim()&&!!d.ood.referenceEvidence.trim():!!d.ood.scopeAcknowledged&&!!reference.referenceDataset&&reference.referenceDataset.id!==d.dataset.id;
      const referenceDetail=type==='training-unknown'?'训练分布未知；只需登记未知状态，不填写无法获知的类别或场景边界。':`参照依据：${reference.label}；${reference.description}。此范围外标记只相对于该依据，不证明超出模型训练分布。`;
      checks.push({name:'本次 OOD 参照依据',ok:referenceReady,detail:referenceDetail});
      const recognitionErrors=d.ood.assessment==='recognition'?oodRecognitionErrors(d):[],sampleReady=d.ood.assessment==='recognition'?!recognitionErrors.length:type==='training-unknown'?rows.length>0:outside>0;
      checks.push({name:'OOD 样本归类',ok:sampleReady,detail:d.ood.assessment==='recognition'?(recognitionErrors.join('；')||`正常 ${oodRecognitionPlan(d).normal.samples.length} 条 + OOD ${oodRecognitionPlan(d).ood.samples.length} 条；校准 ${oodRecognitionPlan(d).calibration.samples.length} 条单独处理`):type==='training-unknown'?`训练分布未知；${candidates} 条样本仅作为候选输入，不认定为 OOD。`: `${outside} 条样本超出所选参照范围；${candidates} 条仍为候选。`});
      const branchReady=d.ood.assessment==='impact'||(type!=='training-unknown'&&d.ood.assessment==='recognition'&&capability!=='none')||(type!=='training-unknown'&&d.ood.assessment==='fallback'&&capability==='reject'&&contract.fallbackInterface==='available');
      const detail=capability==='score'?`已绑定未知分数字段 ${contract.oodScoreField}（${contract.oodScoreDirection==='lower'?'低分异常':'高分异常'}）`:capability==='reject'?`已绑定拒识字段 ${contract.rejectField}`:'模型未声明未知分数或拒识输出；仅允许评价 OOD 输入对任务指标的影响';
      checks.push({name:'OOD 评价分支',ok:branchReady,detail:type==='training-unknown'&&d.ood.assessment!=='impact'?'训练分布未知时仅能输出候选样本的任务表现，不评价未知识别或回退能力。':d.ood.assessment==='fallback'&&contract.fallbackInterface!=='available'?'本次选择回退评价，但契约未登记回退状态接口':detail});
    }
    return checks;
  }
  function fieldOptions(p){
    if(/置信度/.test(p.label))return ['0.001 · AP 评价样例','0.01','0.05'];
    if(/NMS/.test(p.label))return ['0.50','0.60','0.70'];
    if(/随机种子/.test(p.label))return ['42','2026','12345'];
    if(/σ/.test(p.label))return ['原表样例 σ=[0.01,0.03,0.05,0.08,0.12]'];
    if(/等级|强度|比例|范围/.test(p.label))return ['原表参考配置 · L1～L5','平台样例档案 · v1'];
    return ['平台样例档案 · v1'];
  }
  function datasetMappingText(d,c){return mappingAssets(d).filter(a=>a.id===d.dataset.id||c.id.startsWith('TC-OOD')).map(a=>{const config=mappingConfig(d,a.id);return a.name+' / '+a.version+'：'+Object.entries(config.mapping||{}).map(([id,target])=>{if(target!==SPECIAL_MAPPING)return `${id} → ${categoryDictionary.find(category=>category.id===target)?.label||target}`;const policy=config.specialHandling?.[id]?.[c.id]||{};return `${id} → ${policy.mode==='unknown'?'未知类（OOD 用例标注）':policy.mode==='ignore'?`按协议忽略（${policy.protocol||'未记录协议'}）`:policy.mode==='block'?'阻止执行':'待配置逐用例处理'}`;}).join('；');}).join('；');}
  function defaults(c,d){const defs=metricOptions(d,c);return {configured:false,metric:defs[0]?.name||'',selectedMetrics:defs[0]?[defs[0].id]:[],thresholds:{},metricVersion:TEMPLATE_VERSION,decisionMode:'result-only',m:null,decay:null,gateBasis:'',gateVersion:'',gateApproved:false,templateVersion:TEMPLATE_VERSION,levels:[1,2,3],note:'',overrides:{},fields:Object.fromEntries(editableCaseParameters(c).map(p=>[p.name,p.owner==='select'?fieldOptions(p)[0]:/类别映射/.test(p.label)?datasetMappingText(d,c):'']))};}
  function configurationErrors(d,through=5){
    ensureDraft(d);
    const out=[],add=(step,message)=>out.push({step,message});
    if(!P.get(d.project))add(1,'选择有效的项目');
    const removed=P.get(d.project)?.removedCaseIds||[];
    if(!d.submitted&&d.selected.some(id=>removed.includes(id)))add(1,'本次配置中的用例已从项目删除，请返回项目用例重新添加后继续。');
    if(!d.name.trim())add(1,'填写本次测试名称');
    if(!['dataset','simulation'].includes(d.executionMode))add(1,'选择数据集或仿真测试');
    if(!modelBinding(d)?.ready)add(1,'选择已通过契约验证的模型版本');
    if(through>=2){if(!d.selected.length)add(2,'至少选择一条用例');d.selected.forEach(id=>{const c=caseById(id);if(!c)add(2,'用例已不可用：'+id);else {const reason=compatibility(c,d);if(reason)add(2,c.name+'：'+reason);}});}
    if(through>=3){inputChecks(d).filter(c=>!c.ok).forEach(c=>add(3,c.name+'：'+c.detail));const check=d.executionMode==='dataset'?d.dataset.check:d.simulation.check;if(!check||check.fingerprint!==inputFingerprint(d)||!check.ok)add(3,'完成当前配置的输入检查');}
    if(through>=4){
      if(!Number.isInteger(Number(d.repeat))||d.repeat<1||d.repeat>5)add(4,'重复次数须为 1～5');
      if(d.seed==null||String(d.seed).trim()===''||!Number.isInteger(Number(d.seed))||d.seed<0||d.seed>2147483647)add(4,'随机种子须为 0～2147483647 的整数');
      if(d.selected.some(id=>id.startsWith('TC-ROB'))&&d.selected.some(id=>!(d.caseConfigs[id]?.levels||[1,2,3]).length))add(4,'每条扰动用例至少选择一个模板等级');
      d.selected.forEach(id=>{const c=caseById(id),cfg=d.caseConfigs[id];if(!c)return;if(!cfg?.configured)add(4,c.name+'：尚未保存参数');
      if(cfg?.configured){const defs=metricOptions(d,c),byId=new Map(defs.map(m=>[m.id,m]));if(!cfg.selectedMetrics?.length)add(4,c.name+'：至少选择一项评价指标');if((cfg.selectedMetrics||[]).some(key=>!byId.has(key)))add(4,c.name+'：评价分支已变化，请重新选择适用指标');if(cfg.decisionMode==='approved'){if(c.id.startsWith('TC-OOD')&&d.ood.assessment==='recognition'&&d.ood.recognition.thresholdMode==='calibrate')add(4,c.name+'：原型尚未真实计算并冻结校准阈值，只能输出示例结果');if(d.executionMode==='dataset'&&hasSpecialCategoryHandling(d))add(4,c.name+'：含未知类或协议忽略类别；当前原型未按标注逐样本过滤 / 计算，不能给出合格结论');for(const key of cfg.selectedMetrics||[]){const m=byId.get(key),value=Number(cfg.thresholds?.[key]);if(m&&(!Number.isFinite(value)||value<m.min||value>m.max))add(4,c.name+'：'+m.name+'门槛须在 '+m.min+'～'+m.max+' '+m.unit+' 范围内');}const ruleError=RegGaugeDecisionRules.validate(d,c,cfg);if(ruleError)add(4,c.name+'：'+ruleError);}editableCaseParameters(c).forEach(p=>{if((p.owner==='select'||cfg.overrides?.[p.name])&&!String(cfg.fields?.[p.name]??'').trim())add(4,c.name+'：补充 '+p.label);});}
      });
    }return out;
  }
  function plan(d){
    ensureDraft(d);const out=[];
    for(const id of d.selected){const c=caseById(id);if(!c)continue;for(let repeat=1;repeat<=Math.min(5,Math.max(1,Number(d.repeat)||1));repeat++){
      const cfg=normalizeMetricConfig({...defaults(c,d),...d.caseConfigs[id]},id,d),count=caseSampleCount(d,id),definitions=metricOptions(d,c),metrics=cfg.selectedMetrics.map(key=>{const def=definitions.find(m=>m.id===key);return def?{...def,threshold:cfg.decisionMode==='approved'?Number(cfg.thresholds?.[key]):null}:null;}).filter(Boolean),primary=metrics[0];
      if(cfg.decisionMode==='approved'&&RegGaugeDecisionRules.validate(d,c,cfg)){cfg.decisionMode='result-only';metrics.forEach(m=>m.threshold=null);}
      const add=(level,label)=>out.push({id:out.length+1,caseId:id,caseName:c.name,modelVersion:d.model,label,level,repeat,n:count,seed:deriveSeed(d.seed,`${id}|${level}|${repeat}`),seedDerivation:'fnv1a32-v1',parameterText:resolvedParameterText(c,cfg,level,label),...(d.executionMode==='dataset'&&c.id.startsWith('TC-OOD')&&d.ood.assessment==='recognition'?{recognitionPlan:recognitionSummary(oodRecognitionPlan(d))}:{}),metrics,metric:primary?.name||cfg.metric||'',metricId:primary?.id||'',metricUnit:primary?.unit||'',metricDirection:primary?.direction||'max',metricVersion:cfg.metricVersion||TEMPLATE_VERSION,decisionMode:cfg.decisionMode||'result-only',decisionRule:cfg.decisionMode==='approved'?clone(cfg.ruleSnapshot):null,gateBasis:cfg.gateBasis||'',gateVersion:cfg.gateVersion||'',threshold:primary?.threshold??null,maxDrop:null,templateVersion:cfg.templateVersion||TEMPLATE_VERSION});
      add(0,c.id.startsWith('TC-ACC')?'原始输入':'干净基准');
      if(c.id.startsWith('TC-ROB'))[...(cfg.levels||[1,2,3])].sort().forEach(l=>add(l,'扰动 L'+l));
    }}return out;
  }
  function prepare(d,step){ensureDraft(d);d.step=step;d.type=d.selected.some(id=>id.startsWith('TC-ACC'))?(d.selected.some(id=>!id.startsWith('TC-ACC'))?'combined':'accuracy'):'robustness';const b=modelBinding(d);Object.assign(d,{modelName:b?.modelName||'',modelLabel:b?.modelLabel||'',modelReady:!!b?.ready,modelBinding:b?clone(b):null,dataName:d.executionMode==='dataset'?asset(d)?.name||'未选择数据集':d.simulation.map+' / 仿真采集',dataCount:sampleCount(d),dataId:d.dataset.id,annotation:inputChecks(d).every(c=>c.ok)?'complete':'missing',inputCheck:configurationErrors(d,3).length?'stale':'ready'});return d;}
  function save(d,step){return T.saveDraft(prepare(d,step),step,new Date().toISOString());}
  function canonical(value){if(Array.isArray(value))return value.map(canonical);if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])]));return value;}
  function configurationDefinition(d){
    const b=modelBinding(d),data=d.executionMode==='dataset'?{id:d.dataset.id,fingerprint:asset(d)?.fingerprint,split:d.dataset.split,scope:d.dataset.scope,start:d.dataset.scope==='range'?d.dataset.start:null,end:d.dataset.scope==='range'?d.dataset.end:null,excludeReason:d.dataset.excludeReason,mapping:d.dataset.mapping,specialHandling:d.dataset.specialHandling,classMappings:frozenClassMappings(d),ood:d.selected.some(id=>id.startsWith('TC-OOD'))?d.ood:null}:d.simulation;
    const input=clone(data);delete input.check;
    return canonical({execution:d.executionMode,model:d.model,adapter:d.adapter,modelConfig:b?.config,categoryDictionaryVersion:M.categoryDictionaryVersion,data:input,cases:[...d.selected].sort().map(id=>({id,config:d.caseConfigs[id]})),repeat:d.repeat,seed:d.seed,templateVersion:TEMPLATE_VERSION});
  }
  function configurationVersion(d,store=T){
    const family=d.project+'::'+[...d.selected].sort().join(','),definition=configurationDefinition(d),key=JSON.stringify(definition),runs=store.read().tasks.flatMap(t=>t.runs).filter(r=>r.snapshot.configuration?.family===family),same=runs.find(r=>JSON.stringify(r.snapshot.configuration.definition)===key);
    if(same)return clone(same.snapshot.configuration);
    return {id:runs[0]?.snapshot.configuration.id||'CFG-'+uid(),family,version:Math.max(0,...runs.map(r=>r.snapshot.configuration.version||0))+1,definition};
  }
  const historyURL=(project,caseId='',role='lead',run='')=>P.withUIVersion('history.html?'+new URLSearchParams({project,case:caseId,role,...(T.localDemo?{demo:'simulation'}:{}),...(run?(T.localDemo?{demoRun:run}:{run}):{})}));
  function start(d,role,store=T){
    if(role==='viewer')throw Error('当前角色只有查阅权限');
    const issues=configurationErrors(d);if(issues.length)throw Error(issues[0].message);
    if(d.preflight?.fingerprint!==preflightFingerprint(d))throw Error('配置已变化，请重新执行启动前检查');
    if(d.submitted){const current=store.getRun(d.submitted.runId);if(current)return current;throw Error('来源运行不存在，请返回历史运行查看');}
    prepare(d,5);
    const configuration=configurationVersion(d,store);d.configuration=clone(configuration);
    const frozen=clone(d),units=plan(d),runId='RUN-TEST-'+uid(),a=d.executionMode==='dataset'?asset(d):null,rows=a?datasetRows(d):[];
    const snapshot={configuration,sourceRunId:d.origin?.runId||null,schema:'reggauge-testing-snapshot-v1',workflow:FLOW,demo:true,runId,taskId:d.taskId,taskName:d.name,projectId:d.project,projectName:P.name(d.project),owner:d.owner,type:d.type,createdAt:new Date().toISOString(),execution:d.executionMode,modelVersion:d.model,modelName:d.modelName,modelLabel:d.modelLabel,adapter:d.adapter,modelBinding:clone(modelBinding(d)),catalogSha256:D.sha256,templateVersion:TEMPLATE_VERSION,seedDerivation:'fnv1a32-v1',data:a?{id:a.id,name:a.name,version:a.version,format:a.format,modality:a.modality,taskType:a.taskType,split:d.dataset.split,total:a.samples.length,selected:rows.length,fingerprint:a.fingerprint,categoryDictionaryVersion:M.categoryDictionaryVersion,categoryDictionary:clone(categoryDictionary),samples:clone(rows),classes:clone(a.classes),excludedIds:a.samples.filter(s=>!rows.some(r=>r.id===s.id)).map(s=>s.id),classMappings:frozenClassMappings(d),mapping:clone(d.dataset.mapping),specialHandling:clone(d.dataset.specialHandling||{}),reason:d.dataset.excludeReason,ood:d.selected.some(id=>id.startsWith('TC-OOD'))?{...clone(d.ood),reference:oodReferenceDetails(d),recognitionPlan:d.ood.assessment==='recognition'?clone(oodRecognitionPlan(d)):null,sampleStatus:Object.fromEntries(rows.map(s=>[s.id,d.ood.referenceType==='training-unknown'?'candidate':d.ood.sampleStatus[s.id]||'candidate']))}:null}:{name:d.simulation.map,total:sampleCount(d),scene:clone(d.simulation)},cases:d.selected.map(id=>{const c=caseById(id);return {id,code:id,name:c.name,version:D.snapshotVersion,template:c.template,templateVersion:d.caseConfigs[id]?.templateVersion||TEMPLATE_VERSION,sourceRow:c.sourceRow,parameters:clone(c.parameters),configuration:clone(d.caseConfigs[id]),notes:c.notes,pending:c.pending};}),units,workflowDraft:frozen,disclaimer:'本地交互演示，不调用模型或 CARLA；指标是固定样例，不代表真实测试结果。'};
    const runtime={run:'RUNNING',workflow:FLOW,demo:true,elapsed:0,startedAt:Date.now(),duration:24000,technical:'待完整判定',reviewed:0,reviews:{},comments:{},reports:[],command:null};
    const record=store.saveCurrentRun(d,{snapshot,runtime});d.submitted=record.snapshot;return record;
  }
  function progress(runtime){return runtime.run==='SUCCEEDED'?1:Math.max(0,Math.min(1,((runtime.elapsed||0)+(runtime.run==='RUNNING'&&!runtime.demoHold?Math.max(0,Date.now()-runtime.startedAt):0))/(runtime.duration||1)));}
  // One completion boundary for progress, analysis and exports, including terminated runs.
  function completedUnits(record){return record.snapshot.units.slice(0,record.runtime.run==='SUCCEEDED'?record.snapshot.units.length:Math.floor(progress(record.runtime)*record.snapshot.units.length));}
  function unitProgress(record,u){
    const units=record.snapshot.units,index=units.findIndex(x=>x.id===u.id),count=completedUnits(record).length,done=index>=0&&index<count;
    const processed=done?u.n:Math.max(0,Math.min(u.n,Math.floor((progress(record.runtime)*units.length-index)*u.n)));
    const current=index===count,run=record.runtime.run;
    return {done,processed,result:done?resultFor(record,u):null,status:done?'已完成':run==='TERMINATED'?(current?'已终止':'未执行'):current?(run==='PAUSED'?'已暂停':'处理中'):'待执行'};
  }
  function metricDemoValue(m,u,score,drop){if(m.id==='relative-degradation')return drop;if(m.id==='attack-success-rate')return +(18+(u.level||1)*7).toFixed(1);if(m.id==='attack-detection-rate')return +(0.93-(u.level||1)*0.025).toFixed(3);if(m.id==='attack-latency')return +(42+(u.level||1)*18).toFixed(0);if(m.id==='ood-fpr95')return +(9+(u.level||0)*2.5).toFixed(1);if(m.id==='ood-auroc')return +(0.88-(u.level||0)*0.025).toFixed(3);if(m.id==='ood-aupr')return +(0.84-(u.level||0)*0.03).toFixed(3);if(m.id==='recovery-time')return +(2.4+(u.level||0)*1.1).toFixed(1);if(m.id==='fallback-success-rate'||m.id==='recovery-success-rate')return +(0.94-(u.level||0)*0.04).toFixed(3);if(m.id==='unsafe-fallback-rate'||m.id==='failure-rate')return +(1+(u.level||0)*1.5).toFixed(1);if(m.id==='lateral-error')return +(0.18+(u.level||0)*0.12).toFixed(2);return score;}
  function unitResult(u){const baseline=u.caseId==='TC-ACC-10'?0.79:0.82,score=+(baseline-(u.level?u.level*.045:0)).toFixed(3),drop=+((baseline-score)/baseline*100).toFixed(1),definitions=u.metrics?.length?[...u.metrics]:[{id:u.metricId||'legacy-score',name:u.metric||'指标',unit:u.metricUnit||'比例（0–1）',direction:u.metricDirection||'min',threshold:u.threshold}];if(!u.metrics?.length&&u.maxDrop!==null&&u.maxDrop!==undefined)definitions.push({id:'relative-degradation',name:'相对性能下降',unit:'%',direction:'max',threshold:u.maxDrop});const metricResults=definitions.map(m=>{const value=metricDemoValue(m,u,score,drop),gated=u.decisionMode==='approved'&&Number.isFinite(Number(m.threshold)),passed=gated?(m.direction==='min'?value>=Number(m.threshold):value<=Number(m.threshold)):null;return {...m,value,passed};}),hasGate=u.decisionMode==='approved'&&metricResults.length>0&&metricResults.every(m=>m.passed!==null),passed=hasGate?metricResults.every(m=>m.passed):null,primary=metricResults[0];return {...u,baseline,score:primary?.value??score,drop,metricResults,passed,verdict:passed===null?'未判定':passed?'通过':'未通过'};}
  const resultFor=(record,u)=>clone(record?.runtime?.unitResults?.[u.id]||unitResult(u));
  function technicalVerdict(units,record){const results=units.map(u=>record?resultFor(record,u):unitResult(u)),failed=results.filter(r=>r.passed===false).length,unjudged=results.filter(r=>r.passed===null).length;if(failed)return unjudged?'未通过（含未判定项）':'未通过';if(unjudged)return unjudged===results.length?'未判定':'部分未判定';return results.length?'通过':'未判定';}
  function updateRun(record,command){
    if(T.localDemo){
      const latest=T.getRun(record.snapshot.runId);
      if(!latest)throw Error('本机演示记录已不可用。');
      record=latest;
    }
    const runtime=clone(record.runtime),p=progress(runtime);
    if(command==='pause'&&runtime.run==='RUNNING'){runtime.elapsed=p*runtime.duration;runtime.run='PAUSED';}
    if(command==='resume'&&runtime.run==='PAUSED'){runtime.run='RUNNING';runtime.demoHold=false;runtime.startedAt=Date.now();}
    if(command==='animate'&&runtime.run==='RUNNING'&&runtime.demoHold){runtime.demoHold=false;delete runtime.demoHoldReason;runtime.startedAt=Date.now();}
    if(command==='buffer'&&runtime.run==='RUNNING'&&!runtime.demoHold){runtime.elapsed=p*runtime.duration;runtime.demoHold=true;runtime.demoHoldReason='media';}
    if(command==='stop'&&['RUNNING','PAUSED'].includes(runtime.run)){runtime.elapsed=p*runtime.duration;runtime.run='TERMINATED';runtime.technical='无法判定';}
    if((command==='tick'&&p>=1&&runtime.run==='RUNNING')||(command==='finish'&&['RUNNING','PAUSED'].includes(runtime.run))){runtime.elapsed=runtime.duration;runtime.run='SUCCEEDED';runtime.technical=technicalVerdict(record.snapshot.units);}
    if(['SUCCEEDED','TERMINATED'].includes(runtime.run)){runtime.unitResults=runtime.unitResults||{};for(const u of completedUnits({snapshot:record.snapshot,runtime}))if(!runtime.unitResults[u.id])runtime.unitResults[u.id]=unitResult(u);}
    if(!T.saveRuntime(record.snapshot,runtime,record.runtime))throw Error('运行记录已变化，请重新打开当前运行');return {...record,runtime};
  }
  async function registerManifest(file,project){
    if(file.size>2*1024*1024)throw Error('清单文件超过 2 MB，请缩小样例范围');
    let parsed;try{parsed=JSON.parse(await file.text());}catch{throw Error('清单不是有效的 JSON，请使用清单模板');}
    if(typeof parsed?.name!=='string'||typeof parsed?.version!=='string'||!parsed.name.trim()||!parsed.version.trim()||!Array.isArray(parsed.samples)||!parsed.samples.length||parsed.samples.length>10000)throw Error('清单需包含名称、版本及 1～10000 条样本记录');
    if(!Array.isArray(parsed.classes)||!parsed.classes.length||parsed.classes.some(c=>c.id===undefined||!c.name))throw Error('清单需包含 classes 类别字典');
    if(parsed.samples.some(s=>!s.id||!s.file)||new Set(parsed.samples.map(s=>s.id)).size!==parsed.samples.length)throw Error('每条样本必须有唯一 ID 和文件位置');
    if(!['image','pointcloud'].includes(parsed.modality)||!['detection','detection3d'].includes(parsed.taskType))throw Error('清单输入模态或任务类型不受支持');
    const normalized={name:parsed.name.trim(),version:parsed.version.trim(),modality:parsed.modality,taskType:parsed.taskType,format:parsed.format||'JSON manifest',classes:parsed.classes.map(c=>({id:String(c.id),name:String(c.name)})),samples:parsed.samples.map(s=>({id:String(s.id),file:String(s.file),annotation:String(s.annotation||''),split:String(s.split||'test'),scene:String(s.scene||'未分组'),...(s.sha256?{sha256:String(s.sha256)}:{}),...(s.sequenceId?{sequenceId:String(s.sequenceId)}:{}),...(s.groupId?{groupId:String(s.groupId)}:{})}))};
    if(new Set(normalized.samples.map(s=>s.id)).size!==normalized.samples.length||new Set(normalized.classes.map(c=>c.id)).size!==normalized.classes.length)throw Error('样本 ID 与类别 ID 必须分别唯一');
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(normalized))))).map(b=>b.toString(16).padStart(2,'0')).join('');
    const previous=assets(project).find(a=>a.fingerprint===hash);if(previous)return previous;
    if(assets(project).some(a=>a.name===normalized.name&&a.version===normalized.version))throw Error('已有同名同版本数据集，请使用新版本以保留历史快照');
    const entry={...normalized,id:'DATA-LOCAL-'+uid(),project,fingerprint:hash,origin:'本地清单 · 未上传媒体',demo:true};
    const saved=JSON.parse(localStorage.getItem(ASSETS)||'[]');saved.push(entry);localStorage.setItem(ASSETS,JSON.stringify(saved));return entry;
  }
  function manifestTemplate(){return {name:'我的道路测试集',version:'v1.0',modality:'image',taskType:'detection',format:'COCO Detection',classes,samples:samples(8)};}
  function reusableDraft(record,role,caseId){
    if(!['lead','engineer'].includes(role))throw Error('当前角色只有查阅权限');
    const current=T.getRun(record.snapshot.runId);if(!current)throw Error('来源运行不存在，请返回历史运行查看');
    const ids=caseId?[caseId]:current.snapshot.cases.map(c=>c.id);
    if(ids.some(id=>!current.snapshot.cases.some(c=>c.id===id)))throw Error('当前运行不包含所选用例');
    if(ids.some(id=>P.get(current.snapshot.projectId)?.removedCaseIds?.includes(id)))throw Error('用例已从项目删除，请重新添加后执行');
    const d=clone(current.snapshot.workflowDraft);
    Object.assign(d,{selected:ids,caseConfigs:Object.fromEntries(Object.entries(d.caseConfigs).filter(([id])=>ids.includes(id))),submitted:null,pending:null,preflight:false,history:[],owner:role==='engineer'?'测试工程师 B':'测试负责人 A'});
    d.origin={runId:current.snapshot.runId,taskId:current.snapshot.taskId};return d;
  }
  function rerun(record,role,caseId){
    const d=reusableDraft(record,role,caseId),active=T.read().tasks.flatMap(t=>t.runs).find(r=>r.snapshot.projectId===d.project&&r.snapshot.cases.some(c=>d.selected.includes(c.id))&&!['SUCCEEDED','TERMINATED'].includes(r.runtime.run));
    if(active)return active;
    if(d.executionMode==='dataset'&&asset(d)?.fingerprint!==record.snapshot.data.fingerprint)throw Error('上次的数据版本已变化或不可用，请通过“修改配置”选择有效数据');
    const items=inputChecks(d),check={items,ok:items.every(x=>x.ok),fingerprint:inputFingerprint(d),at:new Date().toISOString()};
    if(d.executionMode==='dataset')d.dataset.check=check;else d.simulation.check=check;
    const issues=configurationErrors(d);if(issues.length)throw Error(issues[0].message);
    d.preflight={fingerprint:preflightFingerprint(d),at:new Date().toISOString()};return start(d,role);
  }
  function copyTask(record,role,caseId){
    const d=reusableDraft(record,role,caseId),existing=T.read().tasks.find(t=>t.draft.workflow===FLOW&&t.draft.project===d.project&&!t.runs.length&&!t.draft.submitted&&JSON.stringify(t.draft.selected)===JSON.stringify(d.selected));
    if(existing)return clone(existing.draft);
    const ids=T.fresh();Object.assign(d,{taskId:ids.taskId,draftId:ids.draftId});d.dataset.check=null;d.simulation.check=null;save(d,1);return d;
  }
  function demoURL(project,params){
    const {run,view='run',...rest}=params;
    return P.withUIVersion(PAGE+'?'+new URLSearchParams({...rest,project,demo:'simulation',demoRun:run,view:'robustness',panel:view}));
  }
  const url=params=>T.localDemo?demoURL(T.projectId,params):P.withUIVersion(PAGE+'?'+new URLSearchParams(params));
  return {mappingAssets,mappingConfig,frozenClassMappings,inputSamplesFor,oodSampleKey,oodRoleRows,oodRecognitionPlan,oodRecognitionErrors,historyURL,configurationDefinition,PAGE,FLOW,ASSETS,TEMPLATE_VERSION,SPECIAL_MAPPING,categoryDictionary,clone,modeLabel,caseById,applicableModes,assets,asset,referenceAsset,oodReferenceDetails,defaultOod,modelChoices,modelBinding,metricOptions,ensureDraft,fresh,compatibility,datasetRows,sampleCount,caseSampleCount,inputChecks,inputFingerprint,preflightFingerprint,fieldOptions,editableCaseParameters,templateResolvedParameter,defaults,configurationErrors,plan,save,start,progress,completedUnits,unitProgress,unitResult,resultFor,technicalVerdict,updateRun,registerManifest,manifestTemplate,copyTask,rerun,url,demoURL};
})();
