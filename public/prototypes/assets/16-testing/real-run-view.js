'use strict';
/* Detail page of runs executed by the gateway, laid out like the V3 dataset execution page.
   Every figure comes from the run record, its artifacts or the bound samples; CARLA media is labelled as a scene reference. */
window.RegGaugeRealRun=(()=>{
  const $=id=>document.getElementById(id);
  const esc=value=>RegGaugeProjects.esc(value);
  const statusNames={queued:'排队中',running:'运行中',succeeded:'已完成',failed:'执行失败',stopped:'已停止',
    cancelled:'已取消',terminated:'已终止',rejected:'已拒绝'};
  const finishedStates=['succeeded','failed','stopped','cancelled','terminated','rejected'];
  const problemText=problem=>[problem?.message||'操作失败',problem?.code,problem?.traceId&&'追踪编号 '+problem.traceId].filter(Boolean).join(' · ');
  const ratioKeys=['precision','recall','ap50','ap75','map','f1'];
  const metricNames={precision:'Precision',recall:'Recall',ap50:'AP50',ap75:'AP75',map:'mAP',f1:'F1',
    ood_auroc:'AUROC',ood_aupr:'AUPR',ood_fpr95:'FPR95'};
  const pct=value=>Number.isFinite(value)?(value*100).toLocaleString('zh-CN',{maximumFractionDigits:2})+'%':'暂无';
  const pp=value=>Number.isFinite(value)?(value*100).toLocaleString('zh-CN',{maximumFractionDigits:2,signDisplay:'exceptZero'})+' 个百分点':'—';
  const plain=value=>Number.isFinite(value)?value.toLocaleString('zh-CN',{maximumFractionDigits:3}):'暂无';
  const metricValue=(key,value)=>ratioKeys.includes(key)||key==='ood_fpr95'?pct(value):plain(value);
  const caseName=id=>RegGaugeTesting.caseById(id)?.name||id;
  const dateFormat=new Intl.DateTimeFormat('zh-CN',{dateStyle:'short',timeStyle:'medium'});
  const date=value=>value&&Number.isFinite(Date.parse(value))?dateFormat.format(new Date(value)):'—';
  const pill=(text,tone='neutral')=>`<span class="flow-pill ${tone}">${esc(text)}</span>`;
  const kindNames={'image-robustness':'图像鲁棒性','sensor-blackout-dataset':'相机黑屏静态数据集','ood-generalization':'OOD 双组泛化',
    'ood-reference':'OOD 识别','reference-case':'原生参考执行',detection:'二维目标检测'};
  const classLabels={car:'车辆',person:'行人',pedestrian:'行人',cyclist:'骑行者',truck:'卡车',bus:'公交车',bicycle:'自行车',motorcycle:'摩托车',background:'背景'};
  const className=id=>classLabels[id]||String(id);
  const kindLabels={TP:'正确检测',FN:'漏检',FP:'误检',CONFUSION:'类别混淆',EMPTY:'无目标'};
  const diagnosisKinds=[['all','全部诊断类型'],['errors','全部错误样本'],['TP','正确检测'],['FN','漏检'],['FP','误检'],['CONFUSION','类别混淆']];
  const carlaPath=id=>'/api/v1/carla-jobs/'+encodeURIComponent(id);
  const phaseLabels={baseline:'基线轮',perturb:'扰动轮'};

  const kindOf=run=>run.snapshot?.caseSuite?.kind||run.resultSummary?.evaluationDomain||'detection';
  const caseIdsOf=run=>run.caseIds||run.snapshot?.configuration?.selected||[];
  const bindingOf=run=>run.snapshot?.caseSuite?.bindingId||run.snapshot?.bindingId||null;
  // Metric ids may carry a case prefix such as TC-SEN-01.precision.
  function flatMetrics(run){
    const summary=run.resultSummary?.metrics;
    if(summary&&typeof summary==='object'&&!Array.isArray(summary))return Object.fromEntries(Object.entries(summary).map(([k,v])=>[k.split('.').pop(),v]));
    return Object.fromEntries((run.metrics||[]).map(metric=>[String(metric.id).split('.').pop(),metric.value]));
  }
  function unitsOf(run){
    const details=run.resultSummary?.details||{},cases=caseIdsOf(run);
    let list;
    if(details.conditionMetrics&&Array.isArray(details.conditions)){
      list=[{key:'clean',label:'干净基准',detail:'原始样本',caseId:cases.join('、'),metrics:details.conditionMetrics.clean||{},baseline:true},
        ...details.conditions.map(condition=>({key:condition.condition_id,label:'扰动 L'+condition.severity,
          detail:RegGaugeImageRobustness.conditionDetail(condition),caseId:condition.case_id,
          metrics:details.conditionMetrics[condition.condition_id]||{},change:details.changesFromClean?.[condition.condition_id]||null}))];
    }else if(details.groupMetrics){
      const change=Object.fromEntries(Object.entries(details.differences||{}).map(([k,v])=>[k,{absoluteChange:Number.isFinite(v?.changePercentagePoints)?v.changePercentagePoints/100:null}]));
      list=[{key:'normal',label:'范围内样本组',detail:details.scope?.normalRange||'',caseId:cases.join('、'),metrics:details.groupMetrics.normal||{},baseline:true},
        {key:'outside',label:'范围外样本组',detail:details.scope?.outsideRange||'',caseId:cases.join('、'),metrics:details.groupMetrics.outside||{},change}];
    }else{
      const kind=kindOf(run);
      list=[{key:'main',label:kind==='reference-case'?'原生参考执行':kind==='ood-reference'?'OOD 识别评价':'模型推理',
        detail:kind==='reference-case'?(details.nativeStatus||''):'',caseId:cases.join('、'),metrics:flatMetrics(run)}];
    }
    return list.map((unit,index)=>({...unit,no:index+1}));
  }
  function shownMetrics(metrics){
    const keys=Object.keys(metrics||{}).filter(key=>Number.isFinite(metrics[key]));
    const preferred=['precision','recall','ap50','map','ood_auroc','ood_aupr','ood_fpr95'].filter(key=>keys.includes(key));
    return preferred.length?preferred:keys.slice(0,4);
  }

  // Greedy per-sample matching at the run's IoU threshold; server metrics remain the reference.
  function iou(a,b){
    const w=Math.max(0,Math.min(a[2],b[2])-Math.max(a[0],b[0])),h=Math.max(0,Math.min(a[3],b[3])-Math.max(a[1],b[1]));
    const inter=w*h,union=(a[2]-a[0])*(a[3]-a[1])+(b[2]-b[0])*(b[3]-b[1])-inter;
    return union>0?inter/union:0;
  }
  function classify(sample,threshold){
    const truth=(sample.ground_truth||[]).map(item=>({...item,used:false}));
    const predictions=[...(sample.prediction||[])].sort((a,b)=>(b.score??0)-(a.score??0));
    let tp=0,fp=0,confusion=0;
    const pairs=[];
    for(const prediction of predictions){
      let best=null,bestIou=0;
      for(const item of truth)if(!item.used){const value=iou(prediction.bbox,item.bbox);if(value>bestIou){best=item;bestIou=value;}}
      if(best&&bestIou>=threshold){
        best.used=true;pairs.push([String(best.class_id),String(prediction.class_id)]);
        if(best.class_id===prediction.class_id)tp++;else confusion++;
      }else{fp++;pairs.push(['background',String(prediction.class_id)]);}
    }
    for(const item of truth)if(!item.used)pairs.push([String(item.class_id),'background']);
    const fn=truth.filter(item=>!item.used).length;
    const kind=!truth.length&&!predictions.length?'EMPTY':confusion?'CONFUSION':fn?'FN':fp?'FP':'TP';
    return {tp,fp,fn,confusion,kind,pairs,truth:sample.ground_truth||[],prediction:sample.prediction||[]};
  }
  const classesIn=boxes=>[...new Set(boxes.map(box=>String(box.class_id)))];
  const classList=boxes=>classesIn(boxes).map(className).join('、')||'无';

  function show(live){
    const {api,projectId,role}=live,P=RegGaugeProjects,main=$('main');
    let run=live.run,timer,controller,error='',busy=false,paused=false;
    const query=new URLSearchParams(location.search);
    const configOpen=query.get('view')==='config';
    let panel=['diagnosis','run','results'].includes(query.get('panel'))?query.get('panel'):configOpen?'run':null;
    const kind=kindOf(run),cases=caseIdsOf(run),caseId=cases.length===1?cases[0]:'';
    const robustness=RegGaugeImageRobustness.isRun(run),ood=RegGaugeOODFlow.isRun(run);
    const blackout=kind==='sensor-blackout-dataset'&&caseId==='TC-SEN-01'&&run.projectId===projectId;
    let unit=blackout?query.get('unit'):null,predictions=null,predictionState='idle',samples=null,resultFilter='all',openSample=null;
    const filters={search:'',kind:'all',category:'all',cell:null},layers={truth:true,pred:true};
    const sizes=new Map(),openDetails=new Set(configOpen?['realRunConfig']:[]);
    let modelOption=null;
    const finished=()=>finishedStates.includes(run.status);
    const reviews=new Map(cases.map(id=>[id,RegGaugeResultReview.create(live,run.runId,id,{onChange:()=>{if(currentView()==='results')render();}})]));
    const title=()=>run.configurationName||run.snapshot?.configuration?.name||(caseId?caseName(caseId)+' · 数据集测试':'数据集测试');
    const reportUrl=()=>P.withUIVersion('reports.html?'+new URLSearchParams({project:projectId,run:run.runId,create:'1',kind:'result',role}));
    const canRepeat=()=>finished()&&role!=='viewer'&&(robustness&&!!caseId||ood&&!!caseId||kind==='detection'&&caseId==='TC-ACC-02');
    const modelVersion=()=>run.snapshot?.configuration?.model||run.snapshot?.caseSuite?.modelVersionId||'';
    const datasetVersion=()=>run.snapshot?.configuration?.dataset?.id||run.snapshot?.caseSuite?.datasetVersionId||'';
    const modelText=()=>modelOption?[modelOption.name,modelOption.versionLabel].filter(Boolean).join(' '):modelVersion()||'—';
    const seedOf=()=>run.snapshot?.caseSuite?.seed??run.snapshot?.configuration?.seed;
    const iouOf=()=>run.snapshot?.caseSuite?.manifest?.config?.iou_threshold??run.snapshot?.configuration?.caseConfigs?.[caseId]?.fields?.iouThreshold;
    const currentView=()=>{const view=panel||(finished()?'results':'run');return view!=='run'&&!finished()?'run':view;};
    P.selectGlobal('工作台');
    document.body.classList.add('execution-detail-page','execution-workspace-page','dataset-execution-page');

    const units=()=>unitsOf(run);
    const hasConditions=()=>units().length>1;
    const unitTitle=u=>'U'+u.no+' · '+u.label;
    const unitContext=u=>[caseName(u.caseId),'第 1 轮',u.detail].filter(Boolean).join(' · ');
    const phases=()=>hasConditions()?['输入与标注准备','干净基准推理','扰动与模型推理','指标计算与判定','结果汇总']:['输入与标注准备','模型推理','指标计算与判定','结果汇总'];
    const currentPhase=()=>{const n=phases().length,progress=Number.isFinite(run.progress)?run.progress:0;return Math.min(n-1,Math.floor(progress*n));};
    function phaseState(index){
      const current=currentPhase();
      if(run.status==='succeeded')return '已完成';
      if(run.status==='queued')return index===0?'等待执行':'未开始';
      if(finished())return index<current?'已完成':index===current?statusNames[run.status]||run.status:'未执行';
      return index<current?'已完成':index===current?'进行中':'未开始';
    }
    function unitStatus(){
      return run.status==='succeeded'?['已完成','green']:run.status==='running'?['处理中','amber']:run.status==='queued'?['待执行','neutral']:['未完成','red'];
    }

    function runInformation(){
      const rows=[['模型版本',modelText()],['数据集 / 版本',datasetVersion()?datasetVersion()+(run.sampleCount!=null?' · '+run.sampleCount+' 条样本':''):'—'],
        ['用例',cases.map(id=>id+' '+caseName(id)).join('、')||'—'],['提交时间',date(run.requestedAt)]];
      return `<details class="execution-info" id="realRunInfo"><summary>运行信息 <span aria-hidden="true">⌄</span></summary><div class="execution-info-panel"><h2>本次运行信息</h2>
        <dl>${rows.map(([name,value])=>`<div><dt>${esc(name)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl><p>真实执行 · ${esc(kindNames[kind]||kind)} · 运行编号 ${esc(run.runId)}</p></div></details>`;
    }
    function header(){
      const tone=run.status==='succeeded'?'green':['queued','running'].includes(run.status)?'blue':run.status==='failed'||run.status==='rejected'?'red':'amber';
      const blocked=canRepeat()?'':`disabled title="${finished()?'当前运行类型暂不支持从此处复用配置':'运行结束后可修改配置或再次执行'}"`;
      return `<div class="flow-execution-toolbar" role="group" aria-label="执行页面导航与操作"><div class="execution-heading">
        <a class="flow-back-button" href="${esc(P.cases(projectId,role))}"><span aria-hidden="true">←</span> 返回项目用例</a>
        <div class="execution-title"><div class="execution-title-line"><h1>${esc(title())}</h1><span id="realRunStatus" role="status" class="flow-pill ${tone}">${esc(statusNames[run.status]||run.status)}</span></div>
        <div class="execution-meta"><span>${esc(run.runId)}</span><span>${esc(cases.join('、'))}</span><span>${esc(P.name(projectId))}</span><span>执行详情 · 真实执行</span></div></div></div>
        <div class="flow-header-actions"><a class="button-link" href="${esc(RegGaugeTesting.historyURL(projectId,caseId,role,run.runId))}">历史运行 / 结果对比</a>
        ${runInformation()}<button type="button" data-real-config>查看配置快照</button>
        <button type="button" id="realRunModify" ${blocked}>修改配置</button>
        <button type="button" id="realRunRepeat" class="primary" ${blocked||'title="复用原配置创建独立运行，保留历史结果与报告"'}>再次执行</button></div></div>
        ${role==='viewer'?'<div class="flow-notice">当前为只读查看者，可查阅配置和结果，不能修改或启动测试。</div>':''}
        ${error?`<div class="flow-errors" role="alert">${esc(error)}</div>`:''}`;
    }
    function tabs(current){
      return `<nav class="flow-run-tabs workspace-tabs" role="tablist" aria-label="测试详情视图">${[['diagnosis','样本诊断'],['run','执行过程'],['results','结果概览']].map(([view,label])=>{
        const unavailable=view!=='run'&&!finished();
        return `<button id="execution-tab-${view}" role="tab" data-real-panel="${view}" aria-selected="${current===view}" aria-pressed="${current===view}" aria-controls="executionPanel" tabindex="${current===view?0:-1}" ${unavailable?'disabled title="运行结束后可查看"':''}>${label}${view==='run'&&!finished()?'<span class="workspace-tab-dot" aria-label="运行未结束"></span>':''}</button>`;
      }).join('')}</nav>`;
    }

    // CARLA picture while the run executes: the live stream of a running project CARLA job, otherwise its latest archived recording.
    const media={state:'idle',liveJob:null,preview:null,clip:null,clipJob:null};
    let mediaNode=null,mediaKey='',previewTimer=null;
    async function findMedia(){
      if(media.state!=='idle'||finished())return;
      media.state='loading';
      try{
        const history=await api.carlaJobs(projectId,1);
        const jobs=(history.items||[]).filter(job=>job.projectId===projectId);
        media.liveJob=jobs.find(job=>!job.terminal&&job.status==='running')||null;
        for(const job of jobs){
          const clips=RegGaugeCarlaArchivePreview.clipsForJob(job,projectId),clip=clips.perturb||clips.baseline;
          if(clip){media.clip=clip;media.clipJob=job;break;}
        }
        media.state='ready';
      }catch{media.state='failed';}
      if(media.liveJob)void readPreview();
      render();
    }
    async function readPreview(){
      clearTimeout(previewTimer);
      if(!media.liveJob||finished()||paused)return;
      try{media.preview=await live.request(carlaPath(media.liveJob.jobId)+'/preview/status');}
      catch{media.preview=null;}
      mountMedia();
      previewTimer=setTimeout(readPreview,2000);
    }
    function wantedMedia(){
      const state=media.preview?.state;
      if(media.liveJob&&(state==='live'||state==='stale'))return {type:'img',src:carlaPath(media.liveJob.jobId)+'/preview/stream'};
      if(media.clip)return {type:'video',src:media.clip.url};
      return null;
    }
    function mediaCaption(){
      const want=wantedMedia(),p=media.preview;
      if(want?.type==='img')return ['CARLA 实时画面 · 外部视角',[phaseLabels[p.phase],p.frame!=null&&'帧 '+p.frame,p.state==='stale'&&'画面暂停更新'].filter(Boolean).join(' · ')];
      if(want)return [RegGaugeCarlaArchivePreview.caption(media.clip),media.clipJob?.caseId==='brake_camera_blackout'?'前车急刹与相机黑屏场景':''];
      return [media.state==='loading'||media.state==='idle'?'正在查找 CARLA 画面':'暂无 CARLA 画面',''];
    }
    function mountMedia(){
      const stage=$('realLiveStage'),want=stage&&!finished()&&!paused&&!document.hidden?wantedMedia():null,key=want?want.type+':'+want.src:'';
      if(key!==mediaKey){
        if(mediaNode?.tagName==='VIDEO'){mediaNode.pause();mediaNode.removeAttribute('src');mediaNode.load();}
        else mediaNode?.removeAttribute('src');
        mediaNode=null;mediaKey=key;
        if(want){
          mediaNode=document.createElement(want.type);
          if(want.type==='video'){Object.assign(mediaNode,{muted:true,loop:true,autoplay:true,playsInline:true,preload:'auto'});mediaNode.setAttribute('aria-label','CARLA 归档录像（场景参考）');}
          else {mediaNode.className='real-live-stream';mediaNode.alt='CARLA 外部视角实时画面';}
          mediaNode.src=want.src;
        }
      }
      if(!stage)return;
      if(mediaNode){if(mediaNode.parentElement!==stage)stage.replaceChildren(mediaNode);if(mediaNode.tagName==='VIDEO'&&mediaNode.paused)mediaNode.play().catch(()=>{});}
      else if(!stage.querySelector('.ep-empty')){
        const searching=media.state==='loading'||media.state==='idle';
        stage.innerHTML=`<div class="ep-empty"><span class="ep-empty-icon" aria-hidden="true">▧</span><strong>${searching?'正在查找 CARLA 画面…':'项目暂无可播放的 CARLA 画面'}</strong>
          <p>项目有运行中的 CARLA 任务时显示实时画面；否则播放最近一次已归档的 CARLA 录像。</p></div>`;
      }
      const [name,detail]=mediaCaption();
      const caption=$('realLiveCaption');
      if(caption){caption.querySelector('strong').textContent=name;caption.querySelector('span').textContent=detail;}
      const badge=$('realLiveBadge');
      if(badge)badge.textContent=want?.type==='img'?'CARLA 实时画面':want?'CARLA 归档录像':'暂无画面';
    }
    function liveStage(){
      const progress=Number.isFinite(run.progress)?run.progress:0,[status,tone]=unitStatus(),list=units();
      const current=list[Math.min(list.length-1,Math.max(0,currentPhase()-1))];
      return `<section class="execution-preview" aria-labelledby="realPreviewTitle"><div class="ep-heading"><div><h3 id="realPreviewTitle">执行画面</h3><span class="ep-demo-badge" id="realLiveBadge">CARLA 画面</span></div></div>
        <div class="ep-grid"><div class="ep-preview-column"><div class="ep-stage" id="realLiveStage"></div>
          <div class="ep-caption" id="realLiveCaption"><strong></strong><span></span></div>
          <p class="ep-note">画面来自本项目的 CARLA 任务，仅作场景参考，与本次数据集推理没有逐帧对应关系。</p></div>
        <aside class="ep-observer" aria-label="执行监控">
          <div class="ep-unit-heading"><strong>${esc(unitTitle(current))}</strong>${pill(status,tone)}</div><p class="ep-note">${esc(unitContext(current))}</p>
          <div class="ep-count"><span>服务器执行进度</span><strong>${Math.round(progress*100)}%</strong><progress max="1" value="${esc(progress)}" aria-label="服务器执行进度"></progress></div>
          <dl class="ep-stats"><div><dt>当前阶段</dt><dd>${esc(phases()[currentPhase()])}</dd></div><div><dt>计划样本</dt><dd>${esc(run.sampleCount??'—')} 条</dd></div>
            <div><dt>执行单元</dt><dd>${list.length} 个</dd></div><div><dt>运行状态</dt><dd>${esc(statusNames[run.status]||run.status)}</dd></div></dl>
          <p class="ep-note ep-evaluation">完整指标在运行结束后由服务器生成，画面不参与指标计算或判定。</p>
        </aside></div></section>`;
    }
    function configFacts(){
      const config=run.snapshot?.configuration||{},suite=run.snapshot?.caseSuite||{};
      const rows=[['测试名称',config.name],['用例',cases.join('、')],['模型版本',modelVersion()],['契约修订',config.adapter||suite.adapterVersionId],
        ['数据版本',datasetVersion()],['运行绑定',bindingOf(run)],['随机种子',seedOf()],
        ['IoU 匹配阈值',iouOf()],['快照摘要',run.snapshotSha256]].filter(([,value])=>value!==undefined&&value!==null&&value!=='');
      return `<dl class="flow-confirm-facts">${rows.map(([name,value])=>`<div><dt>${esc(name)}</dt><dd class="mono">${esc(value)}</dd></div>`).join('')}</dl>`;
    }
    function runView(){
      const progress=Number.isFinite(run.progress)?run.progress:0,info=[run.failureCode,run.failureMessage].filter(Boolean).join(' · ');
      const [status,tone]=unitStatus(),done=run.status==='succeeded',terminal=finished();
      const log=[['提交',date(run.requestedAt)+' · '+run.runId],['开始',date(run.startedAt)],['结束',date(run.finishedAt)],
        ['当前状态',done?'全部单元执行完成，结果已由服务器汇总':terminal?(statusNames[run.status]||run.status)+'，未完成单元不参与结果判定':'服务器正在执行']];
      return `${tabs('run')}<section id="executionPanel" role="tabpanel" aria-labelledby="execution-tab-run" tabindex="-1"><section class="panel workspace-process">
        <div class="workspace-process-heading"><div><h2>${done?'执行已完成':terminal?'执行未完成':run.status==='queued'?'等待执行':'正在执行测试'}</h2>
          <p>${terminal?(done?'所有执行单元已完成，可按阶段查看执行记录。':'运行已结束但未成功，已有内容仅供排查。'):'服务器正在执行，本页自动刷新状态；运行完成后进入结果概览。'}</p></div>
          <div class="workspace-controls">${terminal?'<button data-real-panel="results">查看结果概览 →</button>':''}</div></div>
        ${info?`<p class="flow-errors" role="alert">${esc(info)}</p>`:''}
        ${!terminal?`<div class="workspace-live-progress"><strong>${Math.round(progress*100)}%</strong><progress max="1" value="${esc(progress)}" aria-label="服务器执行进度"></progress><span>${esc(phases()[currentPhase()])}</span></div>${liveStage()}`:''}
        <div class="workspace-process-grid"><aside class="workspace-phase-list"><h3>执行阶段</h3><ol class="workspace-phases">${phases().map((name,i)=>{const state=phaseState(i);
          return `<li class="${state==='已完成'?'done':state==='未开始'||state==='未执行'?'pending':'current'}"><button type="button" disabled><span class="workspace-phase-icon" aria-hidden="true">${state==='已完成'?'✓':i+1}</span><span><strong>${name}</strong><small>${esc(state)}</small></span></button></li>`;}).join('')}</ol></aside>
        <section class="workspace-unit-list"><div class="workspace-section-heading"><h3>执行单元</h3><span>${done?units().length:0} / ${units().length} 已完成</span></div>
          <div class="flow-table-scroll" tabindex="0" role="region" aria-label="执行单元进度"><table class="flow-table workspace-progress-table"><thead><tr><th scope="col">执行条件 / 用例</th><th scope="col">已处理 / 计划样本</th><th scope="col">状态</th><th scope="col">分析</th></tr></thead>
          <tbody>${units().map(u=>`<tr><td><strong>${esc(unitTitle(u))}</strong><small>${esc(unitContext(u))}</small></td>
            <td><div class="flow-unit-progress">${done?`<progress max="1" value="1" aria-label="${esc(unitTitle(u))} 处理进度"></progress><span>${esc(run.sampleCount??'—')} / ${esc(run.sampleCount??'—')}</span>`:
              terminal?`<progress max="1" value="0" aria-label="${esc(unitTitle(u))} 处理进度"></progress><span>— / ${esc(run.sampleCount??'—')}</span>`:
              `<progress aria-label="${esc(unitTitle(u))} 处理中"></progress><span>— / ${esc(run.sampleCount??'—')}</span>`}</div></td><td>${pill(status,tone)}</td>
            <td>${done?`<button class="flow-link" data-real-unit="${esc(u.key)}">查看样本诊断 ↗</button>`:'<span class="workspace-muted">完成后可分析</span>'}</td></tr>`).join('')}</tbody></table></div>
          <details class="workspace-records" id="realRunConfig"><summary>查看运行记录 <span>${log.length} 条记录</span></summary>
            <div class="flow-log">${log.map(([name,value])=>`<p><span>${esc(name)}</span>${esc(value)}</p>`).join('')}</div>
            <h4 class="real-records-title">配置快照</h4>${configFacts()}<p>服务器未提供逐阶段日志；阶段按服务器进度划分。</p></details>
        </section></div></section></section>`;
    }

    function metricCell(u){
      const keys=shownMetrics(u.metrics);
      if(!keys.length)return '<span class="workspace-muted">服务器未返回数值指标</span>';
      return '<div class="real-metric-grid">'+keys.map(key=>`<div><strong>${esc(metricNames[key]||key)}</strong> ${esc(metricValue(key,u.metrics[key]))}<small>${u.change?.[key]?'相对干净基准 '+esc(pp(u.change[key].absoluteChange)):'仅输出结果'}</small></div>`).join('')+'</div><small>仅出结果 · 没有已批准门槛</small>';
    }
    function reviewState(){
      const current=[...reviews.values()].map(review=>review.current()).filter(Boolean);
      return {current,count:current.length,reviewed:run.status==='succeeded'&&current.length===cases.length&&cases.length>0};
    }
    function reviewPanel(){
      const complete=run.status==='succeeded',r=reviewState(),canReport=complete&&r.reviewed&&role!=='viewer';
      const notes=r.current.filter(item=>item.note);
      return `<aside class="panel workspace-review"><h2>复核与报告</h2><ol>
        <li class="${complete?'done':''}"><span aria-hidden="true">${complete?'✓':'1'}</span><div><strong>确认执行结果</strong><small>${complete?'全部单元已完成':'运行未成功结束'}</small></div></li>
        <li class="${r.reviewed?'done':''}"><span aria-hidden="true">${r.reviewed?'✓':'2'}</span><div><strong>${r.reviewed?'结果已复核':r.count?'结果部分复核':'复核测试结果'}</strong><small>${complete?`${r.count} / ${cases.length} 条用例已复核`:'完整执行后可复核'}</small></div></li>
        <li><span aria-hidden="true">3</span><div><strong>生成测试结果报告</strong><small>${canReport?'可生成测试结果报告，不包含合格结论':complete?'完成复核后生成':'完整执行后生成'}</small></div></li></ol>
        ${notes.length?`<div class="workspace-review-note"><span>结果复核意见（不代表合格判定）</span>${notes.map(item=>`<p>${esc(item.note)}</p>`).join('')}</div>`:''}
        <div class="workspace-review-actions"><button type="button" id="realReviewOpen" class="${complete&&!r.reviewed?'primary':''}" ${complete?'':'disabled'}>${r.reviewed?'查看复核意见':'复核结果'}</button>
          ${canReport?`<a class="button-link primary" href="${esc(reportUrl())}">生成测试结果报告</a>`:`<button type="button" disabled title="${complete?'请先复核本次结果，再生成报告':'运行结束后生成报告'}">生成测试结果报告</button>`}</div>
        <p class="workspace-review-help">${!complete?'运行未成功结束，复核和报告入口不可用。':!r.reviewed?'请先查看指标与样本，再记录复核意见。':'本次报告记录配置、指标和复核意见，整体保持未作合格判定。'}</p>
        ${run.artifacts?.length?`<details class="workspace-downloads" id="realRunDownloads"><summary>下载结果文件</summary>${run.artifacts.map((artifact,i)=>`<button type="button" data-real-artifact="${i}">${esc(artifact.fileName)}</button>`).join('')}</details>`:''}
      </aside>`;
    }
    function resultsView(){
      const list=units(),details=run.resultSummary?.details||{},complete=run.status==='succeeded';
      const extra=robustness?RegGaugeImageRobustness.comparison(run):ood?RegGaugeOODFlow.comparison(run):'';
      const notes=[...new Set([details.coverage?.notice,details.accuracyInterpretation,...(Array.isArray(details.limitations)?details.limitations:[])])]
        .filter(item=>typeof item==='string'&&!extra.includes(esc(item)));
      const native=kind==='reference-case'?`<div class="flow-subsection"><h3>原生参考执行</h3><dl class="flow-confirm-facts">
        <div><dt>原生状态</dt><dd>${esc(details.nativeStatus||'—')}</dd></div><div><dt>原生运行编号</dt><dd class="mono">${esc(details.nativeRunId||'—')}</dd></div>
        <div><dt>样本数</dt><dd>${esc(details.case_count??run.sampleCount??'—')}</dd></div></dl><p class="workspace-footnote">指标以原生报告为准，可在右侧下载原生报告。</p></div>`:'';
      const unjudged=complete?list:[],shown=resultFilter==='failed'?[]:resultFilter==='unjudged'?unjudged:complete?list:[];
      const rows=shown.length?`<div class="flow-table-scroll" tabindex="0" role="region" aria-label="指标与判定"><table class="flow-table workspace-result-table"><thead><tr><th scope="col">执行单元</th><th scope="col">各项指标 / 门槛</th><th scope="col">判定状态</th><th scope="col">诊断</th></tr></thead>
          <tbody>${shown.map(u=>`<tr><td><strong>${esc(unitTitle(u))}</strong><small>${esc(unitContext(u))}</small></td>
            <td class="workspace-metric-list">${metricCell(u)}</td>
            <td>${pill('未判定','amber')}<small>缺少已批准依据，不作验收结论</small></td>
            <td><button class="flow-link" data-real-unit="${esc(u.key)}">样本诊断 ↗</button></td></tr>`).join('')}</tbody></table></div>`:
        `<div class="workspace-empty"><h3>${resultFilter==='failed'?'没有未达标单元':resultFilter==='unjudged'?'没有未判定单元':'暂无完整单元结果'}</h3><p>${resultFilter==='failed'?'本次运行没有已批准门槛，所有单元保持未判定。':'运行未成功结束，已有结果不能用于判定。'}</p>${resultFilter!=='all'?'<button data-real-filter="all">查看全部单元</button>':'<button data-real-panel="run">查看执行过程</button>'}</div>`;
      const explanation=extra||native||notes.length?`<details class="workspace-records" id="realRunNotes"><summary>评价说明与对比 <span>${[extra&&'对比表',native&&'原生执行',notes.length&&notes.length+' 条说明'].filter(Boolean).join(' · ')}</span></summary>
        ${extra}${native}${notes.length?`<ul class="workspace-footnote">${notes.map(note=>`<li>${esc(note)}</li>`).join('')}</ul>`:''}</details>`:'';
      return `${tabs('results')}<section id="executionPanel" role="tabpanel" aria-labelledby="execution-tab-results" tabindex="-1">
        <section class="panel workspace-verdict ${complete?'amber':'red'}"><div class="workspace-verdict-main"><span class="workspace-verdict-icon" aria-hidden="true">${complete?'?':'!'}</span>
          <div><span class="workspace-eyebrow">测试结果 · 判定依据缺失</span><h2>${complete?'仅生成测试结果':'本次测试未完整执行'}</h2>
          <p>${complete?`${list.length} 个执行单元没有已批准门槛，只报告指标和样本结果，不给通过结论。`:'运行未成功结束，已有结果不能用于判定。'}</p></div></div>
          <div class="workspace-verdict-counts"><div><span>已完成单元</span><strong>${complete?list.length:0}<small> / ${list.length}</small></strong></div>
          <div><span>未达标</span><strong>0</strong></div><div><span>未判定</span><strong>${unjudged.length}</strong></div>
          <div><span>本次样本范围</span><strong>${esc(run.sampleCount??'—')}<small> 条</small></strong></div></div></section>
        <div class="workspace-results-grid"><section class="panel workspace-results"><div class="workspace-section-heading"><div><h2>指标与判定</h2>
          <p>指标按模型任务、测试用例和评价分支共同配置；只有已批准门槛才产生通过或未通过状态。${esc('模型 '+modelText()+' · 数据 '+(datasetVersion()||'—'))}</p></div>
          <div class="workspace-result-filters" role="group" aria-label="筛选单元结果"><button data-real-filter="all" aria-pressed="${resultFilter==='all'}">全部 ${complete?list.length:0}</button><button data-real-filter="failed" aria-pressed="${resultFilter==='failed'}">未达标 0</button><button data-real-filter="unjudged" aria-pressed="${resultFilter==='unjudged'}">未判定 ${unjudged.length}</button></div></div>
          ${rows}<p class="workspace-footnote">单元指标不代表每个样本都正确。指标由服务器对本次真实推理计算。</p>${explanation}</section>
        ${reviewPanel()}</div></section>`;
    }

    // Dataset observations belong to this run. CARLA stills are separate, project-scoped scene references.
    // The gateway limits concurrent evidence reads, including the separate JPEG endpoints.
    let reading=Promise.resolve();
    const stills=new Map();
    function readEvidence(task){
      const result=reading.then(async()=>{
        for(let attempt=0;!paused;attempt++){
          try{return await task();}
          catch(error){
            const busy=error.status===503||error.code==='REQUEST_CAPACITY_EXCEEDED';
            const transient=[408,502,504].includes(error.status)||['TypeError','TimeoutError','EncodingError'].includes(error.name);
            if(attempt>=2||(!busy&&!transient))throw error;
            await new Promise(resolve=>setTimeout(resolve,busy?3000:1000*(attempt+1)));
          }
        }
      });
      reading=result.catch(()=>{});
      return result;
    }

    function mountStills(root){
      for(const image of root.querySelectorAll('img[data-still]')){
        const path=image.dataset.still;
        if(stills.has(path)){image.src=stills.get(path);continue;}
        void readEvidence(async()=>{
          if(!image.isConnected||image.closest('dialog:not([open])'))return;
          if(!stills.has(path)){
            const response=await fetch(path,{mode:'same-origin',signal:AbortSignal.timeout(20000)});
            if(!response.ok||!response.headers.get('content-type')?.startsWith('image/'))throw response;
            const url=URL.createObjectURL(await response.blob());
            // A partial response can have a valid content type. Only cache decodable frames.
            const check=new Image();
            check.src=url;
            try{await check.decode();}
            catch(error){URL.revokeObjectURL(url);throw error;}
            if(paused){URL.revokeObjectURL(url);return;}
            if(stills.size>=64){
              const oldest=stills.keys().next().value;
              URL.revokeObjectURL(stills.get(oldest));
              stills.delete(oldest);
            }
            stills.set(path,url);
          }
          if(image.isConnected)image.src=stills.get(path);
        }).catch(()=>{if(image.isConnected)image.dispatchEvent(new Event('error'));});
      }
    }
    window.addEventListener('pagehide',event=>{
      if(!event.persisted){for(const url of stills.values())URL.revokeObjectURL(url);stills.clear();}
    });


    async function readBlackoutSamples(){
      const base='/api/v1/runs/'+encodeURIComponent(run.runId)+'/diagnostic-samples';
      const sets={},conditions=new Set(units().map(u=>u.key));
      const manifest=run.snapshot?.manifest??run.snapshot?.caseSuite?.manifest;
      const originals=new Map((manifest?.cases||[]).map(item=>[item.case_id,item.image]));
      const boxes=items=>items.filter(b=>b.includedInEvaluation!==false).map(b=>({...b,class_id:b.classId}));
      let digest;
      for(let page=1; ;page++){
        const data=await readEvidence(()=>live.request(base+'?page='+page+'&pageSize=50'));
        if(data.runId!==run.runId||data.snapshotSha256!==run.snapshotSha256||data.kind!==kind||
            !/^[a-f0-9]{64}$/.test(data.diagnosticsSha256)||digest&&digest!==data.diagnosticsSha256||
            data.page!==page||!Array.isArray(data.items))return null;
        digest=data.diagnosticsSha256;
        for(const item of data.items){
          if(!conditions.has(item.conditionId)||!item.caseIds?.includes(caseId)||!/^[a-f0-9]{64}$/.test(item.sampleKey))continue;
          const url=base+'/'+item.sampleKey+'/image?expectedDiagnosticsSha256='+digest;
          if(item.previewUrl!==url)continue;
          const group=sets[item.conditionId]??={cases:[]};
          group.cases.push({case_id:item.sampleId,preview:url,image:originals.get(item.sampleId),metadata:item.metadata,
            ground_truth:boxes(item.groundTruth),prediction:boxes(item.predictions)});
          if(item.width&&item.height)sizes.set(item.sampleId,[item.width,item.height]);
        }
        if(!data.items.length||page*data.pageSize>=data.total||!data.pageSize||!Number.isFinite(data.total))break;
      }
      return Object.keys(sets).length?sets:null;
    }

    const archive={jobs:null,frames:new Map(),state:'idle'};
    const phaseOf=u=>u?.baseline?'baseline':'perturb';
    const sameCase=job=>job.projectId===projectId&&job.caseId==='brake_camera_blackout'&&
      /^[a-zA-Z0-9_-]+$/.test(job.jobId)&&job.status==='succeeded'&&job.collectionStatus==='ready';
    async function readArchive(){
      archive.state='loading';
      try{
        const jobs=[];
        for(let page=1; ;page++){
          const data=await readEvidence(()=>api.carlaJobs(projectId,page));
          jobs.push(...data.items.filter(sameCase));
          if(!data.items.length||page*data.pageSize>=data.total||data.page!==page||
            Object.keys(phaseLabels).every(phase=>jobs.some(job=>job.videos?.[phase])))break;
        }
        archive.jobs=jobs.sort((a,b)=>Date.parse(b.finishedAt||b.createdAt)-Date.parse(a.finishedAt||a.createdAt));
        archive.state='ready';
      }catch{archive.state='error';}
      if(!paused&&currentView()==='diagnosis')render();
    }

    async function readSceneFrames(job,phase,entry){
      const root=carlaPath(job.jobId);
      const channels={observer:'外部视角',front:'模型前视',composite:'合成画面'};
      const active=()=>!paused&&archive.frames.get(job.jobId+':'+phase)===entry&&
        currentView()==='diagnosis'&&phaseOf(units().find(u=>u.key===unit))===phase;
      async function appendFrames(liveShot){
        const path=root+(liveShot?'/live-keyframes':'/keyframes');
        const value=await readEvidence(()=>live.request(path+(liveShot?'':'?run='+phase)));
        if(value?.jobId!==job.jobId||!liveShot&&value.run!==phase||!Array.isArray(value.items))return false;
        for(const item of value.items){
          if(item.jobId!==job.jobId||(item.phase||item.run)!==phase||!/^[a-zA-Z0-9_-]+$/.test(item.keyframeId)||
              item.imageUrl!==path+'/'+item.keyframeId+'/image')continue;
          if(!liveShot&&item.sourceVideoSha256&&item.sourceVideoSha256!==value.sourceVideoSha256)continue;
          const name=liveShot?'实时截图':item.label||'录像关键帧';
          const where=liveShot?[channels[item.channel],item.frame!=null&&'帧 '+item.frame,item.frontPerturbed&&'前视已黑屏'].filter(Boolean).join(' · '):
            Number.isFinite(item.timeSeconds)?item.timeSeconds.toFixed(2)+' 秒':'录像关键帧';
          entry.items.push({id:item.keyframeId,jobId:job.jobId,url:item.imageUrl,name,where,phase,middle:!liveShot&&item.selection==='middle',
            info:[phaseLabels[phase],item.width&&item.height?item.width+' × '+item.height:''].filter(Boolean).join(' · ')});
        }
        return true;
      }
      const archived=await appendFrames(false).catch(()=>false);
      // Queue the cover JPEG before the optional saved screenshots on the serial evidence channel.
      if(entry.items.length&&active()){
        entry.state='preview';
        render();
      }
      const saved=await appendFrames(true).catch(()=>false);
      const shown=entry.state==='preview'&&main.querySelector('[data-real-sample]');
      entry.state=archived&&saved?'ready':'error';
      if(active()){
        if(!shown)render();
        // A sample may already be open when the archive request finishes.
        const controls=$('realSampleDialog')?.querySelector('.dsm-layer-controls');
        if(controls&&!controls.querySelector('[data-scene-id]'))controls.insertAdjacentHTML('beforeend',sceneLink(entry));
      }
    }

    function sceneList(u){
      if(archive.state==='idle')void readArchive();
      const phase=phaseOf(u),job=archive.jobs?.find(job=>job.videos?.[phase]);
      let entry={state:archive.state,items:[]};
      if(job){
        const key=job.jobId+':'+phase;
        if(!archive.frames.has(key)){
          const pending={state:'loading',items:[]};
          archive.frames.set(key,pending);
          void readSceneFrames(job,phase,pending);
        }
        entry=archive.frames.get(key);
      }
      // A project keyframe is a shared illustration. Only inference samples belong in the grid.
      const {items,state}=entry;
      const cover=entry.coverFailed?null:items.find(item=>item.middle)||items[0];
      const status=entry.coverFailed?'CARLA 示意图加载失败':state==='error'&&!items.length?'CARLA 截图读取失败':
        state==='ready'&&!items.length?'本项目暂无相机黑屏'+phaseLabels[phase]+'截图':'';
      const notice=status?`<span role="status">${esc(status)} <button type="button" data-scene-retry>重新加载</button></span>`:'';
      return {items,cover,notice,state};
    }

    function sceneDialog(id){
      const u=units().find(item=>item.key===unit),{items,state}=sceneList(u),index=items.findIndex(item=>item.id===id);
      const shot=items[index];
      if(!shot)return;
      const node=dialog('realSceneDialog','realSceneTitle');
      node.innerHTML=`<header><div><small>相机黑屏 · CARLA 场景参考</small><h2 id="realSceneTitle" tabindex="-1">${phaseLabels[shot.phase]} · ${esc(shot.name)} · ${esc(shot.where)}</h2></div>
        <button type="button" data-real-close aria-label="关闭截图">×</button></header>
        <figure class="real-dialog-figure dsm-dialog-body"><img data-still="${esc(shot.url)}" alt="${esc(shot.name)}">
          <figcaption>仿真任务 ${esc(shot.jobId)} · ${esc(shot.info)}<br>截图编号 ${esc(shot.id)} · 仅供场景对照，不计入数据集指标。</figcaption></figure>
        <footer><span>${index+1} / ${items.length} 张截图${state==='error'?' · 部分截图未能读取':''}</span><div>
          <button type="button" data-scene-id="${esc(items[index-1]?.id||'')}" ${index?'':'disabled'}>上一张</button>
          <button type="button" data-scene-id="${esc(items[index+1]?.id||'')}" ${index===items.length-1?'disabled':''}>下一张</button>
          <button type="button" data-real-close>关闭</button></div></footer>`;
      if(!node.open)node.showModal();
      mountStills(node);
      $('realSceneTitle').focus({preventScroll:true});
    }


    let conditionImages=false;
    async function loadDiagnosis(){
      if(predictionState!=='idle')return;
      predictionState='loading';
      if(blackout){
        // Older runs may have only an inference artifact and the unmodified source images.
        predictions=await readBlackoutSamples().catch(()=>null);
        if(predictions){conditionImages=true;predictionState='ready';render();return;}
      }
      const binding=bindingOf(run),artifact=(run.artifacts||[]).find(item=>item.role==='inference_inputs');
      const [prediction,sampleList]=await Promise.allSettled([
        artifact?live.fetchArtifact(run.runId,artifact).then(blob=>blob.text()).then(JSON.parse):Promise.resolve(null),
        binding?live.request('/api/v1/runtime-bindings/'+encodeURIComponent(binding)+'/ood-samples'):Promise.resolve(null),
      ]);
      const data=prediction.status==='fulfilled'?prediction.value:null;
      // Image sizes recorded by the inference step place the boxes before the picture has loaded.
      for(const part of data&&typeof data==='object'?[data,...Object.values(data)]:[])
        for(const item of part?.inference?.cases||[])if(item.case_id&&item.width&&item.height)sizes.set(item.case_id,[item.width,item.height]);
      if(data?.cases&&data?.task)predictions={main:data};
      else if(data&&typeof data==='object')predictions=Object.fromEntries(Object.entries(data).filter(([,value])=>value?.predictions?.cases).map(([key,value])=>[key,value.predictions]));
      samples=sampleList.status==='fulfilled'&&sampleList.value?.items?{items:sampleList.value.items,byId:new Map(sampleList.value.items.map(item=>[item.sampleId,item]))}:null;
      predictionState=predictions&&Object.keys(predictions).length?'ready':'none';
      render();
    }
    function sampleCards(u){
      const set=predictions?.[u.key]||(u.key==='main'?Object.values(predictions||{})[0]:null);
      if(!set)return {cards:[],totals:null,threshold:null};
      const threshold=set.config?.iou_threshold??iouOf()??0.5;
      const cards=(set.cases||[]).map(sample=>{
        const item=samples?.byId.get(sample.case_id),meta=blackout?sample.metadata:null;
        const lighting=({day:'日间',daytime:'日间',night:'夜间',nighttime:'夜间'})[meta?.lighting]||meta?.lighting;
        const scene=[lighting,meta?.scene,meta?.weather].filter(Boolean).join(' · ');
        const file=item?.file||item?.fileName||item?.inputFile||sample.image?.path?.split(/[\\/]/).pop()||'';
        return {id:sample.case_id,preview:conditionImages?sample.preview:item?.previewUrl||null,
          conditionImage:conditionImages,file,scene,...classify(sample,threshold)};
      });
      const totals=cards.reduce((sum,card)=>({tp:sum.tp+card.tp,fp:sum.fp+card.fp,fn:sum.fn+card.fn,confusion:sum.confusion+card.confusion}),{tp:0,fp:0,fn:0,confusion:0});
      return {cards,totals,threshold};
    }
    function matches(card){
      const f=filters,needle=f.search.trim().toLowerCase();
      if(needle&&![card.id,card.file,card.scene].join(' ').toLowerCase().includes(needle))return false;
      if(f.kind==='errors'&&!(card.fn||card.fp||card.confusion))return false;
      if(f.kind==='TP'&&card.kind!=='TP')return false;
      if(f.kind==='FN'&&!card.fn||f.kind==='FP'&&!card.fp||f.kind==='CONFUSION'&&!card.confusion)return false;
      if(f.category!=='all'&&![...classesIn(card.truth),...classesIn(card.prediction)].includes(f.category))return false;
      if(f.cell&&!card.pairs.some(pair=>pair[0]===f.cell[0]&&pair[1]===f.cell[1]))return false;
      return true;
    }
    function overlay(card,labels=false){
      const boxes=[...card.truth.map(box=>({box,cls:'real-truth-box',name:'真值 '+className(box.class_id)})),
        ...card.prediction.map(box=>({box,cls:'real-pred-box',name:'预测 '+className(box.class_id)+(Number.isFinite(box.score)?' '+box.score.toFixed(2):'')}))];
      const all=boxes.flatMap(({box})=>box.bbox),[width,height]=sizes.get(card.id)||[Math.max(1,...all.filter((_,i)=>i%2===0)),Math.max(1,...all.filter((_,i)=>i%2===1))];
      const font=width/45;
      return {width,height,svg:boxes.map(({box,cls,name})=>`<g class="${cls}-group"><rect class="${cls}" x="${box.bbox[0]}" y="${box.bbox[1]}" width="${Math.max(0,box.bbox[2]-box.bbox[0])}" height="${Math.max(0,box.bbox[3]-box.bbox[1])}"/>${labels?`<text class="${cls}-label" x="${box.bbox[0]}" y="${Math.max(font,box.bbox[1]-font/4)}" font-size="${font}" stroke-width="${font/6}">${esc(name)}</text>`:''}</g>`).join('')};
    }
    function thumbnail(card,labels=false,scene=null){
      if(scene){
        const cover=scene.cover,url=cover?.url||card.preview;
        const alt=cover?'CARLA '+phaseLabels[cover.phase]+'场景示意，点击查看真实样本':'样本 '+card.id;
        const image=scene.state==='loading'?'<small>正在加载预览…</small>':url?
          `<img ${cover?'data-scene-cover ':''}${cover||card.conditionImage?'data-still':'src'}="${esc(url)}" alt="${esc(alt)}">`:
          '<small>暂无样本图片</small>';
        return `<div class="dsm-thumbnail real-sample-thumb">${image}<span>${esc(kindLabels[card.kind])}${cover?' · 示意图':''}</span></div>`;
      }
      const box=overlay(card,labels);
      return `<div class="dsm-thumbnail real-sample-thumb">${card.preview?`<img class="real-sample-img" data-sample="${esc(card.id)}" ${card.conditionImage?'data-still':'src'}="${esc(card.preview)}" alt="样本 ${esc(card.id)}" loading="${labels?'eager':'lazy'}">`:''}
        <svg viewBox="0 0 ${box.width} ${box.height}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${box.svg}</svg>${labels?'':`<span>${esc(kindLabels[card.kind])}</span>`}</div>`;
    }
    function sampleCard(card,scene){
      const label=boxes=>blackout&&!boxes.length?'背景':classList(boxes);
      const caption=[card.scene,`真值 ${label(card.truth)} / 预测 ${label(card.prediction)}`].filter(Boolean).join(' · ');
      const file=card.file||`正确 ${card.tp} · 误检 ${card.fp} · 漏检 ${card.fn}`;
      return `<button type="button" class="dsm-sample-card real-sample-card" data-real-sample="${esc(card.id)}">${thumbnail(card,false,scene)}
        <strong title="${esc(card.id)}">${esc(card.id)}</strong><small title="${esc(caption)}">${esc(caption)}</small><small title="${esc(file)}">${esc(file)}</small></button>`;
    }
    function matrix(u,cards){
      const keys=[...new Set(cards.flatMap(card=>card.pairs.flat()))].filter(key=>key!=='background').sort();
      if(!keys.length)return '<p class="dsm-note">本单元没有真值框或预测框，暂无错误分布。</p>';
      keys.push('background');
      const count=(gt,pred)=>cards.reduce((n,card)=>n+card.pairs.filter(pair=>pair[0]===gt&&pair[1]===pred).length,0);
      return `<div class="dsm-matrix-scroll"><table class="dsm-matrix"><caption>${esc(unitTitle(u))} · 逐框匹配 · 行为真值，列为预测</caption><thead><tr><th>真值 / 预测</th>${keys.map(key=>`<th>${esc(className(key))}</th>`).join('')}</tr></thead>
        <tbody>${keys.map(gt=>`<tr><th>${esc(className(gt))}</th>${keys.map(pred=>{const n=gt==='background'&&pred==='background'?0:count(gt,pred),value=encodeURIComponent(gt)+'|'+encodeURIComponent(pred);
          return `<td><button data-real-cell="${esc(value)}" aria-pressed="${filters.cell?.join('|')===gt+'|'+pred}" ${n?'':'disabled'} aria-label="真值${esc(className(gt))}、预测${esc(className(pred))}，${n} 个框" style="--cell:${n?'.14':'0'}">${n}</button></td>`;}).join('')}</tr>`).join('')}</tbody></table></div>
        <p class="dsm-note">背景行是误检框，背景列是漏检框。按 IoU 阈值在页面逐框匹配统计，点击非零单元格筛选对应样本；单元指标以服务器结果为准。</p><button data-real-reset>清除矩阵选择</button>`;
    }
    function ap50Change(u){
      const baseline=units().find(item=>item.baseline)?.metrics.ap50;
      if(u.baseline)return '0%';
      const relative=u.change?.ap50?.relativeChange;
      if(Number.isFinite(relative))return pct(relative);
      return baseline>0&&Number.isFinite(u.metrics.ap50)?pct((u.metrics.ap50-baseline)/baseline):'—';
    }
    function currentDetails(u,totals,threshold){
      const allKeys=shownMetrics(u.metrics),keys=blackout&&allKeys.includes('ap50')?['ap50']:allKeys;
      const primary=keys.find(key=>u.change?.[key]);
      const more=allKeys.filter(key=>!keys.includes(key)).map(key=>metricNames[key]+' '+metricValue(key,u.metrics[key]));
      const template=blackout&&run.snapshot?.configuration?.caseConfigs?.[caseId]?.templateVersion;
      const context=[u.caseId,'第 1 轮',seedOf()!=null&&'种子 '+seedOf(),template&&'模板 '+template].filter(Boolean).join(' · ');
      const showRatio=blackout&&keys.includes('ap50');
      const metricText=key=>showRatio?u.metrics.ap50.toFixed(3)+' 比例（0—1）':metricValue(key,u.metrics[key]);
      const change=showRatio?ap50Change(u):`${u.baseline?'0':primary?esc(pp(u.change[primary].absoluteChange).replace(' 个百分点','')):'—'}<small> 个百分点</small>`;
      const pairing=u.baseline?'基准单元':showRatio?'与本用例干净基准配对':(primary?(metricNames[primary]||primary)+' · ':'')+'与干净基准配对';
      const params=[u.detail&&'条件参数 '+u.detail,threshold!=null&&'IoU 匹配阈值 '+threshold,seedOf()!=null&&'随机种子 '+seedOf()].filter(Boolean).join('；');
      return `<div class="dsm-section-title"><h2>当前分析单元</h2>${pill('未判定（仅结果）','amber')}</div>
        <h3>${esc(u.label)} · U${u.no}</h3><p>${esc(context)}</p>
        <div class="dsm-metrics">${keys.map(key=>`<div><span>${esc(metricNames[key]||key)}</span><strong>${esc(metricText(key))}</strong><small>仅报告结果</small></div>`).join('')||'<p>服务器未返回数值指标。</p>'}
          ${hasConditions()?`<div><span>相对基准变化</span><strong>${change}</strong><small>${esc(pairing)}</small></div>`:''}</div>
        <p class="dsm-count">纳入本单元 <b>${esc(run.sampleCount??'—')} 条样本</b></p>
        <p>没有已批准依据，本页面只展示指标和样本结果。筛选和图层显示不改变单元结果。</p>
        <details id="realUnitBasis"><summary>参数与判定依据</summary>${more.length?`<p>${esc(more.join(' · '))}</p>`:''}<p>${esc(params||'服务器未记录单元参数')}。固定模型、数据版本、样本范围与评价协议${u.baseline||!hasConditions()?'':'后，与同轮次干净基准比较'}。</p>
          <p>未配置已批准门槛，技术判定为未判定。${totals?`页面逐框匹配：正确 ${totals.tp} · 误检 ${totals.fp} · 漏检 ${totals.fn} · 类别混淆 ${totals.confusion}。`:''}</p></details>`;
    }
    function diagnosisView(){
      const list=units();
      unit=list.find(u=>u.key===unit)?.key||list[0].key;
      const u=list.find(item=>item.key===unit);
      if(predictionState==='idle')void loadDiagnosis();
      const {cards,totals,threshold}=predictionState==='ready'?sampleCards(u):{cards:[],totals:null,threshold:null};
      const limit=60,ready=predictionState==='ready';
      const categories=[...new Set(cards.flatMap(card=>[...classesIn(card.truth),...classesIn(card.prediction)]))].sort();
      if(filters.category!=='all'&&!categories.includes(filters.category))filters.category='all';
      const filtered=cards.filter(matches);
      const scene=blackout?sceneList(u):null;
      const state=predictionState==='ready'?'真实推理输出':predictionState==='loading'?'正在读取推理输出…':'本次运行未提供逐样本输出';
      const source=scene?.cover&&cards.length?'真实诊断 · CARLA 共用示意底图':state;
      return `${tabs('diagnosis')}<section id="executionPanel" role="tabpanel" aria-labelledby="execution-tab-diagnosis" tabindex="-1">
        <section aria-label="样本诊断"${blackout?' id="dsmDiagnosis" class="blackout-diagnosis"':''}><div class="panel dsm-dataset"><div class="dsm-section-title"><div><h2>样本诊断</h2><p>选择执行单元，筛选正确检测、漏检、误检与类别混淆</p></div>
          <label class="dsm-analysis-picker">分析单元<select id="realUnit">${list.map(item=>`<option value="${esc(item.key)}" ${item.key===unit?'selected':''}>${esc((blackout?['U'+item.no,item.caseId,item.label,'第 1 轮']:[unitTitle(item),item.caseId,'第 1 轮']).join(' · '))}</option>`).join('')}</select></label></div></div>
        <div class="dsm-layout"><div class="workspace-diagnosis-sidebar"><aside class="panel dsm-current">${currentDetails(u,totals,threshold)}</aside>
          <section class="panel dsm-panel"><details class="dsm-error-details" id="realErrorDetails"><summary>错误分布与样例定位</summary>${predictionState==='ready'?matrix(u,cards):`<p class="dsm-note">${esc(state)}</p>`}</details></section></div>
        <section class="panel dsm-inspection"><div class="dsm-section-title"><h3>样本列表</h3><span>${esc(source)}</span></div>
          ${ready||blackout?`<div class="dsm-filter"><label><span class="sr-only">搜索样本</span><input id="realSearch" type="search" value="${esc(filters.search)}" placeholder="样本编号、文件或场景"></label>
            <label><span class="sr-only">诊断类型</span><select id="realKind">${diagnosisKinds.map(([value,name])=>`<option value="${value}" ${filters.kind===value?'selected':''}>${name}</option>`).join('')}</select></label>
            <label><span class="sr-only">类别筛选</span><select id="realClass"><option value="all">全部类别</option>${categories.map(value=>`<option value="${esc(value)}" ${filters.category===value?'selected':''}>${esc(className(value))}</option>`).join('')}</select></label>
            <button type="button" data-real-reset>重置</button></div>
            <div class="dsm-sample-summary" role="status">U${u.no} · ${ready?`${filtered.length} / ${cards.length} 条${blackout?'诊断':''}样本`:esc(state)}${filtered.length>limit?` · 显示前 ${limit} 条`:''}${filters.cell?` · 矩阵条件：${esc(className(filters.cell[0]))} → ${esc(className(filters.cell[1]))}`:''}</div>
            ${scene?.notice?`<div class="scene-notice">${scene.notice}</div>`:''}
            <div class="dsm-sample-grid">${filtered.slice(0,limit).map(card=>sampleCard(card,scene)).join('')}
              ${!filtered.length&&ready?`<div class="flow-empty"><p>${cards.length?'当前筛选没有匹配样本。':'本单元暂无诊断样本。'}</p>${cards.length?'<button type="button" data-real-reset>清除筛选</button>':''}</div>`:''}</div>
            ${!cards.length&&scene?.items.length?sceneLink(scene):''}
            ${!blackout&&ready&&filtered.length?`<p class="dsm-note"><i class="real-key truth"></i>真值框 <i class="real-key pred"></i>预测框。按 IoU ≥ ${esc(threshold)} 在页面逐样本匹配，单元指标以服务器结果为准。${!u.baseline&&hasConditions()?'图片为样本原图，框为该扰动条件下的预测。':''}${samples?'':'样本原图暂不可读取，仅显示框位置。'}</p>`:''}`:
            `<p class="dsm-note">${predictionState==='loading'?'正在读取本次运行的推理输出与样本…':'此类运行的服务器结果没有逐样本预测，可在「结果概览」下载结果文件查看。'}</p>`}
        </section></div></section></section>`;
    }

    function dialog(id,label){
      let node=$(id);
      if(!node){node=document.createElement('dialog');node.id=id;node.className='dsm-dialog real-dialog';node.setAttribute('aria-labelledby',label);document.body.append(node);}
      return node;
    }
    function sceneLink(scene){
      if(!scene?.items.length||scene.state==='preview')return '';
      return `<button type="button" class="flow-link" data-scene-id="${esc(scene.items[0].id)}">查看 CARLA 场景参考（${scene.items.length} 张）</button>`;
    }
    function sampleDialog(){
      const u=units().find(item=>item.key===unit),{cards,threshold}=sampleCards(u),filtered=cards.filter(matches);
      const list=filtered.some(card=>card.id===openSample)?filtered:cards,position=list.findIndex(card=>card.id===openSample),card=list[position];
      if(!card)return;
      const node=dialog('realSampleDialog','realSampleTitle'),wasOpen=node.open;
      const boxes=(items,score)=>items.map(box=>className(box.class_id)+(score&&Number.isFinite(box.score)?' '+box.score.toFixed(2):'')+' ['+box.bbox.map(v=>Math.round(v)).join(', ')+']').join('；')||'无';
      node.innerHTML=`<header><div><small>样本诊断 · ${esc(unitTitle(u))}</small><h2 id="realSampleTitle" tabindex="-1">${esc(card.id)} · ${esc(kindLabels[card.kind])}</h2></div><button type="button" data-real-close aria-label="关闭样本诊断">×</button></header>
        <div class="dsm-dialog-body"><div class="dsm-layer-controls"><label><input id="realShowTruth" type="checkbox" ${layers.truth?'checked':''}>显示真值框</label><label><input id="realShowPred" type="checkbox" ${layers.pred?'checked':''}>显示预测框</label>${blackout?sceneLink(sceneList(u)):''}</div>
          <figure class="real-dialog-figure ${layers.truth?'':'hide-truth'} ${layers.pred?'':'hide-pred'}">${thumbnail(card,true)}<figcaption>${esc(u.baseline||!hasConditions()?'原始输入 · 真值与预测':card.conditionImage?u.label+' 输入 · 真值与预测':'样本原图 · '+u.label+' 条件下的预测')}</figcaption></figure>
          <dl class="dsm-facts">${[['原始文件',card.file||'未登记'],['运行 / 单元',run.runId+' / U'+u.no],['诊断结果',`正确 ${card.tp} · 误检 ${card.fp} · 漏检 ${card.fn} · 类别混淆 ${card.confusion}`],
            ['IoU 匹配阈值',threshold],['真值框',boxes(card.truth,false)],['预测框',boxes(card.prediction,true)],['当前参数',u.detail||'—'],['判定','仅结果 / 未判定']].map(([k,v])=>`<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl></div>
        <footer><span>${position+1} / ${list.length} 条${list===filtered?'筛选':''}样本</span><div><button type="button" data-real-step="-1" ${position<=0?'disabled':''}>上一样本</button><button type="button" data-real-step="1" ${position>=list.length-1?'disabled':''}>下一样本</button><button type="button" data-real-close>关闭</button></div></footer>`;
      if(!wasOpen){node.showModal();node.querySelector('[data-real-close]').focus();}
      if(card.conditionImage)mountStills(node);
    }
    function reviewDialog(){
      const node=dialog('realReviewDialog','realReviewTitle');
      node.innerHTML=`<header><div><small>${esc(title())}</small><h2 id="realReviewTitle">结果复核</h2></div><button type="button" data-real-close aria-label="关闭结果复核">×</button></header>
        <div class="dsm-dialog-body real-review-body"><p class="workspace-review-help">复核意见记录对本次结果的确认情况，不代表合格判定。</p></div>
        <footer><span>${cases.length} 条用例</span><div><button type="button" data-real-close>关闭</button></div></footer>`;
      const body=node.querySelector('.real-review-body');
      for(const [id,review] of reviews){
        if(cases.length>1){const heading=document.createElement('h3');heading.textContent=id+' · '+caseName(id);body.append(heading);}
        body.append(review.node);review.start();
      }
      node.showModal();node.querySelector('[data-real-close]').focus();
    }

    function render(){
      const view=currentView();
      if(blackout){
        document.body.classList.toggle('execution-diagnosis-page',view==='diagnosis');
        document.body.classList.toggle('execution-results-page',view==='diagnosis');
      }
      for(const details of main.querySelectorAll('details[id]'))details.open?openDetails.add(details.id):openDetails.delete(details.id);
      const focused=document.activeElement?.id;
      mediaNode?.remove();
      main.innerHTML=header()+(view==='diagnosis'?diagnosisView():view==='results'?resultsView():runView());
      if(blackout&&view==='diagnosis')mountStills(main);
      for(const id of openDetails)if($(id))$(id).open=true;
      if(view==='results')for(const [,review] of reviews)review.start();
      mountMedia();
      if(focused&&$(focused))$(focused).focus({preventScroll:true});
    }
    async function refresh(){
      if(paused||controller)return;
      clearTimeout(timer);
      controller=new AbortController();
      // Polls usually return the same record; rebuilding the page then only costs layout and focus.
      let changed=true;
      try{
        const next=await api.run(run.runId,controller.signal);
        if(next.projectId!==projectId)throw Error('运行不属于当前项目。');
        changed=!!error||JSON.stringify(next)!==JSON.stringify(run);
        run=next;error='';
      }catch(problem){if(!controller.signal.aborted){const text=problemText(problem);changed=text!==error;error=text;}}
      finally{
        controller=null;
        if(!paused){if(changed)render();if(!finished())timer=setTimeout(refresh,2000);else clearTimeout(previewTimer);}
      }
    }
    async function copyDraft(step){
      busy=true;
      try{
        const draft=await api.draft(run.draftId);
        const next=await api.copy(draft.draftId,draft.name.slice(0,74)+' · 复测',draft.revision);
        location.href=RegGaugeTesting.url({project:projectId,role,task:next.draftId,step,fromRun:run.runId});
      }catch(problem){error=problemText(problem);render();}
      finally{busy=false;}
    }
    document.addEventListener('click',async event=>{
      const button=event.target.closest('button');
      if(!button||button.disabled)return;
      const destination={'首页':P.home,'工作台':P.hall,'知识库':P.knowledge,'结果与报告':P.center,'系统管理':P.system}[button.dataset.nav];
      if(destination){if(window.RegGaugeNavigate)void window.RegGaugeNavigate(destination(role),button);else location.href=destination(role);return;}
      if(button.hasAttribute('data-real-close')){button.closest('dialog')?.close();return;}
      const failed=button.querySelector('img[data-still][data-failed]');
      if(failed){
        const path=failed.dataset.still;
        if(stills.has(path)){URL.revokeObjectURL(stills.get(path));stills.delete(path);}
        delete failed.dataset.failed;
        failed.alt=failed.dataset.label;mountStills(button);return;
      }
      if(button.dataset.sceneId){sceneDialog(button.dataset.sceneId);return;}
      if(button.hasAttribute('data-scene-retry')){
        archive.frames.clear();archive.state='idle';archive.jobs=null;render();return;
      }
      if(button.dataset.realStep){
        const u=units().find(item=>item.key===unit),{cards}=sampleCards(u),filtered=cards.filter(matches),list=filtered.some(card=>card.id===openSample)?filtered:cards;
        const next=list[list.findIndex(card=>card.id===openSample)+Number(button.dataset.realStep)];
        if(next){openSample=next.id;sampleDialog();$('realSampleTitle')?.focus({preventScroll:true});}
        return;
      }
      if(!main.contains(button))return;
      if(button.dataset.realPanel){panel=button.dataset.realPanel;render();main.querySelector('[data-real-panel="'+panel+'"][role="tab"]')?.focus({preventScroll:true});return;}
      if(button.dataset.realUnit){if(unit!==button.dataset.realUnit)Object.assign(filters,{search:'',kind:'all',category:'all',cell:null});unit=button.dataset.realUnit;panel='diagnosis';render();return;}
      if(button.dataset.realFilter){resultFilter=button.dataset.realFilter;render();main.querySelector('[data-real-filter="'+resultFilter+'"]')?.focus({preventScroll:true});return;}
      if(button.dataset.realSample){openSample=button.dataset.realSample;sampleDialog();return;}
      if(button.dataset.realCell){filters.cell=button.dataset.realCell.split('|').map(decodeURIComponent);Object.assign(filters,{search:'',kind:'all',category:'all'});render();return;}
      if(button.hasAttribute('data-real-reset')){Object.assign(filters,{search:'',kind:'all',category:'all',cell:null});render();return;}
      if(button.hasAttribute('data-real-config')){panel='run';openDetails.add('realRunConfig');render();$('realRunConfig')?.scrollIntoView({block:'start'});return;}
      if(button.id==='realReviewOpen'){reviewDialog();return;}
      if(busy)return;
      if(button.hasAttribute('data-real-artifact')){
        const artifact=run.artifacts[Number(button.dataset.realArtifact)];
        if(!artifact)return;
        busy=true;
        try{live.download(await live.fetchArtifact(run.runId,artifact),artifact.fileName);}
        catch(problem){error=problemText(problem);render();}
        finally{busy=false;}
        return;
      }
      if(!canRepeat())return;
      if(button.id==='realRunModify'||button.id==='realRunRepeat'){
        if(robustness){location.href=RegGaugeImageRobustness.configURL(projectId,caseId,role,run.runId);return;}
        if(ood){location.href=RegGaugeOODFlow.url(projectId,caseId,role,run.snapshot?.caseSuite?.cohortPlan?.planId);return;}
        button.disabled=true;
        await copyDraft(button.id==='realRunModify'?1:3);
      }
    });
    if(blackout)document.addEventListener('error',event=>{
      const image=event.target;
      if(!image.matches?.('img[data-still]'))return;
      if(image.hasAttribute('data-scene-cover')){
        const entry=[...archive.frames.values()].find(group=>group.items.some(item=>item.url===image.dataset.still));
        if(entry){entry.coverFailed=true;render();return;}
      }
      image.dataset.label=image.alt;
      image.dataset.failed='true';
      image.alt=image.closest('button')?'截图加载失败，点击重试':'截图加载失败，请关闭后重试';
    },true);
    main.addEventListener('load',event=>{
      const image=event.target;
      if(!image.classList?.contains('real-sample-img')||!image.naturalWidth)return;
      sizes.set(image.dataset.sample,[image.naturalWidth,image.naturalHeight]);
      image.parentElement.querySelector('svg')?.setAttribute('viewBox','0 0 '+image.naturalWidth+' '+image.naturalHeight);
    },true);
    document.addEventListener('change',event=>{
      const id=event.target.id;
      if(id==='realShowTruth'||id==='realShowPred'){
        layers[id==='realShowTruth'?'truth':'pred']=event.target.checked;
        event.target.closest('dialog')?.querySelector('.real-dialog-figure')?.classList.toggle(id==='realShowTruth'?'hide-truth':'hide-pred',!event.target.checked);
        return;
      }
      if(!main.contains(event.target))return;
      if(id==='realUnit'){unit=event.target.value;Object.assign(filters,{search:'',kind:'all',category:'all',cell:null});render();$('realUnit')?.focus();}
      if(id==='realKind'||id==='realClass'){filters[id==='realKind'?'kind':'category']=event.target.value;filters.cell=null;render();$(id)?.focus();}
    });
    main.addEventListener('input',event=>{
      if(event.target.id!=='realSearch')return;
      filters.search=event.target.value;
      const caret=event.target.selectionStart;render();
      const field=$('realSearch');if(field){field.focus();field.setSelectionRange(caret,caret);}
    });
    document.addEventListener('visibilitychange',()=>mountMedia());
    window.addEventListener('pagehide',()=>{paused=true;clearTimeout(timer);clearTimeout(previewTimer);controller?.abort();mountMedia();});
    window.addEventListener('pageshow',event=>{if(event.persisted){paused=false;void refresh();if(media.liveJob)void readPreview();}});
    render();
    void findMedia();
    void api.modelOptions?.(projectId).then(page=>{
      modelOption=(page?.items||[]).find(item=>item.modelVersionId===modelVersion())||null;
      if(modelOption&&document.activeElement?.id!=='realSearch')render();
    },()=>{});
    if(bindingOf(run)&&predictionState==='idle'&&!finished())void live.request('/api/v1/runtime-bindings/'+encodeURIComponent(bindingOf(run))+'/ood-samples').then(value=>{
      if(value?.items&&!samples)samples={items:value.items,byId:new Map(value.items.map(item=>[item.sampleId,item]))};
    },()=>{});
    if(!finished())timer=setTimeout(refresh,2000);
  }

  return {show};
})();
