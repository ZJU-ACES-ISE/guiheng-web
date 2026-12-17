'use strict';
(() => {
  const W=RegGaugeTesting,P=RegGaugeProjects,T=RegGaugeTasks,D=RegGaugeRegulations,esc=P.esc,$=id=>document.getElementById(id);
  const query=new URLSearchParams(location.search),steps=['执行方式与模型','选择测试用例','输入准备','参数与判定','检查并启动'];
  const live=window.RegGaugeLive;
  if(live&&query.get('view')==='carla'){
    location.replace(P.cases(live.projectId,live.role));
    return;
  }
  if(live&&query.get('simulationJob')){
    if(query.get('case')!=='TC-SEN-01'||query.get('project')!==live.projectId||!live.projectRole){
      location.replace(P.cases(live.projectId,live.role));return;
    }
    RegGaugeCaseSimulation.show(live,query.get('simulationJob'),query.get('view'));
    return;
  }
  // Runs executed by the gateway (detection, image robustness, sensor blackout, OOD, reference) share one real run page.
  if(window.RegGaugeLive?.run){
    RegGaugeRealRun.show(RegGaugeLive);
    return;
  }
  if(window.RegGaugeLive&&new URLSearchParams(location.search).get('view')==='ood'){
    void RegGaugeOODFlow.mount(RegGaugeLive);
    return;
  }
  if(window.RegGaugeLive&&new URLSearchParams(location.search).get('view')!=='robustness'&&RegGaugeDatasetMainflow.matches(RegGaugeLive)){
    RegGaugeDatasetMainflow.mount(RegGaugeLive);
    return;
  }
  if(T.localDemo){
    query.set('run',query.get('demoRun')||'');
    query.set('view',query.get('panel')||'run');
  }
  let role=['lead','engineer','viewer'].includes(query.get('role'))?query.get('role'):'lead',d,step=1,record=null,screen='config',dirty=false,busy=false,issues=[],caseSearch='',caseTemplate='all',onlyAvailable=false,opener=null,dialogAction=null,editing=null;
  const pill=(text,tone='neutral')=>`<span class="flow-pill ${tone}">${esc(text)}</span>`;
  const defaultRunView=()=>['SUCCEEDED','TERMINATED'].includes(record?.runtime.run)?'results':'run';
  let lastDetailView=['run','results','diagnosis'].includes(query.get('returnView'))?query.get('returnView'):null;
  let resultFilter='all',diagnosticUnit=Number(query.get('unit'))||null,visibleCompleted=0,completionPending=false,oodPage=0;
  let livePlan=null,planDialogOpen=false,submittingSimulation=false;
  const readonly=()=>role==='viewer'||!!d?.submitted||!!(livePlan&&!livePlan.editable());
  const disabled=()=>readonly()||busy?'disabled':'';
  const labels=()=>steps.map((s,i)=>i===2?(d.executionMode==='simulation'?'仿真场景准备':'数据与标注'):s);
  const field=(label,control,help='')=>`<label class="flow-field"><span>${label}</span>${control}${help?`<small>${help}</small>`:''}</label>`;
  const opt=(value,label,selected,disabled=false)=>`<option value="${esc(value)}" ${value===selected?'selected':''} ${disabled?'disabled':''}>${esc(label)}</option>`;
  const stepOrder=()=>d.caseLocked?[1,3,4,5]:[1,2,3,4,5];
  const adjacentStep=direction=>stepOrder()[Math.max(0,Math.min(stepOrder().length-1,stepOrder().indexOf(step)+direction))];
  const selectedCases=()=>d.selected.map(W.caseById).filter(Boolean);
  const blackout=()=>!!live&&live.projectId===d.project&&d.executionMode==='simulation'&&
    d.selected?.length===1&&d.selected[0]==='TC-SEN-01';
  const setupUrl=()=>P.withUIVersion('testing.html?'+new URLSearchParams({project:d.project,case:'TC-SEN-01',view:'robustness',copyDemo:record.snapshot.runId}));
  const fixedScene='本场景使用 CARLA 服务的固定模型和路线。草稿中的模型、场景参数和判定规则不参与本次仿真。';
  const canChooseMode=mode=>!d.selected.length||d.selected.every(id=>W.applicableModes(id).includes(mode));
  function toast(message){$('flowToast').textContent=message;$('flowToast').hidden=false;setTimeout(()=>$('flowToast').hidden=true,2800);}
  function fatal(message){$('main').innerHTML=`<section class="panel flow-empty"><h1>无法打开测试</h1><p>${esc(message)}</p><a href="${esc(P.hall(role))}">返回工作台</a></section>`;}
  // Use the same parameter editor, rule controls, validation and unit-plan renderer
  // for the live robustness wizard and the standalone V3 configuration.
  if(window.RegGaugeLive&&!T.localDemo&&query.get('view')==='robustness'){
    role=RegGaugeLive.role;
    void RegGaugeImageRobustness.mount(RegGaugeLive, (state,hooks)=>{
      d=state;
      livePlan=hooks;
      const dialog=$('flowDialog');
      document.addEventListener('click',async event=>{
        if(!hooks.active())return;
        const button=event.target.closest('button');
        if(!button||button.matches(':disabled'))return;
        const inEditor=planDialogOpen&&dialog.contains(button);
        if(!button.closest('#simParameters, #simPlan')&&!inEditor)return;
        event.preventDefault();
        if(inEditor&&button.hasAttribute('data-dialog-close')){dialog.close();return;}
        if(isPlanAction(button))await handlePlanAction(button);
      });
      dialog.addEventListener('change',event=>{
        if(planDialogOpen&&editing&&!readonly())changeEditorField(event.target);
      });
      dialog.addEventListener('submit',event=>{
        if(planDialogOpen&&event.target.id==='caseParameterForm'){
          event.preventDefault();
          $('saveCaseParameters')?.click();
        }
      });
      dialog.addEventListener('close',()=>{
        if(!planDialogOpen||dialog.open)return;
        planDialogOpen=false;editing=null;dialogAction=null;
        if(opener?.isConnected)opener.focus({preventScroll:true});
        else $('simParameters')?.querySelector('[data-edit-case]')?.focus({preventScroll:true});
      });
      return { parameters:stepFour, plan:stepFive, blackout, prepareBlackout, launchBlackout };
    });
    return;
  }
  try {
    P.read();T.seed();
    if(query.has('run')){
      record=T.getRun(query.get('run'));if(!record||record.snapshot.workflow!==W.FLOW)throw Error('此运行不在当前浏览器中，或不是数据集／仿真流程的运行。');
      if(T.localDemo)role=RegGaugeLive.role;
      d=W.clone(record.snapshot.workflowDraft);d.submitted=record.snapshot;screen=query.get('view')==='config'?'config':['results','review'].includes(query.get('view'))?'results':query.get('view')==='diagnosis'?'diagnosis':query.get('view')==='run'?'run':defaultRunView();lastDetailView=lastDetailView||(screen==='config'?defaultRunView():screen);
      if(screen==='config')step=Math.max(1,Math.min(5,Number(query.get('step'))||5));
    } else if(query.has('task')){
      const task=T.getTask(query.get('task'));if(!task||task.draft.workflow!==W.FLOW)throw Error('测试配置不存在，请从工作台选择正确的配置。');
      d=W.clone(task.draft);step=Math.max(1,Math.min(5,Number(query.get('step'))||task.step||1));
      // Server drafts cannot store caseLocked; project-case executions are remembered in this browser.
      if(live&&!d.caseLocked&&d.selected?.length===1){try{if(JSON.parse(localStorage.getItem('guiheng.caseLockedDrafts')||'[]').includes(query.get('task')))Object.assign(d,{caseLocked:true,entry:'project-case-execution'});}catch{}}
      // Gateway drafts store null or partial dataset/simulation objects; fill the wizard defaults so rendering never reads null.
      if(live){const base=W.fresh(d.project,d.executionMode,d.selected?.[0]);for(const key of ['dataset','simulation'])d[key]={...base[key],...(d[key]||{})};
        d.ood=d.ood||base.ood;d.caseConfigs=d.caseConfigs||{};d.levels=d.levels||base.levels;d.reporting=d.reporting||base.reporting;}
      if(d.submitted){record=T.getRun(d.submitted.runId);if(!record)throw Error('此配置的运行记录不存在，无法查看冻结配置。');d=W.clone(record.snapshot.workflowDraft);d.submitted=record.snapshot;}
    } else {
      const params=new URLSearchParams({view:'cases',role});for(const key of ['project','case','modelVersion','adaptation'])if(query.has(key))params.set(key,query.get(key));if(query.has('case'))params.set('action','execute');
      location.replace(P.withUIVersion('projects.html?'+params));return;
    }
    if(d.caseLocked&&step===2)step=3;
    if(!P.get(d.project))throw Error('关联项目已删除，无法继续此配置。');
  }catch(e){fatal(e.message);return;}
  function mark(input=false){dirty=true;d.preflight=false;if(input){d.dataset.check=null;d.simulation.check=null;}issues=[];livePlan?.changed();}
  // Live drafts of cases without a dedicated server flow persist only fields the gateway draft accepts;
  // the other wizard inputs stay on this page. Saves are queued so revisions stay in order.
  let liveSaving=Promise.resolve();
  const liveSimulationKeys=['environment','map','scene','weather','control','duration','fixedDelta','sensorHz'];
  function persistLive(notify){
    const patch={name:d.name,executionMode:d.executionMode,step};
    if(d.model&&d.adapter)Object.assign(patch,{model:d.model,adapter:d.adapter});
    const sim=d.simulation||{};
    if(d.executionMode==='simulation'&&typeof sim.control==='string'&&sim.control)
      patch.simulation=Object.fromEntries(liveSimulationKeys.filter(key=>sim[key]!=null&&sim[key]!=='').map(key=>[key,sim[key]]));
    liveSaving=liveSaving.then(async()=>{
      try{const saved=await live.api.saveDraft(d.taskId,{expectedRevision:d.revision,...patch});d.revision=saved.revision;if(notify)toast('草稿已保存到服务器');}
      catch(e){issues=[{step,message:'草稿保存失败：'+(e?.message||e)}];render();}
    });
  }
  function save(notify=true){
    if(readonly())return false;
    if(live&&!T.localDemo){persistLive(notify);dirty=false;history.replaceState(null,'',W.url({task:d.taskId,step,role}));return true;}
    try{W.save(d,step);dirty=false;history.replaceState(null,'',W.url({task:d.taskId,step,role}));if(notify)toast('草稿已保存，可从工作台继续');return true;}
    catch(e){issues=[{step,message:'草稿保存失败：'+e.message}];render();return false;}
  }
  function modal(title,body,footer,action){
    if(livePlan)planDialogOpen=true;
    if(!$('flowDialog').open)opener=document.activeElement;
    $('flowDialogTitle').textContent=title;$('flowDialogBody').innerHTML=body;$('flowDialogFooter').innerHTML=footer||'<button data-dialog-close>关闭</button>';dialogAction=action||null;
    if(!$('flowDialog').open)$('flowDialog').showModal();
    $('flowDialogBody').scrollTop=0;$('flowDialog').querySelector('input:not([type=file]),select,button')?.focus({preventScroll:true});
  }
  function confirm(title,body,label,action){modal(title,body,`<button data-dialog-close>取消</button><button id="dialogConfirm" class="primary">${label}</button>`,action);}
  function leave(url){
    if(!dirty||readonly()){location.href=url;return;}
    modal('保存当前测试草稿？','<p>当前还有未保存的修改。保存后可从工作台继续。</p><p id="leaveSaveError" role="alert"></p>','<button id="discardFlow">放弃本次修改</button><button data-dialog-close>继续编辑</button><button id="saveFlowLeave" class="primary">保存并离开</button>',()=>location.href=url);
  }
  function errorPanel(){
    if(issues.length&&step===3&&d.executionMode==='dataset'){const missing=!W.asset(d);return `<div id="flowErrors" class="dataset-validation" role="alert" tabindex="-1"><div><span class="dataset-notice-icon" aria-hidden="true">!</span><div><strong>${missing?'请先选择数据集，再继续配置':'输入准备尚未完成'}</strong><p>${missing?'登记或选择一个数据版本后，再确认样本、标注和类别映射。':`还有 ${issues.length} 项需要处理；可在下方检查表中查看原因并定位。`}</p></div></div><details><summary>查看待处理项（${issues.length}）</summary><ul>${issues.map(e=>`<li><button data-error-step="${e.step}">${esc(e.message)}</button></li>`).join('')}</ul></details></div>`;}
    return issues.length?`<div id="flowErrors" class="flow-errors" role="alert" tabindex="-1"><strong>请先处理以下内容</strong><ul>${issues.map(e=>`<li><button data-error-step="${e.step}">${esc(e.message)}</button></li>`).join('')}</ul></div>`:'';}
  function draftContext(){
    if(live&&!T.localDemo)return '';
    const latest=T.read().tasks.flatMap(t=>t.runs).filter(r=>r.snapshot.projectId===d.project&&r.snapshot.cases.some(c=>d.selected.includes(c.id))).sort((a,b)=>b.snapshot.createdAt.localeCompare(a.snapshot.createdAt))[0];
    return `<div class="flow-notice flow-record-context" data-draft-context="${esc(d.taskId)}"><strong>当前是未提交的执行草稿</strong><span>草稿编号：${esc(d.taskId)}。可在此调整数据、标注与参数，启动前不会覆盖当前结果。</span>${latest?`<span>当前运行 ${esc(latest.snapshot.runId)}：${esc(RegGaugeProjectOverview.caseResult(latest,d.selected.find(id=>latest.snapshot.cases.some(c=>c.id===id))).execution)}。启动后创建独立运行，原结果、复核和报告继续保留。</span><a data-leave href="${esc(W.url({run:latest.snapshot.runId,view:'config',step:3,role}))}">查看当前运行的数据与配置 ↗</a>`:''}</div>`;
  }
  function executionStatus(){
    const state=record.runtime.run,label={RUNNING:'运行中',PAUSED:'已暂停',SUCCEEDED:'已完成',TERMINATED:'已终止'}[state]||'待执行';
    return pill(label,state==='SUCCEEDED'?'green':state==='TERMINATED'?'amber':'blue');
  }
  function runInformation(){
    const s=record.snapshot;
    return `<details class="execution-info" id="executionInfo"><summary id="executionInfoToggle">运行信息 <span aria-hidden="true">⌄</span></summary><div class="execution-info-panel"><h2>本次运行信息</h2><dl><div><dt>模型版本</dt><dd>${esc(s.modelName)} ${esc(s.modelLabel)}</dd></div><div><dt>${d.executionMode==='dataset'?'数据集 / 版本':'仿真场景'}</dt><dd>${esc(s.data.name)}${s.data.version?' / '+esc(s.data.version):''}</dd></div></dl><p>交互演示 · 指标与媒体均为示例</p></div></details>`;
  }
  function header(){
    const removedCases=record?.snapshot.cases.some(c=>P.get(d.project)?.removedCaseIds?.includes(c.id));
    if(record&&d.submitted)return `<div class="flow-execution-toolbar" role="group" aria-label="执行页面导航与操作"><div class="execution-heading"><a class="flow-back-button" data-leave href="${esc(P.cases(d.project,role))}"><span aria-hidden="true">←</span> 返回项目用例</a><div class="execution-title"><div class="execution-title-line"><h1>${esc(runTitle(record.snapshot))}</h1>${screen!=='config'?executionStatus():''}</div><div class="execution-meta"><span>${esc(record.snapshot.runId)}</span><span>${record.snapshot.configuration?`配置 V${record.snapshot.configuration.version}`:'历史配置（版本未登记）'}</span><span>${esc(record.snapshot.projectName)}</span><span>${screen==='config'?'配置快照 · 只读':'执行详情 · 交互演示'}</span></div></div></div><div class="flow-header-actions"><a class="button-link" href="${esc(W.historyURL(d.project,record.snapshot.cases.length===1?record.snapshot.cases[0].id:'',role,record.snapshot.runId))}">历史运行 / 结果对比</a>${screen!=='config'?runInformation():''}${screen==='config'?`<button data-show-run="${lastDetailView||defaultRunView()}">返回${viewLabel(lastDetailView||defaultRunView())}</button>`:'<button data-show-config>查看配置快照</button>'}<button data-copy-run ${role==='viewer'||removedCases||!['SUCCEEDED','TERMINATED'].includes(record.runtime.run)?'disabled':''}>修改配置</button><button data-rerun class="primary" ${role==='viewer'||removedCases||!['SUCCEEDED','TERMINATED'].includes(record.runtime.run)?'disabled':''} title="${blackout()?'返回用例配置，保留原演示记录':'复用原配置创建独立运行，保留历史结果与报告'}">${blackout()?'重新配置仿真':'再次执行'}</button></div></div>
    ${role==='viewer'?'<div class="flow-notice">当前为只读查看者，可查阅配置和结果，不能修改或启动测试。</div>':''}`;
    return `<div class="flow-config-header"><a class="flow-back-button" data-leave href="${esc(P.cases(d.project,role))}"><span aria-hidden="true">←</span> 返回项目用例</a><div class="flow-config-title"><h1>${esc(d.name||'新建测试')}</h1><div class="flow-config-meta"><span>${esc(P.name(d.project))}</span><span>${d.caseLocked?esc(d.selected[0]):`已选 ${d.selected.length} 条用例`}</span>${pill(blackout()?'CARLA 固定场景':'交互演示','neutral')}${d.origin?pill('来源复测','blue'):''}</div></div><button id="saveDraft" ${disabled()}>保存草稿</button></div>
    ${draftContext()}${role==='viewer'?'<div class="flow-notice">当前为只读查看者，可查阅配置和结果，不能修改或启动测试。</div>':''}`;
  }

  function stepOne(){
    const available=W.modelChoices(d.project),b=W.modelBinding(d);
    const modes=[
      ['dataset','数据集测试','固定样本 · 可重复评测','绑定数据版本与标注，配置样本范围和扰动，对比指标与失败样本。','48 条用例支持','▤'],
      ['simulation','仿真测试','动态场景 · 时序交互','绑定 CARLA 场景、传感器与运行条件；按模型能力选择感知或闭环测试。','30 条用例支持','⌘'],
    ];
    return `<div class="flow-section-heading"><h2>本次用例执行方式</h2><p>此处修改仅应用于当前执行配置。</p></div>
    <div class="flow-mode-grid" role="group" aria-label="测试方式">${modes.map(([id,title,kicker,desc,count,icon])=>{
      const selected=d.executionMode===id;
      const applicable=canChooseMode(id);
      const detail=applicable?desc:`当前用例不适用${title}。`;
      return `<button class="flow-mode-card ${selected?'selected':''}" data-mode="${id}" ${applicable?'':'disabled'} aria-pressed="${selected}"><span class="flow-mode-icon" aria-hidden="true">${icon}</span><span class="flow-mode-check" aria-hidden="true">✓</span><strong>${title}</strong><span class="flow-mode-kicker">${kicker}</span><p>${detail}</p><span class="flow-mode-count">${d.caseLocked&&applicable?'本用例适用':count} <span>${!applicable?'不适用':selected?'本次已选':'选择此方式'}</span></span></button>`;
    }).join('')}</div>
    <div class="flow-form-grid">
      ${d.caseLocked?`<div class="flow-field"><span>所属项目</span><strong>${esc(P.name(d.project))}</strong><small>本次执行属于当前项目</small></div>`:field('所属项目',`<select id="flowProject">${P.read().projects.map(p=>opt(p.id,p.name,d.project)).join('')}</select>`,'项目变更后重新选择模型与数据')}
      ${field('测试名称 <em>*</em>',`<input id="flowName" required maxlength="80" value="${esc(d.name)}" placeholder="例如：道路检测模型 · 夜间数据回归">`)}
    </div><div class="flow-subsection"><div class="flow-section-heading"><h2>被测模型与契约</h2><a data-leave href="${esc(P.models(d.project,role))}">管理模型与契约 ↗</a></div>
    ${available.length?`<div class="flow-model-list">${available.map(m=>`<label class="flow-model-option ${d.model===m.modelVersion&&d.adapter===m.adapter?'selected':''}"><input type="radio" name="modelBinding" value="${esc(m.modelVersion)}" data-model="${esc(m.modelVersion)}" data-adapter="${esc(m.adapter)}" ${d.model===m.modelVersion&&d.adapter===m.adapter?'checked':''} ${!m.ready?'disabled':''}><span><strong>${esc(m.modelName)} <b>${esc(m.modelLabel)}</b></strong><small>${esc(m.adapter)} · 2D 目标检测 · ${esc(m.reason)}</small></span>${pill(m.status,m.ready?'green':'amber')}</label>`).join('')}</div>`:'<div class="flow-empty"><h3>项目还没有可选模型</h3><p>先登记模型并完成契约检查，再返回选择测试方式。</p><a data-leave href="'+esc(P.models(d.project,role))+'">前往登记模型</a></div>'}
    ${b?.ready?`<div class="flow-inline-info">已绑定 ${esc(b.modelLabel)} / ${esc(b.adapter)}。下一步会检查用例与这个契约的匹配关系。</div>`:''}</div>`;
  }
  function caseRows(){return D.catalog.filter(c=>(!d.executionMode||W.applicableModes(c.id).includes(d.executionMode))&&(!caseSearch||[c.id,c.name,c.template].join(' ').toLowerCase().includes(caseSearch.toLowerCase()))&&(caseTemplate==='all'||c.template===caseTemplate)&&(!onlyAvailable||!W.compatibility(c,d)));}
  function casesTable(){
    const rows=caseRows();return rows.length?`<div class="flow-table-scroll flow-case-scroll" tabindex="0" role="region" aria-label="选择测试用例"><table class="flow-table"><thead><tr><th class="flow-check-col">选用</th><th>测试用例</th><th>参数模板</th><th>匹配情况</th><th>参数</th></tr></thead><tbody>${rows.map(c=>{const reason=W.compatibility(c,d);return `<tr><td><input type="checkbox" data-case-select="${c.id}" aria-label="选择 ${esc(c.name)}" ${d.selected.includes(c.id)?'checked':''} ${reason?'disabled':''}></td><td><strong>${esc(c.name)}</strong><small>${c.id} · ${c.modes.map(m=>m==='dataset'?'数据集':'仿真').join(' / ')}</small></td><td>${esc(c.template)}<small>用户 ${c.userCount} 项 · 平台 ${c.platformCount} 项</small></td><td>${reason?pill('暂不可选','neutral'):pill('样例契约匹配','green')}<small>${esc(reason||'进入下一步后仍需检查输入与参数')}</small></td><td><button class="flow-link" data-case-source="${c.id}">查看要求</button></td></tr>`;}).join('')}</tbody></table></div>`:'<div class="flow-empty"><h3>没有匹配用例</h3><button id="clearCaseFilters">清除筛选</button></div>';
  }
  function stepTwo(){return `<div class="flow-section-heading"><div><h2>选择本次测试用例</h2><p>按${W.modeLabel(d.executionMode)}筛选；参数模板决定后续需要配置的字段。</p></div>${pill('已选 '+d.selected.length+' 条','blue')}</div><div class="flow-toolbar"><label><span class="sr-only">搜索测试用例</span><input id="flowCaseSearch" type="search" value="${esc(caseSearch)}" placeholder="搜索用例名称或编号"></label><label><span class="sr-only">筛选参数模板</span><select id="flowCaseTemplate">${opt('all','全部参数模板',caseTemplate)}${D.templates.map(t=>opt(t.name,t.name,caseTemplate)).join('')}</select></label><label class="flow-check-label"><input id="onlyAvailable" type="checkbox" ${onlyAvailable?'checked':''}>只看可选用例</label><button id="selectTypical">选择典型用例</button></div><div id="flowCaseTable">${casesTable()}</div><div class="flow-chips">${selectedCases().map(c=>`<span>${esc(c.name)}<button data-remove-case="${c.id}" aria-label="移除 ${esc(c.name)}">×</button></span>`).join('')||'<p>尚未选择用例。可先选择典型用例体验完整流程。</p>'}</div>`;}
  function modelContractSummary(){const b=W.modelBinding(d),c=b?.config;if(!b?.ready||!c)return '<div class="flow-inline-info">模型契约尚未就绪；输入预处理将在绑定具体模型版本后继承。</div>';return `<section class="flow-inherited-config"><div class="flow-section-heading"><div><h2>从模型契约继承 · 只读</h2><p>输入尺寸、颜色空间和预处理由模型接入统一维护。</p></div>${pill(b.adapter+' · '+b.modelLabel,'blue')}</div><dl><div><dt>输入</dt><dd>${esc(c.inputName)} · ${esc(c.shape)} · ${esc(c.layout)} / ${esc(c.color)}</dd></div><div><dt>预处理</dt><dd>${c.preprocess==='model'?'模型内部':'平台适配'} · ${esc(c.resize)} · 归一化 ${esc(c.normalization)}</dd></div><div><dt>契约来源</dt><dd>${esc(b.modelName)} ${esc(b.modelLabel)} · ${esc(b.adapter)}</dd></div></dl><a data-leave href="${esc(P.models(d.project,role))}">查看或修订模型契约 ↗</a></section>`;}
  function oodScopeView(){
    if(!d.selected.some(id=>id.startsWith('TC-OOD')))return '';
    W.ensureDraft(d);
    const a=W.asset(d),rows=W.datasetRows(d),b=W.modelBinding(d),c=b?.config||{},cap=c.oodOutput||'none';
    const output=cap==='score'?`未知分数字段 ${esc(c.oodScoreField)} · ${c.oodScoreDirection==='lower'?'低分表示异常':'高分表示异常'}`:cap==='reject'?`拒识输出字段 ${esc(c.rejectField)}`:'未声明未知分数或拒识输出';
    if(!a)return '<section class="flow-subsection ood-scope-panel"><h2>OOD 评价范围</h2><p>先选择本次测试数据，再选择参照依据。这里记录的是“相对于什么范围”的候选 OOD，不要求用户猜测模型训练数据。</p></section>';
    const statuses=d.ood.sampleStatus||{},type=d.ood.referenceType,reference=W.oodReferenceDetails(d),referenceAssets=W.assets(d.project).filter(x=>x.id!==a.id&&x.modality===a.modality&&x.taskType===a.taskType),contractClasses=Object.entries(c.mapping||{}).filter(([,name])=>String(name||'').trim()&&name!=='ignore').map(([id,name])=>`${id} → ${name}`).join('、');
    const assessmentOptions=[
      ['impact',type==='training-unknown'?'评价候选数据上的任务表现（不作 OOD 结论）':'评价超出参照范围样本的任务表现',false],
      ['recognition','评价模型未知分数 / 拒识能力',cap==='none'||type==='training-unknown'],
      ['fallback','评价拒识后的回退流程',cap!=='reject'||c.fallbackInterface!=='available'||type==='training-unknown']
    ].map(([value,label,disabled])=>opt(value,label,d.ood.assessment,disabled)).join('');
    const pageSize=20,pageCount=Math.max(1,Math.ceil(rows.length/pageSize));oodPage=Math.min(oodPage,pageCount-1);const pageRows=rows.slice(oodPage*pageSize,(oodPage+1)*pageSize),pageStart=rows.length?oodPage*pageSize+1:0,pageEnd=Math.min((oodPage+1)*pageSize,rows.length);
    const sampleRows=pageRows.map(sample=>`<tr><td class="flow-mono">${esc(sample.id)}</td><td>${esc(sample.scene||'未登记')}</td><td>${type==='training-unknown'?pill('待确认候选','amber'):`<select data-ood-sample-status="${esc(sample.id)}" aria-label="${esc(sample.id)} 相对于参照范围的归类">${opt('candidate','待确认候选',statuses[sample.id]||'candidate')}${opt('outside-reference','超出所选参照范围',statuses[sample.id]||'candidate')}${opt('in-reference','属于参照范围',statuses[sample.id]||'candidate')}</select>`}</td></tr>`).join('');
    const referenceControls=type==='output-contract'?`<div class="flow-inline-info"><strong>模型输出类别契约</strong><p>${esc(contractClasses||'当前模型契约没有可读的类别映射。')}</p><small>本次只依据已绑定模型版本的输出类别契约；类别契约不代表模型完整训练分布。</small></div>`:type==='manufacturer-declared'?`<div class="flow-form-grid">${field('车企声明的适用范围（ODD） <em>*</em>',`<textarea id="oodReferenceDescription" rows="3" placeholder="填写声明中的道路、天气、昼夜或区域范围">${esc(d.ood.referenceDescription)}</textarea>`,'只填写已有声明；没有声明时可选择“训练分布未知”。')}${field('声明来源 / 版本 <em>*</em>',`<input id="oodReferenceEvidence" value="${esc(d.ood.referenceEvidence)}" placeholder="文件名、版本或条款编号">`)}</div>`:type==='project-reference'?`<div class="flow-form-grid">${field('参考数据集 / 版本 <em>*</em>',`<select id="oodReferenceDataset">${opt('','请选择其他数据版本',d.ood.referenceDatasetId)}${referenceAssets.map(x=>opt(x.id,`${x.name} / ${x.version} · ${x.samples.length} 条`,d.ood.referenceDatasetId)).join('')}</select>`,'必须选择与本次 OOD 测试数据不同的项目数据版本。')}${reference.referenceDataset?`<div class="flow-inline-info"><strong>参考版本</strong><p>${esc(reference.description)}</p><small>${esc(reference.evidence)}</small></div>`:referenceAssets.length?'':'<p class="flow-help">项目中没有可用的其他同模态 / 同任务数据版本；请先登记参考版本，或选择其他依据类型。</p>'}</div>`:`<div class="flow-inline-info"><strong>训练分布未知</strong><p>不要求填写未知的训练类别或场景。本次数据仅作为候选输入评估任务表现；系统不会将它们判为训练分布外样本，也不能评价未知类召回或拒识效果。</p>${d.ood.legacyScopeNote?`<small>旧版范围记录（未注明依据类型，未作为参照范围）：${esc(d.ood.legacyScopeNote)}</small>`:''}</div>`;
    return `<section class="flow-subsection ood-scope-panel" id="oodScope" tabindex="-1">
      <div class="flow-section-heading"><div><h2>OOD 评价范围</h2><p>先选择“相对于什么范围”识别候选样本；此选择不等于已知模型训练分布边界。</p></div>${pill('参照范围需留痕','amber')}</div>
      <div class="flow-form-grid">${field('参照依据类型',`<select id="oodReferenceType">${opt('output-contract','模型输出类别契约',type)}${opt('manufacturer-declared','车企声明的适用范围（ODD）',type)}${opt('project-reference','本项目参考数据分布',type)}${opt('training-unknown','训练分布未知',type)}</select>`,'没有训练数据或场景范围资料时，选择“训练分布未知”，无需猜测。')}${field('本次评价内容',`<select id="oodAssessment">${assessmentOptions}</select>`,'模型没有未知分数或拒识输出时，仅能评价任务表现。')}</div>
      ${referenceControls}
      ${type==='training-unknown'?`<label class="flow-check-label"><input id="oodTrainingUnknownAcknowledged" type="checkbox" ${d.ood.trainingUnknownAcknowledged?'checked':''}>我确认训练分布未知；报告只记录候选输入结果，不认定为训练分布外</label>`:`<label class="flow-check-label"><input id="oodScopeAcknowledged" type="checkbox" ${d.ood.scopeAcknowledged?'checked':''}>我确认本次样本只相对于“${esc(reference.label)}”进行范围归类；这不证明模型训练分布边界</label>`}
      <div class="flow-inline-info">模型输出能力：${output}。${type==='training-unknown'?'当前评价分支仅开放候选数据上的任务表现。':'“超出所选参照范围”仅代表与上述依据不一致；如需声称超出训练分布，还需训练分布证据。'}</div>
      ${RegGaugeOodConfiguration.render(d)}
      <p class="flow-help">所选参照：${esc(reference.label)} · ${esc(reference.description)}。训练分布状态：${type==='training-unknown'?'未知': '未由此参照核实'}。</p>
    </section>`;
  }
  let mappingAssetId='';
  const currentMappingAsset=()=>W.mappingAssets(d).find(a=>a.id===mappingAssetId)||W.asset(d);
  const currentMappingConfig=()=>W.mappingConfig(d,currentMappingAsset()?.id||d.dataset.id);
  function classMappingTable(a){
    const config=W.mappingConfig(d,a.id),modelCategories=new Set(Object.values(W.modelBinding(d)?.config?.mapping||{}).filter(value=>value&&value!=='ignore'));
    return `<div class="flow-table-scroll" tabindex="0" role="region" aria-label="数据真值类别映射到平台统一类别"><table class="flow-table dataset-mapping-table"><thead><tr><th scope="col">数据集类别 ID</th><th scope="col">数据真值类别</th><th scope="col">平台统一类别 / 特殊处理</th></tr></thead><tbody>${a.classes.map(c=>{
      const target=config.mapping?.[c.id]||'',special=target===W.SPECIAL_MAPPING,modelSupports=modelCategories.has(target),policyRows=selectedCases().filter(testCase=>a.id===d.dataset.id||testCase.id.startsWith('TC-OOD')).map(testCase=>{
        const policy=config.specialHandling?.[c.id]?.[testCase.id]||{},unknownAllowed=testCase.id.startsWith('TC-OOD');
        return `<div class="dataset-category-policy"><strong>${esc(testCase.name)} <small>${esc(testCase.id)}</small></strong><label><span class="sr-only">${esc(c.name)} 在 ${esc(testCase.name)} 中的处理</span><select data-policy-mode="${esc(c.id)}" data-policy-case="${esc(testCase.id)}" aria-label="${esc(c.name)} 在 ${esc(testCase.name)} 中的处理方式">${opt('','请选择处理方式',policy.mode)}${unknownAllowed?opt('unknown','作为未知类标签（OOD 用例）',policy.mode):''}${opt('ignore','按评价协议忽略',policy.mode)}${opt('block','阻止该用例执行',policy.mode)}</select></label>${policy.mode==='ignore'?`<label><span class="sr-only">${esc(c.name)} 在 ${esc(testCase.name)} 中的忽略依据</span><input type="text" data-policy-protocol="${esc(c.id)}" data-policy-case="${esc(testCase.id)}" value="${esc(policy.protocol||'')}" placeholder="协议名称 / 条款 / 版本" aria-label="${esc(c.name)} 在 ${esc(testCase.name)} 中的忽略依据"></label>`:''}</div>`;
      }).join('');
      const mappingRow=`<tr><td class="flow-mono">${esc(c.id)}</td><td>${esc(c.name)}</td><td><select data-class-map="${esc(c.id)}" aria-label="${esc(c.name)} 映射到平台统一类别">${opt('','请选择',target)}${W.categoryDictionary.map(category=>opt(category.id,category.label,target)).join('')}${opt(W.SPECIAL_MAPPING,'无法映射，按用例处理',target)}</select>${W.categoryDictionary.some(category=>category.id===target)&&!modelSupports?'<small class="dataset-mapping-warning">模型契约没有该统一类别的输出映射，请改为逐用例处理。</small>':''}</td></tr>`;
      const policyRow=special?`<tr class="dataset-policy-row"><td></td><td colspan="2"><div class="dataset-category-policy-list">${policyRows||'<p class="flow-help">先选择测试用例，再配置此类别的处理方式。</p>'}</div><p class="flow-help">${selectedCases().some(testCase=>testCase.id.startsWith('TC-OOD'))?'“未知类”是本条 OOD 用例的标注语义，不代表已确认超出模型训练分布。忽略需引用协议；选择“阻止执行”会使输入检查失败。':'忽略需引用评价协议（名称 / 条款 / 版本）；选择“阻止执行”会使输入检查失败。'}</p></td></tr>`:'';
      return mappingRow+policyRow;
    }).join('')}</tbody></table></div>`;
  }
  function datasetView(){
    const list=W.assets(d.project),a=W.asset(d),rows=W.datasetRows(d),check=d.dataset.check;
    return `<section id="datasetSelection" class="dataset-selection" tabindex="-1"><div class="flow-section-heading"><div><h2>选择数据集版本</h2><p>固定数据与标注版本，让基准与扰动测试使用同一批样本。</p></div>${list.length?'<button id="registerDataset">＋ 登记新数据</button>':''}</div>
    <div class="dataset-input-requirement"><span>本次所需输入</span><strong>图像 · 目标检测</strong><span>样本与标注配对；模型输出与真值分别映射到统一类别</span></div>${modelContractSummary()}
    ${list.length?`<div class="flow-table-scroll dataset-library" tabindex="0" role="region" aria-label="项目数据集版本"><table class="flow-table"><thead><tr><th scope="col">数据集 / 版本</th><th scope="col">输入 / 标注格式</th><th scope="col">样本与配对</th><th scope="col">选择状态</th></tr></thead><tbody>${list.map(x=>{const selected=d.dataset.id===x.id,paired=x.samples.filter(s=>s.annotation).length;return `<tr class="${selected?'selected':''}"><td><button class="flow-asset ${selected?'selected':''}" data-asset="${esc(x.id)}" aria-pressed="${selected}" aria-label="选择 ${esc(x.name)} ${esc(x.version)}"><strong>${esc(x.name)}</strong><small>${esc(x.version)} · ${esc(x.origin)}</small>${selected?'':'<span class="dataset-select-hint">选择此版本 →</span>'}</button></td><td>${x.modality==='image'?'图像':'点云'}<small>${esc(x.format||'样本清单')}</small></td><td>${x.samples.length} 条样本<small>${paired} 条已配对${paired<x.samples.length?` · ${x.samples.length-paired} 条缺标注`:''}</small></td><td>${selected?pill('✓ 已选择','blue'):x.modality!=='image'?pill('模态不匹配','amber'):'<span class="dataset-muted">未选择</span>'}</td></tr>`;}).join('')}</tbody></table></div>`:`<div class="dataset-empty"><div class="dataset-empty-main"><span class="dataset-empty-icon" aria-hidden="true"><svg viewBox="0 0 40 40" fill="none"><rect x="7" y="9" width="26" height="24" rx="4" stroke="currentColor" stroke-width="1.7"/><path d="M13 9V6h14v3M7 18h26M15 25h10" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg></span><div><h3>为本次测试登记第一个数据集</h3><p>此项目尚未登记数据集。准备样本清单后即可选择版本和测试范围。</p><div class="dataset-empty-actions"><button id="registerDataset" class="primary">＋ 登记数据集</button><button data-download-manifest>下载清单模板 ↓</button></div><small>支持 JSON 清单，最大 2 MB；此处登记文件位置，不上传图像文件。</small></div></div><dl class="dataset-manifest-fields"><div><dt>数据身份</dt><dd>名称、版本、输入模态</dd></div><div><dt>样本索引</dt><dd>样本 ID、文件位置、标注位置</dd></div><div><dt>评价信息</dt><dd>类别字典、数据划分、场景</dd></div></dl></div>`}</section>
    ${a?`<section id="sampleRange" class="flow-subsection dataset-subsection" tabindex="-1"><div class="flow-section-heading"><div><h2>样本范围与标注</h2><p>主数据范围保留标注配对与排除记录。OOD 识别的测试分母以下方正常 / OOD 角色清单为准，校准单列。</p></div>${pill(rows.length+(d.ood?.assessment==='recognition'?' 条主数据清单':' 条纳入测试'))}</div><div class="flow-form-grid">
    ${field('数据划分',`<select id="dataSplit">${opt('all','全部划分',d.dataset.split)}${[...new Set(a.samples.map(s=>s.split))].map(s=>opt(s,s,d.dataset.split)).join('')}</select>`)}
    ${field('样本范围',`<select id="dataScope">${opt('all','当前划分的全部样本',d.dataset.scope)}${opt('range','指定序号范围',d.dataset.scope)}${opt('valid','仅完整配对样本',d.dataset.scope)}</select>`)}
    ${d.dataset.scope==='range'?field('起始序号',`<input id="dataStart" type="number" min="1" max="${a.samples.length}" value="${d.dataset.start}">`)+field('结束序号',`<input id="dataEnd" type="number" min="1" max="${a.samples.length}" value="${d.dataset.end}">`):''}
    ${d.dataset.scope==='valid'?field('排除原因 <em>*</em>',`<input id="excludeReason" required value="${esc(d.dataset.excludeReason)}" placeholder="说明本次为何排除未配对样本">`,`未配对 ID：${esc(a.samples.filter(s=>!s.annotation).map(s=>s.id).join('、')||'无')}`):''}
    </div><div id="samplePreview" class="flow-table-scroll" tabindex="0" role="region" aria-label="样本与标注配对预览"><table class="flow-table"><thead><tr><th scope="col">样本 ID</th><th scope="col">输入文件</th><th scope="col">标注清单</th><th scope="col">场景</th></tr></thead><tbody>${rows.slice(0,5).map(s=>`<tr><td class="flow-mono">${esc(s.id)}</td><td>${esc(s.file)}</td><td>${s.annotation?esc(s.annotation):pill('缺少标注','red')}</td><td>${esc(s.scene)}</td></tr>`).join('')||'<tr><td colspan="4">当前范围没有样本，请调整数据划分或序号范围。</td></tr>'}</tbody></table></div><p class="flow-help">预览前 5 条；清单校验不等同于已上传或读取实际媒体文件。</p></section>
    <section id="classMapping" class="flow-subsection dataset-subsection" tabindex="-1"><div class="flow-section-heading"><div><h2>类别映射</h2><p>模型输出标签与数据真值分别映射到平台统一类别：${W.categoryDictionary.map(category=>esc(category.label)).join('、')}。</p></div>${pill(currentMappingConfig().mappingConfirmed?'已确认此数据版本':'此数据版本待确认',currentMappingConfig().mappingConfirmed?'green':'amber')}</div><label class="flow-field"><span>核对哪个数据版本的类别</span><select id="classMappingAsset">${W.mappingAssets(d).map(asset=>opt(asset.id,asset.name+' / '+asset.version+(asset.id===d.dataset.id?' · 主数据':' · OOD 识别角色数据'),currentMappingAsset().id)).join('')}</select><small>主数据、正常对照、OOD 测试与校准用到的不同版本分别确认；相同版本共用映射，不强行把不支持类别映射成 car / person / cyclist。</small></label>${classMappingTable(currentMappingAsset())}<div class="flow-inline-info">数据类别无法映射时，按每条已选用例选择${selectedCases().some(testCase=>testCase.id.startsWith('TC-OOD'))?'“未知类（仅 OOD 用例）”':''}“按评价协议忽略”或“阻止该用例执行”。当前原型只登记处理策略，不解析标注对象，也不逐样本过滤；涉及特殊处理时只输出测试结果，不能作合格判定。</div><label class="flow-check-label flow-map-confirm"><input id="mappingConfirmed" type="checkbox" ${currentMappingConfig().mappingConfirmed?'checked':''}>已复核此数据版本的统一类别映射及逐用例处理策略</label></section>
    ${oodScopeView()}<section id="baselinePlan" class="dataset-baseline" tabindex="-1"><h3>基准配对</h3><div><strong>本次新建干净基准</strong><p>固定同一模型、数据版本与样本范围；先执行原始输入，再独立执行各扰动等级。当前演示不关联历史基准。</p></div></section>`:''}
    ${inputCheckPanel(check)}`;
  }
  function datasetCheckPanel(check){
    const a=W.asset(d),current=check?.fingerprint===W.inputFingerprint(d),items=current?check.items:W.inputChecks(d),passed=current?items.filter(x=>x.ok).length:0;
    const targets=['datasetSelection','sampleRange','samplePreview','classMapping','sampleRange','baselinePlan','oodScope','oodScope','oodScope'];
    const waiting=['选择或登记数据集后检查输入模态与版本','选择数据集后确定本次样本范围','选择数据集后检查样本 ID 和标注配对','选择数据集后确认真值与统一类别映射','确定样本范围后记录未纳入测试的样本','准备输入后检查干净基准计划','选择参照依据类型并记录未知状态','按所选依据归类样本；训练分布未知时保留候选','检查模型输出能力与本次评价分支是否匹配'];
    const status=!a?'等待选择数据集':busy?'检查中':!current?'待检查':check.ok?'检查通过':`${items.length-passed} 项待处理`;
    return `<section id="datasetChecks" class="flow-input-check dataset-checks" tabindex="-1" aria-labelledby="datasetChecksTitle"><div class="flow-section-heading"><div><h2 id="datasetChecksTitle">数据检查</h2><p id="datasetCheckHelp">${!a?'选择数据集后，检查版本、样本、标注与类别映射。':current?`已检查 ${items.length} 项 · ${passed} 项通过 · ${new Date(check.at).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})}`:'输入配置已更新，请检查当前版本后继续。'}</p></div><button id="checkInput" class="${a?'primary':''}" ${busy||!a?'disabled':''} aria-describedby="datasetCheckHelp">${busy?'检查中…':current?'重新检查':'检查当前输入'}</button></div><div class="dataset-check-summary" role="status">${pill(status,current?(check.ok?'green':'amber'):'neutral')}<span>${!a?'完成数据准备后即可检查':current&&check.ok?'可以进入下一步，配置参数与判定条件':'检查结果仅适用于当前输入配置'}</span></div>
    <div class="flow-table-scroll flow-check-results dataset-check-table" tabindex="0" role="region" aria-label="输入检查项目与结果"><table class="flow-table"><thead><tr><th scope="col">检查项目</th><th scope="col">状态</th><th scope="col">检查说明</th><th scope="col">操作</th></tr></thead><tbody>${items.map((c,i)=>`<tr class="${current&&a?(c.ok?'ok':'failed'):'pending'}"><td><strong>${esc(c.name)}</strong></td><td>${pill(!a?'待准备':!current?'待检查':c.ok?'通过':'待处理',!a||!current?'neutral':c.ok?'green':'amber')}</td><td>${esc(!a?waiting[i]:c.detail)}</td><td>${a?`<button class="flow-link" data-dataset-jump="${targets[i]}">${current&&!c.ok?'去处理':'查看配置'} ↗</button>`:'<span class="dataset-muted">—</span>'}</td></tr>`).join('')}</tbody></table></div>
    ${current&&!check.ok&&a?.samples.some(s=>!s.annotation)?'<div class="dataset-recovery"><span>存在缺少标注的样本，可补全标注或说明排除原因。</span><button id="excludeMissing">仅保留完整配对样本 →</button></div>':''}<p class="flow-help">检查样本清单与配置，不产生测试结果；实际媒体文件可读性由执行服务检查。</p></section>`;
  }
  function simulationView(){const s=d.simulation;return `<div class="flow-section-heading"><div><h2>仿真场景准备</h2><p>${blackout()?fixedScene:'沿用相同的用例与参数流程，输入来自仿真采集。'}</p></div>${pill(blackout()?'草稿预览':'CARLA 场景演示','violet')}</div><div class="flow-sim-preview"><div class="flow-road" aria-hidden="true"><i></i><i></i><i></i><span class="flow-car car-one"></span><span class="flow-car car-two"></span></div><div><strong>${esc(s.map)} · ${s.scene==='straight-perception'?'直线路段感知':'交叉口感知'}</strong><p>示意图 · 场景控制车辆，模型接收传感器输入。此原型不连接 CARLA。</p></div></div>
    <div class="flow-form-grid">
    ${field('仿真环境',`<select id="simEnvironment">${opt('CARLA-DEMO',blackout()?'CARLA 固定场景 · 草稿预览':'CARLA 演示环境 · 版本由登记记录固定',s.environment)}</select>`)}
    ${field('地图',`<select id="simMap">${['Town04','Town03'].map(v=>opt(v,v+'（示例）',s.map)).join('')}</select>`)}
    ${field('场景模板',`<select id="simScene">${opt('straight-perception','直线路段感知',s.scene)}${opt('junction-perception','交叉口感知',s.scene)}</select>`)}
    ${field('天气档位',`<select id="simWeather">${opt('clear','晴天基准',s.weather)}${opt('overcast','阴天',s.weather)}${opt('rain','雨天',s.weather)}${opt('fog','雾天',s.weather)}</select>`)}
    ${field('车辆控制方式',`<select id="simControl">${opt('scenario','场景控制车辆 · 仅评价感知',s.control)}<option value="system" disabled>被测系统控制车辆 · 当前契约缺少控制接口</option></select>`)}
    ${field('同步步长（秒）',`<select id="simDelta">${[0.05,0.1].map(v=>opt(String(v),String(v),String(s.fixedDelta))).join('')}</select>`)}
    ${field('传感器采样频率（Hz）',`<select id="simHz">${[10,20].map(v=>opt(String(v),String(v),String(s.sensorHz))).join('')}</select>`)}
    ${field('运行时长（秒）',`<input id="simDuration" type="number" min="10" max="600" value="${s.duration}">`,'示例约束 10～600 秒；按时长结束并重置场景')}
    </div>${modelContractSummary()}<div class="flow-inline-info">传感器方案：前向 RGB 相机＋场景真值。分辨率、位姿与帧配对由场景模板固定，输入按已选模型契约转换。</div>${inputCheckPanel(s.check)}`;}
  function inputCheckPanel(check){
    if(d.executionMode==='dataset')return datasetCheckPanel(check);
    const current=check?.fingerprint===W.inputFingerprint(d);
    return `<div class="flow-input-check"><div class="flow-section-heading"><div><h2>${d.executionMode==='dataset'?'数据检查':'场景配置检查'}</h2><p>${current?'当前检查绑定本次配置。':'输入或配置更改后需要重新检查。'}</p></div><button id="checkInput" class="primary" ${busy?'disabled':''}>${busy?'检查中…':current?'重新检查':'检查当前输入'}</button></div>${current?`<div class="flow-check-results" role="status">${check.items.map(c=>`<div class="${c.ok?'ok':'failed'}"><b aria-hidden="true">${c.ok?'✓':'!'}</b><div><strong>${c.ok?'通过':'待处理'} · ${esc(c.name)}</strong><p>${esc(c.detail)}</p></div></div>`).join('')}</div>${!check.ok&&d.executionMode==='dataset'&&W.asset(d)?.samples.some(s=>!s.annotation)?'<button id="excludeMissing">仅保留完整配对样本并填写原因 →</button>':''}`:'<p class="flow-help">检查范围：版本、样本范围、标注配对、类别映射及运行条件。不会产生测试结果。</p>'}</div>`;
  }
  function metricDecisionSummary(c,cfg){const defs=W.metricOptions(d,c),selected=cfg.selectedMetrics?.length?cfg.selectedMetrics:[defs[0]?.id],items=selected.map(id=>{const m=defs.find(x=>x.id===id);if(!m)return '';return cfg.decisionMode==='approved'?`${m.name} ${m.direction==='min'?'≥':'≤'} ${cfg.thresholds?.[id]??'待填'} ${m.unit}`:`${m.name}（仅结果）`;}).filter(Boolean);return items.length?items.join('；'):'尚未选择指标';}
  function stepFour(){
    return `<div class="flow-section-heading"><div><h2>确认用例参数与判定</h2><p>指标由模型任务、具体用例和评价分支共同确定；可选择多项。每项显示单位和比较方向，没有已批准依据时只输出测试结果。</p></div>${pill('默认仅出结果 · 不作通过判定','amber')}</div>
    <div class="flow-form-grid">${field('重复次数',`<select id="flowRepeat">${[1,3,5].map(v=>opt(String(v),v+' 次',String(d.repeat))).join('')}</select>`)}${field('主随机种子',`<input id="flowSeed" type="number" min="0" max="2147483647" value="${esc(d.seed)}">`,'平台按用例、等级和轮次派生子种子；不再为单条用例单独填写种子。')}</div>
    <div class="flow-inline-info">参数模板来源版本：知识库快照 ${esc(D.snapshotVersion)}。扰动等级和参数覆盖在各自用例内配置，避免一个全局等级套用所有方法。</div>
    <div class="flow-section-heading flow-parameter-heading"><h2>逐条参数</h2><button id="manageDecisionRules">项目判定规则</button><button id="applyExample">填入可用的演示模板值</button></div>
    <div class="flow-param-cards">${selectedCases().map(c=>{const cfg=d.caseConfigs[c.id]||W.defaults(c,d),decision=metricDecisionSummary(c,cfg);return `<article><div class="flow-param-card-title"><div><small>${c.id} · ${esc(c.template)} · 模板 ${esc(cfg.templateVersion||W.TEMPLATE_VERSION)}</small><h3>${esc(c.name)}</h3></div>${pill(cfg.configured?'已配置':'待配置',cfg.configured?'green':'amber')}</div><div class="flow-param-card-body"><div><span>用户配置</span><strong>${c.userCount} 项</strong></div><div><span>平台处理</span><strong>${c.platformCount} 项</strong></div><div><span>指标 / 判定状态</span><strong>${esc(decision)}</strong></div></div><div class="flow-param-card-footer"><span>${cfg.decisionMode==='approved'?`依据：${esc(cfg.gateBasis||'待填写')} · ${esc(cfg.gateVersion||'待填写')}`:'没有已批准门槛时，本用例只报告指标，不给通过结论。'}</span><button class="primary" data-edit-case="${c.id}">${cfg.configured?'查看 / 修改参数':'配置参数'}</button></div></article>`;}).join('')}</div>`;
  }
  function metricListHtml(metrics,withValues=false){return (metrics||[]).map(m=>{const digits=m.unit?.includes('比例')?3:m.unit==='s'||m.unit==='m'?2:1;return `<div><strong>${esc(m.name)}</strong>${withValues?` ${Number(m.value).toFixed(digits)} ${esc(m.unit)}`:''}${m.threshold!==null&&m.threshold!==undefined?`<small>要求 ${m.direction==='min'?'≥':'≤'} ${m.threshold} ${esc(m.unit)}</small>`:`<small>${esc(m.unit)} · 仅输出结果</small>`}</div>`;}).join('')||'<span>未选择指标</span>';}
  function planTable(units,results=false){return `<div class="flow-table-scroll" tabindex="0" role="region" aria-label="${results?'执行单元结果':'执行计划'}"><table class="flow-table"><thead><tr><th>用例 / 单元</th><th>输入条件</th><th>轮次</th><th>${d.executionMode==='dataset'?'样本数':'采集帧数'}</th>${results?'<th>评价指标</th><th>判定状态</th><th>分析</th>':'<th>指标 / 判定规则</th>'}</tr></thead><tbody>${units.map(u=>{const r=results?W.resultFor(record,u):u;return `<tr ${results?`data-result-unit="${u.id}"`:""}><td><strong>${esc(u.caseName)}</strong><small>${u.caseId} / U${u.id} · 模板 ${esc(u.templateVersion||'—')} · 指标 ${esc(u.metricVersion||'—')}</small></td><td>${esc(u.label)}<small>${esc(u.parameterText||'')} · 子种子 ${u.seed}</small></td><td>${u.repeat}</td><td>${u.n}${u.recognitionPlan?`<small>正常 ${u.recognitionPlan.normal.sampleCount} + OOD ${u.recognitionPlan.ood.sampleCount}；校准 ${u.recognitionPlan.calibration.sampleCount} 条单列</small>`:''}</td>${results?`<td class="workspace-metric-list">${metricListHtml(r.metricResults,true)}</td><td>${pill(r.passed===null?'未判定（仅结果）':r.passed?'通过（演示）':'未通过（演示）',r.passed===null?'amber':r.passed?'green':'red')}</td><td><button class="flow-link" data-analyze-unit="${u.id}" aria-label="分析 U${u.id} ${esc(u.caseName)} ${esc(u.label)} 第 ${u.repeat} 轮${d.executionMode==='dataset'?'样本':'回放'}">${d.executionMode==='dataset'?'分析样本':'查看回放'} ↗</button></td>`:`<td class="workspace-metric-list">${metricListHtml(u.metrics)}${u.decisionMode==='approved'?`<small>依据 ${esc(u.gateBasis)} · ${esc(u.gateVersion)}</small>`:''}</td>`}</tr>`;}).join('')}</tbody></table></div>`;}
  function stepFive(){
    const units=W.plan(d),checks=W.configurationErrors(d),ready=d.preflight?.fingerprint===W.preflightFingerprint(d)&&!checks.length;
    if(blackout())return `<div class="flow-section-heading"><div><h2>确认执行计划</h2><p>相机黑屏故障测试 · CARLA 仿真</p></div>${pill(ready?'计划就绪':'待预检查',ready?'green':'amber')}</div>
      <div class="flow-inline-info"><strong>前车急刹与相机黑屏</strong><p>${fixedScene}</p></div>
      <div class="flow-input-check"><div class="flow-section-heading"><div><h2>启动前检查</h2><p>检查草稿完整性，确认仿真服务支持的运行模式。</p></div>
      <button type="button" id="${livePlan?'simPreflight':'preflight'}" class="primary" ${busy?'disabled':''}>${busy?'检查中…':'执行预检查'}</button></div>
      ${ready?'<div class="flow-success" role="status">草稿检查通过，可选择 CARLA 运行模式。</div>':checks.map(x=>`<p>${esc(x.message)}</p>`).join('')}
      ${ready?'<label class="flow-field" id="blackoutModeGroup" hidden><span>运行模式</span><select id="blackoutMode" aria-label="运行模式"></select></label><p id="blackoutStatus" role="status">正在查询可用模式…</p>':''}
      <p class="flow-help">执行过程可查看外部视角和模型前视输入。录像归档后可在本次测试中回放。</p>
      <a class="flow-link" href="${esc(RegGaugeCaseSimulation.historyUrl(d.project))}">查看本用例仿真历史</a></div>`;
    return `<div class="flow-section-heading"><div><h2>确认执行计划</h2><p>启动后固定模型、用例、数据或场景版本，以及本次判定规则。</p></div>${pill(ready?'计划就绪':'待预检查',ready?'green':'amber')}</div>
    <div class="flow-stat-strip"><div><span>测试方式</span><strong>${W.modeLabel(d.executionMode)}</strong></div><div><span>测试用例</span><strong>${d.selected.length}<small> 条</small></strong></div><div><span>执行单元</span><strong>${units.length}<small> 个</small></strong></div><div><span>${d.executionMode==='dataset'?'样本执行次数':'采集帧执行次数'}</span><strong>${units.reduce((n,u)=>n+u.n,0).toLocaleString()}</strong></div></div>
    <div class="flow-inline-info"><strong>${esc(d.modelName)} ${esc(d.modelLabel)} · ${esc(d.adapter)}</strong><p>${d.executionMode==='dataset'?`${esc(W.asset(d)?.name||'未选择')} / ${esc(W.asset(d)?.version||'')} · ${W.sampleCount(d)} 条样本 · 固定类别映射`:`${esc(d.simulation.map)} · ${d.simulation.duration} 秒 · ${d.simulation.sensorHz} Hz`}</p></div>
    ${RegGaugeDecisionRuleUI.effective(d)}<div class="flow-subsection"><h2>展开的执行单元</h2>${planTable(units)}</div>
    <div class="flow-input-check"><div class="flow-section-heading"><div><h2>启动前检查</h2><p>修改任一执行条件后，检查结果失效。</p></div><button type="button" id="${livePlan?'simPreflight':'preflight'}" class="primary" ${busy?'disabled':''}>${busy?'检查中…':'执行预检查'}</button></div>
    ${ready?'<div class="flow-success" role="status">✓ 模型契约、用例匹配、输入清单及参数完整性检查通过。'+(livePlan?'当前执行计划已就绪。':'可启动本地演示运行。')+'</div>':checks.length?`<ul class="flow-preflight-errors">${checks.map(x=>`<li><button data-error-step="${x.step}">${esc(x.message)} →</button></li>`).join('')}</ul>`:'<p class="flow-help">配置完整。请执行预检查，再确认启动。</p>'}
    <p class="flow-help">${livePlan?'通过预检查后可启动本地交互演示，按本次计划展示进度和示例录像。':'本页按实际测试顺序演示；当前不连接上传服务、模型推理或 CARLA。结果页中的指标为明确标记的示例。'}</p></div>`;
  }
  function datasetAside(){
    const a=W.asset(d),binding=W.modelBinding(d),check=d.dataset.check,current=check?.fingerprint===W.inputFingerprint(d),ready=current&&check.ok,prepared=!!a&&W.inputChecks(d).slice(0,5).every(item=>item.ok);
    return `<aside class="flow-aside dataset-aside"><div class="dataset-aside-heading"><h2>本次测试</h2>${pill('数据集测试')}</div><dl><div><dt>模型版本</dt><dd>${esc(binding?.modelName||d.modelName||'待选择')}<small>${esc(binding?.modelLabel||d.modelLabel)} · ${esc(d.adapter)}</small></dd></div><div><dt>测试用例</dt><dd>${d.selected.length} 条${selectedCases().map(c=>`<small>${esc(c.name)}<br><span class="flow-mono">${c.id}</span> · ${esc(c.template)}</small>`).join('')}</dd></div><div><dt>数据版本</dt><dd>${a?esc(a.name):'待选择'}${a?`<small>${esc(a.version)} · ${d.ood?.assessment==='recognition'?`识别测试 ${W.oodRecognitionPlan(d).normal.samples.length+W.oodRecognitionPlan(d).ood.samples.length} 条；校准 ${W.oodRecognitionPlan(d).calibration.samples.length} 条`:`${W.sampleCount(d)} / ${a.samples.length} 条样本`}</small>`:''}</dd></div><div><dt>输入状态</dt><dd>${pill(!a?'待选择数据集':!current?'待检查':ready?'检查通过':'检查未通过',current?(ready?'green':'amber'):'neutral')}</dd></div></dl><div class="dataset-aside-next"><h3>准备顺序</h3><ol><li class="${a?'done':''}"><span aria-hidden="true">${a?'✓':'1'}</span>选择数据集版本</li><li class="${prepared?'done':''}"><span aria-hidden="true">${prepared?'✓':'2'}</span>确认样本范围与类别映射</li><li class="${ready?'done':''}"><span aria-hidden="true">${ready?'✓':'3'}</span>检查输入，进入参数配置</li></ol></div><p>基准与扰动测试共用本次输入；样本范围、参数和判定依据随运行保存。</p></aside>`;
  }
  function aside(){
    if(step===3&&d.executionMode==='dataset')return datasetAside();
    const a=d.executionMode==='dataset'?W.asset(d):null;
    return `<aside class="flow-aside"><h2>本次测试</h2><dl><div><dt>测试方式</dt><dd>${W.modeLabel(d.executionMode)}</dd></div><div><dt>模型版本</dt><dd>${esc(d.modelName||'待选择')}<small>${esc(d.modelLabel)} · ${esc(d.adapter)}</small></dd></div><div><dt>测试用例</dt><dd>${d.selected.length} 条<small>${[...new Set(selectedCases().map(c=>c.template))].map(esc).join('、')||'待选择'}</small></dd></div><div><dt>${d.executionMode==='simulation'?'仿真场景':'数据版本'}</dt><dd>${d.executionMode==='simulation'?esc(d.simulation.map):a?esc(a.name):'待选择'}<small>${a?esc(a.version)+' · '+W.sampleCount(d)+' 条样本':d.executionMode==='simulation'?d.simulation.duration+' 秒 · '+d.simulation.sensorHz+' Hz':''}</small></dd></div></dl><div class="flow-aside-path"><span>输入准备</span><i>↓</i><span>基准 / 扰动测试</span><i>↓</i><span>指标与失败样本</span></div><p>每个执行单元保留输入范围、参数和判定依据，结果可追溯到本次配置。</p></aside>`;
  }
  function configurationEditReason(){
    if(role==='viewer')return '当前角色仅可查看，无法修改配置。';
    if(record?.snapshot.cases.some(c=>P.get(d.project)?.removedCaseIds?.includes(c.id)))return '本次运行中的用例已从项目移除，无法修改配置。';
    if(!['SUCCEEDED','TERMINATED'].includes(record?.runtime.run))return '运行结束后可修改配置；当前配置为只读。';
    return '';
  }
  function configView(){
    if(record&&d.submitted)return RegGaugeConfigurationSnapshot.render(record,step,configurationEditReason());
    const ready=d.preflight?.fingerprint===W.preflightFingerprint(d)&&!W.configurationErrors(d).length;
    return `<nav class="flow-stepper" aria-label="测试配置步骤">${stepOrder().map((value,i)=>`<button data-flow-step="${value}" ${step===value?'aria-current="step"':''}><span>${i+1}</span><b>${labels()[value-1]}</b></button>`).join('')}</nav>${errorPanel()}<div class="flow-layout"><section class="panel flow-main-panel"><fieldset class="flow-step-content" ${busy?'disabled':''}><legend class="sr-only">${labels()[step-1]}</legend>${[stepOne,stepTwo,()=>d.executionMode==='simulation'?simulationView():datasetView(),stepFour,stepFive][step-1]()}</fieldset><div class="flow-step-footer"><button id="previousStep" ${step===1?'disabled':''}>上一步</button><span>${stepOrder().indexOf(step)+1} / ${stepOrder().length} · ${d.submitted?'配置已冻结':dirty?'有未保存修改':'草稿保存在当前浏览器'}</span>${step<5?`<button id="nextStep" class="primary">${readonly()?'查看下一步':step===3&&d.executionMode==='dataset'?'下一步：参数与判定':'下一步'} →</button>`:`<button id="startTest" class="primary" ${!ready||readonly()||busy?'disabled':''}>开始测试</button>`}</div></section>${aside()}</div><p class="flow-bottom-note">${blackout()?fixedScene:'交互演示 · 清单只保存在当前浏览器 · 具体字段与门槛需要在正式系统中登记验证'}</p>`;
  }
  const hasPerturbation=()=>record.snapshot.units.some(u=>u.level>0);
  const hasApprovedGate=()=>record.snapshot.units.some(u=>u.decisionMode==='approved');
  const runPhases=()=>d.executionMode==='dataset'?(hasPerturbation()?['输入与标注准备','干净基准推理','扰动与模型推理','指标计算与判定','结果汇总']:['输入与标注准备','模型推理','指标计算与判定','结果汇总']):['场景与输入准备','基准与扰动生成','模型推理','指标计算','判定与结果标记','结果封存'];
  const runPhaseNotes=()=>d.executionMode==='dataset'?(hasPerturbation()?['固定输入与配置快照','同一输入建立对照','按用例模板独立运行','计算所选指标；仅对有已批准门槛的用例判定','保留结果与配置来源']:['固定输入与配置快照','按冻结模型执行输入','计算当前任务指标；有已批准门槛时才判定','汇总结果与配置']):['地图、天气、传感器就绪','基准与各等级独立执行','模型契约与输入对齐','按执行单元汇总所选指标',hasApprovedGate()?'有已批准门槛的单元判定，其余仅报告结果':'没有已批准门槛，仅报告测试结果','录像、结果与配置关联'];
  function phaseDetail(index){
    const snap=record.snapshot,sim=snap.workflowDraft.simulation,names=runPhases(),phase=Math.min(names.length-1,Math.floor(W.progress(record.runtime)*names.length));
    const status=phaseState(index);
    const facts=d.executionMode==='simulation'?[
      [['地图 / 场景',`${sim.map} / ${sim.scene}`],['天气档位',sim.weather],['采集计划',`${sim.duration} 秒 × ${sim.sensorHz} Hz = ${snap.data.total} 帧 / 单元`],['同步条件',`固定步长 ${sim.fixedDelta} 秒；前向 RGB 与场景真值按帧关联`],['真实接入检查','连接状态、地图加载、传感器订阅与时间同步均待接入']],
      [['执行单元',`${snap.units.length} 个；基准与扰动分开执行`],['基准配对','同一用例、模型版本与重复轮次配对'],['扰动配置',snap.units.filter(u=>u.level).map(u=>`U${u.id} · ${u.label} · ${u.parameterText} · seed ${u.seed}`).join('\n')||'当前计划只有基准单元'],['输入追溯','真实接入后保存原始帧、扰动帧、帧号与仿真时间']],
      [['被测模型',`${snap.modelName} / ${snap.modelLabel}`],['契约修订',snap.adapter],['推理范围',`${snap.units.length} 个单元，合计 ${snap.units.reduce((n,u)=>n+u.n,0)} 次输入`],['输出要求','按契约返回类别、置信度与目标框；异常输出进入运行日志'],['当前状态','本地原型没有执行真实模型推理']],
      [['统计粒度','每个执行单元独立统计；视频当前帧不等于单元指标'],['评价协议',snap.units.map(u=>`${u.caseId}：${(u.metrics||[]).map(m=>m.name+' · '+m.unit).join('、')||u.metric}（${u.metricVersion||'指标版本未记录'}）`).join('\n')],['相对下降','如该用例选择“相对性能下降”指标，则按其独立门槛和百分比单位判定'],['缺失处理','单元未完成时不显示完整分数；真实基准缺失时应标记不可判定']],
      [['单元判定',snap.units.map(u=>`U${u.id}：${u.decisionMode==='approved'?`${(u.metrics||[]).map(m=>`${m.name} ${m.direction==='min'?'≥':'≤'} ${m.threshold} ${m.unit}`).join('；')} · 依据 ${u.gateBasis} ${u.gateVersion}`:`${(u.metrics||[]).map(m=>m.name).join('、')||u.metric} · 仅输出结果 / 未判定`}`).join('\n')],['规则来源','每条用例分别保存指标、门槛状态与已批准依据版本；选择多项时需全部满足'],['当前结论用途','仅演示规则与复核流程，不能用于正式验收']],
      [['运行编号',snap.runId],['配置证据','模型、用例参数、场景与执行单元快照'],['结果证据','完成后可导出单元指标 CSV、配置与结果 JSON，并填写复核意见'],['录像证据','当前为界面素材 / 本地预览，未封存为该运行的录像证据'],['真实接入后','关联录像文件、帧号、事件时间、日志与结果，支持定位回放']]
    ][index]:[['阶段说明',runPhaseNotes()[index]],['运行编号',snap.runId],['执行单元',`${snap.units.length} 个`],['当前状态','演示流程，未执行真实推理']];
    modal(names[index]+' · 阶段详情',`<p>${pill(status,'blue')}</p><dl class="flow-confirm-facts">${facts.map(([k,v])=>`<div><dt>${esc(k)}</dt><dd class="flow-pre">${esc(v)}</dd></div>`).join('')}</dl><p class="flow-help">阶段状态来自演示进度，不是后台服务的实测状态。运行配置保持冻结。</p>`);
  }
  const isTerminal=()=>['SUCCEEDED','TERMINATED'].includes(record.runtime.run);
  const analysisLabel=()=>d.executionMode==='dataset'?'样本诊断':'场景回放';
  const viewLabel=view=>({results:'结果概览',diagnosis:analysisLabel(),run:'执行过程'}[view]||'结果概览');
  function resultSummary(){const units=W.completedUnits(record),results=units.map(u=>W.resultFor(record,u)),failed=results.filter(u=>u.passed===false),unjudged=results.filter(u=>u.passed===null),complete=record.runtime.run==='SUCCEEDED',reviewCount=record.snapshot.cases.filter(c=>RegGaugeProjectOverview.isReviewed(record,c.id)).length;return {units,results,failed,unjudged,complete,reviewCount,reviewed:complete&&reviewCount===record.snapshot.cases.length};}
  function runTabs(){
    const completed=W.completedUnits(record).length;
    return `<nav class="flow-run-tabs workspace-tabs" role="tablist" aria-label="测试详情视图">${['diagnosis','run','results'].map(view=>{const unavailable=view==='diagnosis'?!completed:view==='results'?!isTerminal()&&!completed:false;return `<button id="execution-tab-${view}" role="tab" data-show-run="${view}" aria-selected="${screen===view}" aria-pressed="${screen===view}" aria-controls="executionPanel" tabindex="${screen===view?0:-1}" ${unavailable?'disabled title="首个执行单元完成后可查看"':''}>${viewLabel(view)}${view==='run'&&!isTerminal()?'<span class="workspace-tab-dot" aria-label="运行未结束"></span>':''}</button>`;}).join('')}</nav>`;
  }
  function unitProgressRows(){return record.snapshot.units.map(u=>{const p=W.unitProgress(record,u);return `<tr data-progress-unit="${u.id}"><td><strong>U${u.id} · ${esc(u.label)}</strong><small>${esc(u.caseName)} · 第 ${u.repeat} 轮</small></td><td><div class="flow-unit-progress"><progress max="${u.n}" value="${p.processed}" aria-label="U${u.id} 输入处理进度"></progress><span>${p.processed} / ${u.n}</span></div></td><td>${pill(p.status,p.done?'green':p.status==='待执行'||p.status==='未执行'?'neutral':'amber')}</td><td>${p.done?`<button class="flow-link" data-analyze-unit="${u.id}">查看${analysisLabel()} ↗</button>`:'<span class="workspace-muted">完成后可分析</span>'}</td></tr>`;}).join('');}
  function refreshUnitProgress(){const unit=document.activeElement?.dataset.analyzeUnit;if($('flowUnitProgressRows'))$('flowUnitProgressRows').innerHTML=unitProgressRows();if(unit)document.querySelector('[data-analyze-unit="'+unit+'"]')?.focus({preventScroll:true});}
  function phaseState(index){const r=record.runtime,names=runPhases(),phase=Math.min(names.length-1,Math.floor(W.progress(r)*names.length));return r.run==='SUCCEEDED'||index<phase?'已完成':index>phase?'未开始':r.run==='TERMINATED'?'已终止':r.run==='PAUSED'?'已暂停':'进行中';}
  function phaseList(){return `<ol class="workspace-phases">${runPhases().map((name,i)=>{const status=phaseState(i);return `<li data-run-phase="${i}" class="${status==='已完成'?'done':status==='未开始'?'pending':'current'}"><button data-view-run-phase="${i}" aria-label="${name}，${status}，查看阶段详情"><span class="workspace-phase-icon" aria-hidden="true">${status==='已完成'?'✓':i+1}</span><span><strong>${name}</strong><small>${status}</small></span><span class="workspace-phase-arrow" aria-hidden="true">›</span></button></li>`;}).join('')}</ol>`;}
  function runView(){
    const r=record.runtime,p=W.progress(r),done=r.run==='SUCCEEDED',stopped=r.run==='TERMINATED',terminal=isTerminal();
    return `${runTabs()}<section id="executionPanel" role="tabpanel" aria-labelledby="execution-tab-run" tabindex="-1"><section class="panel workspace-process"><div class="workspace-process-heading"><div><h2>${done?'执行已完成':stopped?'执行已终止':r.run==='PAUSED'?'执行已暂停':'正在执行测试'}</h2><p id="flowRunNote">${terminal?(done?'所有执行单元已完成，可按阶段查看执行记录。':'仅已完成单元有可用结果，未完成单元不参与判定。'):runNote(r)}</p></div><div class="workspace-controls">${r.run==='RUNNING'&&r.demoHold?`<button id="animateDemoRun" class="primary" ${role==='viewer'?'disabled':''}>继续演示进度</button>`:''}${r.run==='RUNNING'?`<button id="pauseRun" ${role==='viewer'?'disabled':''}>暂停运行</button>`:r.run==='PAUSED'?`<button id="resumeRun" class="primary" ${role==='viewer'?'disabled':''}>继续运行</button>`:''}${!terminal?`<button id="stopRun" ${role==='viewer'?'disabled':''}>终止运行</button>`:'<button data-show-run="results">查看结果概览 →</button>'}</div></div>
    ${!terminal?`<div class="workspace-live-progress"><strong id="flowPercent">${Math.round(p*100)}%</strong><progress id="flowProgress" max="1" value="${p}" aria-label="本次演示运行进度"></progress><span id="flowCurrentStage">${runPhases()[Math.min(runPhases().length-1,Math.floor(p*runPhases().length))]}</span></div>`:''}
    ${RegGaugeExecutionPreview.render(record)}<div class="workspace-process-grid"><aside class="workspace-phase-list"><h3>执行阶段</h3><div id="workspacePhaseList">${phaseList()}</div></aside><section class="workspace-unit-list"><div class="workspace-section-heading"><h3>执行单元</h3><span id="flowCompletedUnits">${W.completedUnits(record).length} / ${record.snapshot.units.length} 已完成</span></div><div class="flow-table-scroll" tabindex="0" role="region" aria-label="执行单元进度"><table class="flow-table workspace-progress-table"><thead><tr><th scope="col">执行条件 / 用例</th><th scope="col">已处理 / 计划${d.executionMode==='dataset'?'样本':'帧数'}</th><th scope="col">状态</th><th scope="col">分析</th></tr></thead><tbody id="flowUnitProgressRows">${unitProgressRows()}</tbody></table></div>
    <details class="workspace-records"><summary>查看运行记录 <span>3 条演示记录</span></summary><div class="flow-log"><p><time>${new Date(record.snapshot.createdAt).toLocaleTimeString('zh-CN')}</time>配置已固定 · ${esc(record.snapshot.runId)}</p><p><span>输入准备</span>${record.snapshot.data.selected||record.snapshot.data.total} 条输入 · ${esc(record.snapshot.data.name)}</p><p><span>当前状态</span>${{RUNNING:'按计划推进演示进度',PAUSED:'已暂停，继续后从当前进度推进',SUCCEEDED:'全部单元执行完成，结果已汇总',TERMINATED:'已终止，未完成单元不参与结果判定'}[r.run]}</p></div><p>当前为演示事件摘要，后台日志尚未接入。</p></details></section></div></section></section>`;
  }
  function executionReportAction(){
    const s=resultSummary(),action=RegGaugeRunReportAction.resolve(record,role,'',true);if(!action||!action.label.startsWith('生成'))return action;
    if(!isTerminal())return {...action,disabled:true,title:'运行结束后生成报告'};
    if(!s.complete)return {...action,label:'生成诊断材料',disabled:role==='viewer'||!s.units.length,title:s.units.length?'仅包含已完成单元，不提供整次测试通过结论':'没有已完成单元，暂无可导出的诊断结果'};
    return {...action,disabled:action.disabled||role==='viewer'||!s.reviewed,title:!s.reviewed?'请先复核本次结果，再生成报告':action.title};
  }
  function executionReportButton(){const a=executionReportAction();return a?`<button data-run-report="${esc(record.snapshot.runId)}" data-report-diagnostic class="${resultSummary().reviewed?'primary':''}" title="${esc(a.title)}" ${a.disabled?'disabled':''}>${a.label}</button>`:'';}
  function resultRows(){const s=resultSummary(),units=resultFilter==='failed'?s.units.filter(u=>W.resultFor(record,u).passed===false):resultFilter==='unjudged'?s.units.filter(u=>W.resultFor(record,u).passed===null):s.units;return units.length?`<div class="flow-table-scroll" tabindex="0" role="region" aria-label="指标与判定"><table class="flow-table workspace-result-table"><thead><tr><th scope="col">执行单元</th><th scope="col">各项指标 / 门槛</th><th scope="col">判定状态</th><th scope="col">诊断</th></tr></thead><tbody>${units.map(u=>{const r=W.resultFor(record,u),tone=r.passed===false?'workspace-failed-row':'';return `<tr data-result-unit="${u.id}" class="${tone}"><td><strong>U${u.id} · ${esc(u.label)}</strong><small>${esc(u.caseName)} · 第 ${u.repeat} 轮 · 模板 ${esc(u.templateVersion||'')} · 指标 ${esc(u.metricVersion||'')}</small></td><td class="workspace-metric-list">${metricListHtml(r.metricResults,true)}${u.decisionMode==='approved'?`<small>共同判定依据 ${esc(u.gateBasis)} · ${esc(u.gateVersion)}</small>`:'<small>仅出结果 · 没有已批准门槛</small>'}</td><td>${pill(r.passed===null?'未判定':r.passed?'通过（演示）':'未通过（演示）',r.passed===null?'amber':r.passed?'green':'red')}${r.passed===null?'<small>缺少已批准依据，不作验收结论</small>':''}</td><td><button class="flow-link" data-analyze-unit="${u.id}" aria-label="分析 U${u.id} ${esc(u.label)} 第 ${u.repeat} 轮${d.executionMode==='dataset'?'样本':'回放'}">${analysisLabel()} ↗</button></td></tr>`;}).join('')}</tbody></table></div>`:`<div class="workspace-empty"><h3>${resultFilter==='failed'?'没有未达标单元':resultFilter==='unjudged'?'没有未判定单元':'暂无完整单元结果'}</h3><p>${resultFilter==='failed'?'可以查看全部单元，核对指标和对应依据。':resultFilter==='unjudged'?'本次单元均有已批准判定依据。':'单元完成后，这里显示测试指标与判定状态。'}</p>${resultFilter!=='all'?'<button data-result-filter="all">查看全部单元</button>':'<button data-show-run="run">查看执行过程</button>'}</div>`;}
  function reviewPanel(){const s=resultSummary(),note=record.runtime.reviewNote||'',reportAction=executionReportAction(),hasReport=reportAction?.label==='查看报告';return `<aside class="panel workspace-review"><h2>复核与报告</h2><ol><li class="${s.complete?'done':''}"><span aria-hidden="true">${s.complete?'✓':'1'}</span><div><strong>确认执行结果</strong><small>${s.complete?'全部单元已完成':isTerminal()?'执行终止，仅有部分结果':'等待执行结束'}</small></div></li><li class="${s.reviewed?'done':''}"><span aria-hidden="true">${s.reviewed?'✓':'2'}</span><div><strong data-run-review>${s.reviewed?'结果已复核':s.reviewCount?'结果部分复核':'复核测试结果'}</strong><small>${s.complete?`${s.reviewCount} / ${record.snapshot.cases.length} 条用例已复核`:'完整执行后可复核'}</small></div></li><li class="${hasReport?'done':''}"><span aria-hidden="true">${hasReport?'✓':'3'}</span><div><strong>${hasReport?'报告已创建':reportAction?.label||'生成测试报告'}</strong><small>${hasReport?'查看报告与导出状态':!reportAction?.disabled?(s.unjudged.length?'可生成测试结果报告，不包含合格结论':'已满足生成条件'):reportAction?.title||'完成复核后生成'}</small></div></li></ol>${note?`<div class="workspace-review-note"><span>结果复核意见（不代表合格判定）</span><p>${esc(note)}</p></div>`:''}<div class="workspace-review-actions"><button id="reviewResults" class="${s.complete&&!s.reviewed?'primary':''}" ${!s.complete||(role==='viewer'&&!s.reviewed)?'disabled':''}>${s.reviewed?'查看复核意见':'复核结果'}</button>${executionReportButton()}</div><p class="workspace-review-help">${!s.complete?isTerminal()?'结果不完整，可导出已完成单元的诊断材料。':'运行结束后，复核和报告生成入口会开放。':!s.reviewed?'请先查看指标与样本，再记录复核意见。':s.unjudged.length?'本次报告记录配置、指标和复核意见，整体保持未作合格判定。':'报告使用本次配置、结果与复核意见。'}</p><details class="workspace-downloads"><summary>下载结果文件</summary><button id="exportResults" ${s.units.length?'':'disabled'}>指标表 CSV</button><button id="exportSnapshot">配置与结果 JSON</button></details></aside>`;}
  function resultsView(){
    const s=resultSummary(),terminal=isTerminal(),tone=s.complete?(s.failed.length?'red':s.unjudged.length?'amber':'green'):'amber';
    const title=s.complete?(s.failed.length?'本次测试存在未通过项':s.unjudged.length===s.units.length?'仅生成测试结果':s.unjudged.length?'部分用例未判定':'本次测试通过'):terminal?'本次测试未完整执行':'部分结果已生成';
    const summary=s.failed.length?`${s.failed.length} 个执行单元未达到已批准门槛。${s.unjudged.length?`另有 ${s.unjudged.length} 个单元缺少门槛依据，保持未判定。`:''}`:s.unjudged.length?`${s.unjudged.length} 个执行单元没有已批准门槛，只报告指标和样本结果，不给通过结论。`:'所有已配置的判定门槛均达到。';
    const provenance=`模型 ${record.snapshot.modelName} ${record.snapshot.modelLabel} · 契约 ${record.snapshot.adapter} · 数据 ${record.snapshot.data.name} ${record.snapshot.data.version||''}`;
    return `${runTabs()}<section id="executionPanel" role="tabpanel" aria-labelledby="execution-tab-results" tabindex="-1"><section class="panel workspace-verdict ${tone}"><div class="workspace-verdict-main"><span class="workspace-verdict-icon" aria-hidden="true">${s.complete?(s.failed.length?'!':s.unjudged.length?'?':'✓'):'…'}</span><div><span class="workspace-eyebrow">${s.unjudged.length?'测试结果 · 判定依据缺失':'技术判定 · 示例结果'}</span><h2>${title}</h2><p>${s.complete?summary:`已完成 ${s.units.length} / ${record.snapshot.units.length} 个单元。结果完整前不作整次判定。`}</p></div></div><div class="workspace-verdict-counts"><div><span>已完成单元</span><strong>${s.units.length}<small> / ${record.snapshot.units.length}</small></strong></div><div><span>未达标</span><strong class="${s.failed.length?'workspace-negative':''}">${s.failed.length}</strong></div><div><span>未判定</span><strong>${s.unjudged.length}</strong></div><div><span>${d.executionMode==='dataset'?'本次样本范围':'单元采集计划'}</span><strong>${record.snapshot.data.selected||record.snapshot.data.total}<small> ${d.executionMode==='dataset'?'条':'帧'}</small></strong></div></div></section><div class="workspace-results-grid"><section class="panel workspace-results"><div class="workspace-section-heading"><div><h2>指标与判定</h2><p>指标按模型任务、测试用例和评价分支共同配置；只有已批准门槛才产生通过或未通过状态。${esc(provenance)}</p></div><div class="workspace-result-filters" role="group" aria-label="筛选单元结果"><button data-result-filter="all" aria-pressed="${resultFilter==='all'}">全部 ${s.units.length}</button><button data-result-filter="failed" aria-pressed="${resultFilter==='failed'}">未达标 ${s.failed.length}</button><button data-result-filter="unjudged" aria-pressed="${resultFilter==='unjudged'}">未判定 ${s.unjudged.length}</button></div></div><div id="workspaceResultRows">${resultRows()}</div><p class="workspace-footnote">单元达标不代表每个样本都正确。演示指标为固定样例，不代表真实模型表现。</p></section>${reviewPanel()}</div></section>`;
  }
  function diagnosisView(){return `${runTabs()}<section id="executionPanel" role="tabpanel" aria-labelledby="execution-tab-diagnosis" tabindex="-1">${W.completedUnits(record).length?RegGaugeDatasetMonitor.render(record)+RegGaugeSimulationMonitor.render(record):'<section class="panel workspace-empty"><h2>暂无可诊断的完整单元</h2><p>执行单元完成后，可从指标进入对应样本或回放。</p><button data-show-run="run">查看执行过程</button></section>'}</section>`;}
  function showExecution(view,options={}){
    if(!record||!['results','diagnosis','run'].includes(view))return;
    if(options.unit)diagnosticUnit=options.unit;
    screen=view;lastDetailView=view;
    const target=W.url({run:record.snapshot.runId,role,view,...(view==='diagnosis'&&diagnosticUnit?{unit:diagnosticUnit}:{})});
    if(options.automatic)history.replaceState(null,'',target);else if(location.search!==new URL(target,location.href).search)history.pushState(null,'',target);
    render();if(!options.automatic)document.querySelector('.flow-run-tabs [aria-selected="true"]')?.focus({preventScroll:true});else $('executionPanel')?.focus({preventScroll:true});scrollTo(0,0);
  }
  const runNote=r=>r.demoHold?(r.demoHoldReason==='media'?'正在缓冲 CARLA 归档录像，录像可播放后自动继续演示进度。':'演示进度已停留，点击继续后推进。'):'当前为本地演示，进度按执行计划推进。';
  // The archived CARLA recording may load slower than the demo plan; hold demo progress without re-rendering the video.
  const previewControl={media(hold){
    if(role==='viewer'||!record||record.runtime.run!=='RUNNING'||(hold?record.runtime.demoHold:record.runtime.demoHoldReason!=='media'))return;
    try{record=W.updateRun(record,hold?'buffer':'animate');}catch{return;}
    if($('flowRunNote'))$('flowRunNote').textContent=runNote(record.runtime);
  }};
  function render(){
    if(livePlan){livePlan.render();return;}
    try{if(!d.submitted)W.assets(d.project);}catch(e){fatal('数据集登记记录无法读取：'+e.message+'。现有记录不会被自动覆盖。');return;}
    RegGaugeSimulationMonitor.remember();RegGaugeExecutionPreview.unmount();
    document.body.classList.toggle('execution-detail-page',!!record&&!!d.submitted);
    document.body.classList.toggle('execution-config-page',screen==='config');
    document.body.classList.toggle('execution-results-page',screen==='results'||screen==='diagnosis');
    document.body.classList.toggle('execution-workspace-page',!!record&&screen!=='config');
    document.body.classList.toggle('execution-diagnosis-page',screen==='diagnosis');
    document.body.classList.toggle('execution-progress-page',screen==='run');
    document.body.classList.toggle('simulation-monitor-page',d.executionMode==='simulation'&&screen!=='config');
    document.body.classList.toggle('dataset-execution-page',!!record&&d.executionMode==='dataset'&&screen!=='config');
    document.body.classList.toggle('dataset-input-page',d.executionMode==='dataset'&&screen==='config'&&step===3);
    P.selectGlobal('工作台');if(!window.RegGaugeLive)$('roleName').textContent={lead:'测试负责人 A',engineer:'测试工程师 B',viewer:'只读查看者 C'}[role];$('demoRole').value=role;$('main').setAttribute('aria-busy',String(busy));
    $('main').innerHTML=header()+(screen==='config'?configView():screen==='run'?runView():screen==='diagnosis'?diagnosisView():resultsView());
    if(screen==='config'&&step===5&&blackout())void prepareBlackout($('startTest'));
    RegGaugeSimulationMonitor.mount(()=>record);RegGaugeDatasetMonitor.mount(()=>record);RegGaugeExecutionPreview.mount(()=>record,previewControl);
    if(screen==='diagnosis'&&diagnosticUnit)(d.executionMode==='dataset'?RegGaugeDatasetMonitor:RegGaugeSimulationMonitor).select(diagnosticUnit);
    visibleCompleted=record?W.completedUnits(record).length:0;
    if(readonly())document.querySelectorAll('.flow-step-content input,.flow-step-content select,.flow-step-content textarea,.flow-step-content button:not(#manageDecisionRules):not([data-case-source]):not([data-edit-case]):not([data-dataset-jump]):not([data-edit-snapshot-step])').forEach(el=>el.disabled=true);
    $('finishDemoRun').disabled=!record||role==='viewer'||!['RUNNING','PAUSED'].includes(record.runtime.run);
  }
  function refreshLiveView(){
    const active=document.activeElement,attribute=['data-view-run-phase','data-analyze-unit','data-result-filter','data-dsm-sample'].find(key=>active?.hasAttribute(key));
    const focus=active?.id?'#'+CSS.escape(active.id):attribute?'['+attribute+'="'+CSS.escape(active.getAttribute(attribute))+'"]':null;
    const selection=typeof active?.selectionStart==='number'?[active.selectionStart,active.selectionEnd]:null;
    const expanded=[...$('main').querySelectorAll('details')].map(el=>el.open);
    render();[...$('main').querySelectorAll('details')].forEach((el,i)=>el.open=!!expanded[i]);
    const next=focus?document.querySelector(focus):null;next?.focus({preventScroll:true});if(selection&&next?.setSelectionRange)next.setSelectionRange(...selection);
  }
  function goStep(next){if(next===step)return;if(!readonly()&&next>step){issues=W.configurationErrors(d,next-1);if(issues.length){render();$('flowErrors').focus();return;}}if(!readonly()&&!save(false))return;step=Math.max(1,Math.min(5,next));if(!readonly())save(false);if(d.submitted)history.pushState(null,'',W.url({run:record.snapshot.runId,view:'config',step,role,returnView:lastDetailView||defaultRunView()}));render();$('main').focus({preventScroll:true});scrollTo(0,0);}
  // Runs recorded before the auto-generated name followed the mode keep a stale suffix; show the actual mode.
  function runTitle(snapshot){
    const name=String(snapshot.taskName||''),actual=' · '+W.modeLabel(snapshot.execution);
    const stale=['dataset','simulation'].map(mode=>' · '+W.modeLabel(mode)).find(suffix=>suffix!==actual&&name.endsWith(suffix));
    return stale?name.slice(0,-stale.length)+actual:name;
  }
  function changeMode(mode){
    if(mode===d.executionMode)return;
    const invalid=d.selected.filter(id=>!W.applicableModes(id).includes(mode));
    const apply=()=>{const suffix=' · '+W.modeLabel(d.executionMode);d.executionMode=mode;d.selected=d.selected.filter(id=>!invalid.includes(id));Object.values(d.caseConfigs).forEach(c=>c.configured=false);if(!d.name.trim())d.name=P.name(d.project)+' · '+W.modeLabel(mode);else if(d.name.endsWith(suffix))d.name=d.name.slice(0,-suffix.length)+' · '+W.modeLabel(mode);mark(true);render();};
    if(d.executionMode&&d.selected.length)confirm('切换测试方式',`<p>将改为<strong>${W.modeLabel(mode)}</strong>。${invalid.length?`移除 ${invalid.length} 条不支持该方式的用例。`:'所选用例均支持新方式。'}</p><p>数据集与场景草稿分别保留，输入检查和用例参数需要重新确认。</p>`,'切换方式',()=>{$('flowDialog').close();apply();});else apply();
  }
  function chooseAsset(id){if(d.dataset.id){d.dataset.additionalClassMappings??={};d.dataset.additionalClassMappings[d.dataset.id]={mapping:W.clone(d.dataset.mapping),specialHandling:W.clone(d.dataset.specialHandling||{}),mappingConfirmed:!!d.dataset.mappingConfirmed};}d.dataset.id=id;mappingAssetId=id;const a=W.asset(d);oodPage=0;d.dataset.split='all';d.dataset.scope='all';d.dataset.start=1;d.dataset.end=a.samples.length;d.dataset.mapping=Object.fromEntries(a.classes.map(c=>[c.id,W.categoryDictionary.some(category=>category.id===c.name)?c.name:W.SPECIAL_MAPPING]));d.dataset.specialHandling={};const savedMapping=d.dataset.additionalClassMappings?.[id];if(savedMapping){d.dataset.mapping=W.clone(savedMapping.mapping);d.dataset.specialHandling=W.clone(savedMapping.specialHandling);}d.dataset.mappingConfirmed=false;d.dataset.excludeReason='';if(d.ood){d.ood.sampleStatus={};if(d.ood.referenceDatasetId===id)d.ood.referenceDatasetId='';}Object.values(d.caseConfigs).forEach(c=>c.configured=false);mark(true);render();}
  function showCaseSource(id){const c=W.caseById(id);modal(c.name,`<p class="flow-help">${c.id} · ${esc(c.template)} · ${esc(c.method)}</p><h3>执行前专用参数</h3><ul class="flow-source-params">${c.parameters.map(p=>`<li>${pill({fill:'用户填写',select:'受控选择',platform:'平台处理'}[p.owner])}${esc(p.name)}</li>`).join('')}</ul><h3>原表说明与示例</h3><p class="flow-pre">${esc(c.notes)}</p><h3>执行前待确认</h3><p class="flow-pre">${esc(c.pending)}</p>`);}
  function editCase(id,override){
    W.ensureDraft(d);const c=W.caseById(id);editing={id,cfg:W.clone(override||d.caseConfigs[id]||W.defaults(c,d))};
    const cfg=editing.cfg;
    const params=W.editableCaseParameters(c).filter(p=>!c.id.startsWith('TC-OOD')||!/OOD|未知|回退/.test(p.label+' '+p.name)),resolvedParams=c.parameters.filter(p=>W.templateResolvedParameter(c,p)),selectParams=params.filter(p=>p.owner==='select'),fillParams=params.filter(p=>p.owner!=='select');
    const metricDefs=W.metricOptions(d,c);editing.metricDefs=metricDefs;
    if(!cfg.selectedMetrics?.length)cfg.selectedMetrics=[metricDefs[0]?.id].filter(Boolean);
    if(!cfg.thresholds)cfg.thresholds={};
    const renderParam=(p,i)=>p.owner==='select'?field(esc(p.label)+' <em>*</em>',`<select data-param-field="${i}" data-param-name="${esc(p.name)}">${W.fieldOptions(p).map(v=>opt(v,v,cfg.fields[p.name])).join('')}</select>`,'使用当前模板的受控选项'):`<div class="flow-override-field">${field(esc(p.label),`<input data-param-field="${i}" data-param-name="${esc(p.name)}" data-fill-param="true" ${cfg.overrides?.[p.name]?'required':'disabled'} value="${esc(cfg.fields[p.name]||'')}" placeholder="覆盖模板预设值">`,'默认沿用当前模板版本；需要时再覆盖。')}<label class="flow-check-label"><input type="checkbox" data-param-override="${i}" data-param-key="${esc(p.name)}" aria-label="覆盖 ${esc(p.label)} 的模板预设" ${cfg.overrides?.[p.name]?'checked':''}>覆盖模板预设</label></div>`;
    const metricRows=metricDefs.map(m=>{const selected=cfg.selectedMetrics.includes(m.id),selectedAttr=selected?'checked':'',threshold=cfg.thresholds[m.id]??'',gateHidden=!['approved','draft'].includes(cfg.decisionMode)||!selected;return `<div class="metric-config-row"><label><input type="checkbox" data-metric-select="${m.id}" ${selectedAttr}> <strong>${esc(m.name)}</strong><small>${esc(m.unit)} · ${m.direction==='min'?'最低要求（≥）':'最高上限（≤）'}</small></label><label class="flow-field metric-gate-field" data-metric-gate="${m.id}" ${gateHidden?'hidden':''}><span>门槛（${esc(m.unit)}） · ${m.direction==='min'?'至少':'不得超过'}</span><input type="number" data-metric-threshold="${m.id}" min="${m.min}" max="${m.max}" step="${m.step}" value="${esc(threshold)}"></label></div>`;}).join('');
    const modality=d.executionMode==='simulation'?'仿真场景':'数据集';
    modal(c.name+' · 参数配置',`<p class="flow-help">${c.id} · ${esc(c.template)} · 参数模板来源：知识库快照 ${esc(cfg.templateVersion||W.TEMPLATE_VERSION)}</p><p class="flow-inline-info">优先使用模板预设。等级映射和重复策略由版本化模板解析，不再重复填写；主随机种子由平台派生到各执行单元。</p>${c.id.startsWith('TC-ROB')?`<fieldset class="flow-levels"><legend>本条用例的扰动等级</legend>${[1,2,3,4,5].map(l=>`<label><input type="checkbox" data-case-level="${l}" ${cfg.levels.includes(l)?'checked':''}>L${l}</label>`).join('')}</fieldset>`:''}<form id="caseParameterForm"><fieldset class="flow-parameter-fields" ${readonly()?'disabled':''}><h3>常用模板选项</h3><div class="flow-form-grid">${selectParams.map(p=>renderParam(p,c.parameters.indexOf(p))).join('')||'<p class="flow-help">此模板没有需要用户选择的常用参数。</p>'}</div>${fillParams.length?`<details class="flow-source-details"><summary>高级参数覆盖（${fillParams.length} 项）</summary><div class="flow-form-grid">${fillParams.map(p=>renderParam(p,c.parameters.indexOf(p))).join('')}</div></details>`:''}<details class="flow-source-details"><summary>模板自动解析项与平台处理项（${resolvedParams.length+c.platformCount} 项）</summary><p class="flow-help">${esc(resolvedParams.map(p=>p.label).join('、')||'无重复等级或随机种子参数')}</p><p class="flow-pre">${esc(c.parameters.filter(p=>p.owner==='platform').map(p=>p.name).join('\n')||'此模板没有平台处理项。')}</p><p class="flow-pre">${esc(c.notes)}</p></details><h3>评价指标与合格门槛</h3><div class="flow-form-grid">${field('评价分支',`<input value="${esc(c.id.startsWith('TC-OOD')?({impact:'OOD 样本任务表现',recognition:'OOD 未知识别',fallback:'OOD 拒识后回退'}[d.ood.assessment]||'OOD 评价'):c.id.startsWith('TC-ADV')?'攻击效果':c.id.startsWith('TC-ROB')?'扰动鲁棒性':c.id.startsWith('TC-SAFE')||c.id.startsWith('TC-SEN')||c.id.startsWith('TC-FUS')?'安全 / 故障恢复':c.name)}" disabled>`)}${field('判定方式',`<select id="caseDecisionMode">${opt('result-only','仅输出测试结果（默认）',cfg.decisionMode)}${opt('approved','使用项目已确认的规则版本',cfg.decisionMode)}${opt('draft','临时自定义规则草稿（仅结果）',cfg.decisionMode)}</select>`)}</div><div class="flow-inline-info">指标候选按模型任务、${modality}用例及评价分支确定；当前展示知识库样例，公式口径以正式方法版本为准。选择多个指标时，只有全部满足已批准门槛才判为通过。当前模型任务：${esc(W.modelBinding(d)?.taskType||'未确认')}。</div><div class="metric-config-list"><strong>选择评价指标</strong>${metricRows||'<p class="flow-help">当前任务与用例没有已登记的评价指标模板。</p>'}</div>${RegGaugeDecisionRuleUI.binding(d,c,cfg)}<div id="caseResultOnlyNotice" class="flow-inline-info" ${cfg.decisionMode==='approved'?'hidden':''}>未使用已确认的项目规则：只输出所选指标和样本结果，技术判定为“未判定”。</div><div class="flow-pending"><strong>原表待确认项</strong><p>${esc(c.pending)}</p></div><p id="caseParameterError" class="form-error" role="alert"></p></fieldset></form>`,readonly()?'<button data-dialog-close>关闭</button>':'<button data-dialog-close>取消</button><button id="saveCaseParameters" class="primary">保存本条配置</button>');
    RegGaugeDecisionRuleUI.sync(editing);
  }
  function applyExample(){
    let count=0;for(const c of selectedCases()){if(d.caseConfigs[c.id]?.configured)continue;const cfg=W.defaults(c,d);cfg.configured=W.editableCaseParameters(c).every(p=>p.owner==='fill'&&!cfg.overrides[p.name]||String(cfg.fields[p.name]||'').trim());d.caseConfigs[c.id]=cfg;if(cfg.configured)count++;}
    mark();render();toast(`已配置 ${count} 条用例；模板默认值已启用，可按需展开高级参数覆盖`);
  }
  async function checkInput(){busy=true;render();await new Promise(r=>setTimeout(r,450));const items=W.inputChecks(d),check={items,ok:items.every(x=>x.ok),fingerprint:W.inputFingerprint(d),at:new Date().toISOString()};if(d.executionMode==='dataset')d.dataset.check=check;else d.simulation.check=check;busy=false;dirty=true;d.preflight=false;issues=[];save(false);render();$('checkInput')?.focus({preventScroll:true});}
  async function preflight(){busy=true;render();await new Promise(r=>setTimeout(r,400));issues=W.configurationErrors(d);d.preflight=issues.length?false:{fingerprint:W.preflightFingerprint(d),at:new Date().toISOString()};busy=false;dirty=true;save(false);render();(issues.length?$('flowErrors'):$('startTest'))?.focus({preventScroll:true});}
  async function prepareBlackout(start){
    const menu=$('blackoutMode'),status=$('blackoutStatus');
    if(!start||!menu||start.disabled||readonly())return;
    const {api,projectId,session}=live;
    start.disabled=true;
    try{
      const {cases}=await api.carlaCapabilities();
      if(!menu.isConnected)return;
      const scene=cases.find(item=>item.caseId==='brake_camera_blackout');
      const pending=api.pendingCarlaStart(projectId,session.user.id);
      const modes=['compare','perturb','baseline'].filter(m=>scene?.supportedModes.includes(m)&&(!pending||m===pending));
      if(!modes.length)throw Error(pending?'上次提交尚未确认，请先核对用例历史。':'仿真服务未开放相机黑屏场景。');
      for(const m of modes)menu.add(new Option(RegGaugeCaseSimulation.modeLabel(m),m));
      if(modes.includes(d.simulationMode))menu.value=d.simulationMode;
      menu.disabled=!!pending;
      $('blackoutModeGroup').hidden=false;
      const describe=()=>{
        status.textContent=[scene.map,menu.value==='baseline'?'仅运行基线，本轮不会注入黑屏。':
          menu.value==='compare'?'先执行基线，再注入前视相机黑屏。':'仅运行黑屏扰动轮。'].filter(Boolean).join(' · ');
      };
      menu.onchange=()=>{d.simulationMode=menu.value;describe();};
      describe();
      if(pending)start.textContent='重试原提交';
      start.disabled=submittingSimulation||readonly();
    }catch(error){status.textContent=error.message+' 请重新执行预检查。';}
  }
  async function launchBlackout(start){
    const menu=$('blackoutMode'),status=$('blackoutStatus');
    if(!blackout()||!live.projectRole||live.role==='viewer'||readonly()||submittingSimulation||
      !menu?.value||!start||start.disabled)return;
    if(d.preflight?.fingerprint!==W.preflightFingerprint(d)||W.configurationErrors(d).length){
      status.textContent='配置已更改，请重新执行预检查。';start.disabled=true;return;
    }
    const {api,projectId,session}=live,mode=menu.value;
    const caseId='brake_camera_blackout';
    const controls=[...document.querySelectorAll('#main button:not(:disabled), #main select:not(:disabled)')];
    submittingSimulation=true;
    for(const control of controls)control.disabled=true;
    status.textContent='正在提交相机黑屏仿真任务…';
    try{
      const job=await api.startCarla(projectId,session.user.id,caseId,mode);
      if(!job?.jobId||job.projectId!==projectId||job.caseId!==caseId||job.mode!==mode)throw Error('返回的任务与本次用例或模式不匹配。');
      RegGaugeCaseSimulation.saveSnapshot(live,job,d);
      location.assign(RegGaugeCaseSimulation.url(projectId,job.jobId,'run'));
    }catch(error){
      submittingSimulation=false;
      for(const control of controls)if(control.isConnected)control.disabled=false;
      status.textContent=[error.message,error.code,'请核对用例历史后重试。'].filter(Boolean).join(' · ');
      if(api.pendingCarlaStart(projectId,session.user.id)){
        menu.disabled=true;start.textContent='重试原提交';
      }
    }
  }
  function startConfirm(){if(readonly())return;
    if(blackout())return launchBlackout($('startTest'));
    // Live drafts without a server execution path start the interaction-design run in the browser's local demo store.
    const store=live&&!T.localDemo?T.forSimulation():T;
    const units=W.plan(d);confirm('确认开始测试',`<dl class="flow-confirm-facts"><div><dt>执行方式</dt><dd>${W.modeLabel(d.executionMode)}</dd></div><div><dt>模型</dt><dd>${esc(d.modelName)} ${esc(d.modelLabel)}</dd></div><div><dt>输入</dt><dd>${d.executionMode==='dataset'?esc(W.asset(d)?.name):esc(d.simulation.map)} · ${W.sampleCount(d)} 条</dd></div><div><dt>执行计划</dt><dd>${d.selected.length} 条用例 / ${units.length} 个单元</dd></div></dl><p class="flow-inline-info">本次将创建独立运行记录；原运行结果、复核和报告继续保留。当前启动的是本地演示运行，不会上传文件、调用模型或连接 CARLA。</p>`,'启动演示运行',()=>{try{const result=W.start(d,role,store);dirty=false;
      location.href=store===T?W.url({run:result.snapshot.runId,role}):P.withUIVersion('testing.html?'+new URLSearchParams({role,project:d.project,demo:'simulation',demoRun:result.snapshot.runId,view:'robustness',panel:'run'}));}catch(e){$('flowDialogBody').insertAdjacentHTML('beforeend',`<p class="form-error" role="alert">${esc(e.message)}</p>`);}});}
  function download(name,value,type='application/json'){const blob=new Blob([type==='application/json'?JSON.stringify(value,null,2):value],{type:type+';charset=utf-8'}),a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);}
  function registerDialog(){modal('登记数据集版本',`<p>上传 JSON 样本清单，登记文件位置、标注配对与类别字典。这里不上传媒体文件。</p><div class="flow-upload-box"><label for="manifestFile">选择样本清单（JSON，最多 2 MB）</label><input type="file" id="manifestFile" accept=".json,application/json"><p>包含名称、版本、输入模态、类别字典和样本列表。</p><button id="downloadManifest">下载清单模板</button></div><p id="manifestError" class="form-error" role="alert"></p>`,'<button data-dialog-close>取消</button><button id="registerManifest" class="primary">校验并登记</button>');}
  function reviewDialog(){const old=record.runtime.reviewNote||'';modal('结果复核意见',`<p>复核意见单独记录，不改变自动判定或冻结的配置。</p>${field('复核说明 <em>*</em>',`<textarea id="reviewNote" rows="4" ${role==='viewer'?'disabled':''} placeholder="记录对示例结果的确认、疑问或后续安排">${esc(old)}</textarea>`)}<p id="reviewError" role="alert" class="form-error"></p>`,`<button data-dialog-close>关闭</button>${role!=='viewer'?'<button id="saveReview" class="primary">保存复核意见</button>':''}`);}
  function completeNavigation(){if(screen==='run'){if(document.querySelector('dialog[open]')){completionPending=true;render();}else showExecution('results',{automatic:true});}else refreshLiveView();}
  function command(type){if(role==='viewer')return;try{record=W.updateRun(record,type);if(isTerminal())completeNavigation();else render();}catch(e){toast(e.message);}}
  const oodContext=()=>({readonly:readonly()||busy,role,mark,render,modal,toast});
  function isPlanAction(button){
    return button.matches('[data-edit-case],#manageDecisionRules,#applyExample,[data-rule-submit],[data-rule-confirm],[data-rule-withdraw],[data-rule-action],[data-rule-load],[data-rule-copy],#saveCaseParameters');
  }
  async function handlePlanAction(b){
    if(b.dataset.editCase){editCase(b.dataset.editCase);return;}
    if(b.id==='manageDecisionRules'){RegGaugeDecisionRuleUI.manager(d,role,modal);return;}
    if(readonly())return;
    if(b.id==='applyExample'){applyExample();return;}
    if(b.dataset.ruleSubmit){try{RegGaugeDecisionRules.transition(b.dataset.ruleSubmit,'submit',role);RegGaugeDecisionRuleUI.manager(d,role,modal);}catch(e){$('ruleManagerError').textContent=e.message;}return;}
    if(b.dataset.ruleConfirm||b.dataset.ruleWithdraw){const id=b.dataset.ruleConfirm||b.dataset.ruleWithdraw,action=b.dataset.ruleConfirm?'confirm':'withdraw';modal(action==='confirm'?'登记规则版本确认记录':'撤回规则版本',RegGaugeDecisionRuleUI.detail(RegGaugeDecisionRules.get(id))+'<label class="flow-field"><span>确认依据编号 / 文件版本，或撤回原因</span><textarea id="ruleConfirmationEvidence"></textarea></label><p id="ruleActionError" class="form-error" role="alert"></p>',`<button data-dialog-close>取消</button><button data-rule-action="${action}" data-rule-id="${id}" class="primary">保存记录</button>`);return;}
    if(b.dataset.ruleAction){try{RegGaugeDecisionRules.transition(b.dataset.ruleId,b.dataset.ruleAction,role,$('ruleConfirmationEvidence').value);mark();RegGaugeDecisionRuleUI.manager(d,role,modal);render();}catch(e){$('ruleActionError').textContent=e.message;}return;}
    if(b.dataset.ruleLoad||b.dataset.ruleCopy){const rule=RegGaugeDecisionRules.get(b.dataset.ruleLoad||b.dataset.ruleCopy),id=rule.definition.caseId,c=W.caseById(id);if(!d.selected.includes(id)){toast('请在包含该用例的配置中修改此规则');return;}const cfg=W.clone(d.caseConfigs[id]||W.defaults(c,d));RegGaugeDecisionRules.bind(cfg,rule);cfg.decisionMode='draft';cfg.ruleDraftName=rule.definition.name;cfg.ruleDraftRef=b.dataset.ruleLoad?rule.id:'';cfg.ruleParentRef=b.dataset.ruleCopy?rule.id:'';cfg.ruleRef='';cfg.ruleSnapshot=null;editCase(id,cfg);return;}
    if(b.id==='saveCaseParameters'){
      const form=$('caseParameterForm'),invalid=[...form.querySelectorAll('[required]')].find(el=>!el.value.trim());if(invalid){const details=invalid.closest('details');if(details)details.open=true;invalid.focus();invalid.reportValidity();return;}
      const cfg=editing.cfg,mode=$('caseDecisionMode').value,selected=[...form.querySelectorAll('[data-metric-select]:checked')].map(el=>el.dataset.metricSelect),thresholds=Object.fromEntries([...form.querySelectorAll('[data-metric-threshold]')].filter(el=>selected.includes(el.dataset.metricThreshold)&&el.value.trim()).map(el=>[el.dataset.metricThreshold,Number(el.value)]));
      if(editing.id.startsWith('TC-ROB')&&!$('flowDialogBody').querySelector('[data-case-level]:checked')){
        $('caseParameterError').textContent='请至少选择一个扰动等级。';return;
      }
      if(!selected.length){const error=$('caseParameterError');error.textContent='至少选择一项评价指标。';return;}
      cfg.selectedMetrics=selected;cfg.thresholds=thresholds;cfg.decisionMode=mode;
      if(mode==='approved'){const error=RegGaugeDecisionRules.validate(d,W.caseById(editing.id),cfg);if(error){$('caseParameterError').textContent=error;return;}}
      if(mode==='draft'){try{const rule=await RegGaugeDecisionRules.saveDraft(d,W.caseById(editing.id),cfg,$('caseRuleDraftName').value,role);cfg.ruleDraftRef=rule.id;cfg.ruleDraftName=rule.definition.name;cfg.ruleRef='';cfg.ruleSnapshot=null;}catch(e){$('caseParameterError').textContent=e.message;return;}}
      cfg.overrides=Object.fromEntries([...form.querySelectorAll('[data-param-override]')].map(el=>[el.dataset.paramKey,el.checked]));cfg.fields=Object.fromEntries([...form.querySelectorAll('[data-param-name]')].filter(el=>!/随机种子/.test(el.dataset.paramName)).map(el=>[el.dataset.paramName,el.hasAttribute('data-fill-param')&&!cfg.overrides[el.dataset.paramName]?'':el.value.trim()]));cfg.levels=[...$('flowDialogBody').querySelectorAll('[data-case-level]:checked')].map(el=>Number(el.dataset.caseLevel));cfg.selectedMetrics=selected;cfg.thresholds=thresholds;cfg.metric=editing.metricDefs.find(m=>m.id===selected[0])?.name||'';cfg.metricVersion=W.TEMPLATE_VERSION;cfg.templateVersion=W.TEMPLATE_VERSION;cfg.decisionMode=mode;cfg.m=mode==='approved'?Number(thresholds[selected[0]]):null;cfg.decay=mode==='approved'&&thresholds['relative-degradation']!==undefined?Number(thresholds['relative-degradation']):null;if(mode!=='approved'){cfg.gateBasis='';cfg.gateVersion='';}cfg.gateApproved=false;cfg.configured=true;d.caseConfigs[editing.id]=cfg;mark();$('flowDialog').close();render();return;
    }
  }
  document.addEventListener('click',async e=>{
    const b=e.target.closest('button');if(!b||b.disabled)return;
    if(b.id.startsWith('oodx')||b.dataset.oodxSample){await RegGaugeOodConfiguration.click(b,d,oodContext());return;}
    if(b.hasAttribute('data-dialog-close')){$('flowDialog').close();return;}
    if(b.id==='dialogConfirm'){dialogAction?.();return;}
    if(b.id==='discardFlow'){dirty=false;dialogAction?.();return;}
    if(b.id==='saveFlowLeave'){if(save(false))dialogAction?.();else $('leaveSaveError').textContent='未能保存，请检查本机存储后重试。';return;}
    if(b.dataset.showRun){showExecution(b.dataset.showRun);return;}
    if(b.hasAttribute('data-show-config')){lastDetailView=screen;screen='config';step=5;history.replaceState(null,'',W.url({run:record.snapshot.runId,view:'config',step,role,returnView:lastDetailView}));render();$('main').focus({preventScroll:true});scrollTo(0,0);return;}
    if(b.dataset.analyzeUnit){showExecution('diagnosis',{unit:Number(b.dataset.analyzeUnit)});$(d.executionMode==='dataset'?'dsmUnit':'svmUnit')?.focus({preventScroll:true});return;}
    if(b.dataset.resultFilter){resultFilter=b.dataset.resultFilter;render();document.querySelector('[data-result-filter="'+resultFilter+'"]')?.focus({preventScroll:true});return;}
    if(b.hasAttribute('data-view-run-phase')){phaseDetail(Number(b.dataset.viewRunPhase));return;}
    if(b.dataset.datasetJump){const target=$(b.dataset.datasetJump);target?.focus({preventScroll:true});target?.scrollIntoView({behavior:'auto',block:'start'});return;}
    if(b.id==='oodPrevPage'||b.id==='oodNextPage'){oodPage=Math.max(0,oodPage+(b.id==='oodNextPage'?1:-1));render();$('oodScope')?.focus({preventScroll:true});return;}
    if(b.dataset.caseSource){showCaseSource(b.dataset.caseSource);return;}
    if(isPlanAction(b)){await handlePlanAction(b);return;}
    if(b.dataset.flowStep){goStep(Number(b.dataset.flowStep));return;}
    if(b.dataset.errorStep){step=d.caseLocked&&Number(b.dataset.errorStep)===2?1:Number(b.dataset.errorStep);issues=[];render();return;}
    if(b.id==='previousStep'){goStep(adjacentStep(-1));return;}
    if(b.id==='nextStep'){goStep(adjacentStep(1));return;}
    if(b.dataset.runReport){const action=RegGaugeRunReportAction.resolve(T.getRun(b.dataset.runReport),role,b.dataset.reportCase,b.hasAttribute('data-report-diagnostic'));if(action?.href&&!action.disabled)leave(action.href);return;}
    if(b.id==='exportSnapshot'){download(record.snapshot.runId+'-配置与示例结果.json',{snapshot:record.snapshot,runtime:record.runtime,results:W.completedUnits(record).map(u=>W.resultFor(record,u))});return;}
    if(b.id==='exportResults'){const units=W.completedUnits(record).map(u=>W.resultFor(record,u));download(record.snapshot.runId+'-示例结果.csv','\uFEFF示例数据（非模型实测）\n用例编号,单元,等级,指标结果与门槛,相对变化(%),判定状态,门槛依据\n'+units.map(u=>[u.caseId,u.id,u.level||0,u.metricResults.map(m=>`${m.name}=${m.value} ${m.unit}${m.threshold===null||m.threshold===undefined?'':` ${m.direction==='min'?'≥':'≤'} ${m.threshold}`}`).join('；'),u.drop,u.verdict,u.decisionMode==='approved'?`${u.gateBasis} ${u.gateVersion}`:'无已批准门槛'].join(',')).join('\n'),'text/csv');return;}
    if(b.id==='reviewResults'){reviewDialog();return;}
    if(role==='viewer')return;
    if(b.id==='saveReview'){const note=$('reviewNote').value.trim();if(!note){$('reviewError').textContent='请填写复核说明';$('reviewNote').focus();return;}const previous=record.runtime,runtime={...previous,reviewNote:note,reviewed:record.snapshot.cases.length,
      reviewAuthor:T.localDemo?RegGaugeLive.session.user.name:role,reviewedAt:new Date().toISOString()};
      if(!T.saveRuntime(record.snapshot,runtime,previous)){$('reviewError').textContent='运行记录已变化，请重新打开';return;}
      record={...record,runtime};$('flowDialog').close();render();return;}
    if(b.hasAttribute('data-rerun')){if(blackout()){location.assign(setupUrl());return;}b.disabled=true;try{const next=W.rerun(record,role);location.href=W.url({run:next.snapshot.runId,view:'run',role});}catch(e){b.disabled=false;modal('暂时无法再次执行',`<p role="alert">${esc(e.message)}</p><p>历史结果继续保留，可处理问题后再次执行，或修改配置。</p>`,'<button data-dialog-close>关闭</button><button data-copy-run class="primary">修改配置</button>');}return;}
    if(b.hasAttribute('data-copy-run')||b.hasAttribute('data-edit-snapshot-step')){
      const reason=configurationEditReason();if(reason){toast(reason);return;}
      if(T.localDemo){
        location.href=RegGaugeImageRobustness.editDemoURL(record,role);
        return;
      }
      try{const target=Number(b.dataset.editSnapshotStep)||(screen==='config'?step:1),copy=W.copyTask(record,role);location.href=W.url({task:copy.taskId,step:target,role});}catch(e){toast(e.message);}return;
    }
    if(b.id==='animateDemoRun'){command('animate');return;}if(b.id==='pauseRun'){command('pause');return;}if(b.id==='resumeRun'){command('resume');return;}
    if(b.id==='finishDemoRun'){command('finish');$('demoTools').open=false;return;}
    if(b.id==='stopRun'){confirm('终止本次演示运行','<p>终止后保留已完成单元，但不生成整次测试的完整判定。需要重测时可点击“再次执行”，创建独立运行并保留本次记录。</p>','确认终止',()=>{$('flowDialog').close();command('stop');});return;}
    if(readonly())return;
    if(b.dataset.mode){
      const mode=b.dataset.mode;
      if(!canChooseMode(mode)){toast('当前用例不支持该方式');return;}
      changeMode(mode);
      return;
    }
    if(b.dataset.asset){chooseAsset(b.dataset.asset);return;}
    if(b.dataset.removeCase){d.selected=d.selected.filter(id=>id!==b.dataset.removeCase);mark();render();return;}
    if(b.id==='selectTypical'){const ids=d.executionMode==='dataset'?['TC-ACC-02','TC-ROB-01']:['TC-ROB-01'];d.selected=ids.filter(id=>!W.compatibility(W.caseById(id),d));mark();render();return;}
    if(b.id==='clearCaseFilters'){caseSearch='';caseTemplate='all';onlyAvailable=false;render();return;}
    if(b.id==='saveDraft'){save();return;}
    if(b.id==='checkInput'){await checkInput();return;}if(b.id==='preflight'){await preflight();return;}if(b.id==='startTest'){startConfirm();return;}
    if(b.id==='excludeMissing'){d.dataset.scope='valid';mark(true);render();$('excludeReason').focus();return;}
    if(b.id==='registerDataset'){registerDialog();return;}
    if(b.id==='downloadManifest'||b.hasAttribute('data-download-manifest')){download('数据集样本清单模板.json',W.manifestTemplate());return;}
    if(b.id==='registerManifest'){const file=$('manifestFile').files[0];if(!file){$('manifestError').textContent='请先选择 JSON 清单文件';return;}b.disabled=true;try{const a=await W.registerManifest(file,d.project);$('flowDialog').close();chooseAsset(a.id);toast('清单已登记，下一步确认映射并执行数据检查');}catch(error){$('manifestError').textContent=error.message;b.disabled=false;}return;}

  });
  function input(e){const el=e.target;if(readonly()||busy)return;
    if(RegGaugeOodConfiguration.input(el,d,oodContext()))return;
    if(el.id==='flowCaseSearch'){caseSearch=el.value;if(!e.isComposing)$('flowCaseTable').innerHTML=casesTable();return;}
    if(el.id==='flowName'){d.name=el.value;mark();return;}
    if(el.id==='excludeReason'){d.dataset.excludeReason=el.value;mark(true);return;}
    if(el.dataset.policyProtocol!==undefined){const config=currentMappingConfig();const classId=el.dataset.policyProtocol,caseId=el.dataset.policyCase;config.specialHandling[classId]??={};config.specialHandling[classId][caseId]??={mode:'ignore',protocol:''};config.specialHandling[classId][caseId].protocol=el.value;config.mappingConfirmed=false;if($('mappingConfirmed'))$('mappingConfirmed').checked=false;Object.values(d.caseConfigs).forEach(c=>c.configured=false);mark(true);return;}
    if(el.id==='flowSeed'){d.seed=el.value===''?'':Number(el.value);mark();return;}
    if(el.id==='oodReferenceDescription'){d.ood.referenceDescription=el.value;mark(true);return;}
    if(el.id==='oodReferenceEvidence'){d.ood.referenceEvidence=el.value;mark(true);return;}
    const numeric={dataStart:['dataset','start'],dataEnd:['dataset','end'],simDuration:['simulation','duration']}[el.id];if(numeric){d[numeric[0]][numeric[1]]=el.value===''?'':Number(el.value);mark(true);}
  }
  document.addEventListener('input',input);document.addEventListener('compositionend',input);
  function changeEditorField(el){
    if(el.id==='caseDecisionMode'){editing.cfg.selectedMetrics=[...document.querySelectorAll('[data-metric-select]:checked')].map(el=>el.dataset.metricSelect);editing.cfg.thresholds=Object.fromEntries([...document.querySelectorAll('[data-metric-threshold]')].filter(el=>el.value.trim()).map(el=>[el.dataset.metricThreshold,Number(el.value)]));RegGaugeDecisionRuleUI.sync(editing);return true;}
    if(el.id==='caseRuleVersion'){const rule=RegGaugeDecisionRules.get(el.value);if(rule)RegGaugeDecisionRules.bind(editing.cfg,rule);else {editing.cfg.ruleRef='';editing.cfg.ruleSnapshot=null;}RegGaugeDecisionRuleUI.sync(editing);return true;}
    if(el.dataset.metricSelect){const gate=document.querySelector(`[data-metric-gate="${el.dataset.metricSelect}"]`);if(gate)gate.hidden=!el.checked||!['approved','draft'].includes($('caseDecisionMode').value);return true;}
    if(el.dataset.caseLevel){const level=Number(el.dataset.caseLevel),levels=editing.cfg.levels||[];editing.cfg.levels=el.checked?[...new Set([...levels,level])]:levels.filter(v=>v!==level);return true;}
    if(el.dataset.paramOverride!==undefined){const target=$('caseParameterForm').querySelector(`[data-param-field=\"${el.dataset.paramOverride}\"]`);if(target){target.disabled=!el.checked;target.required=el.checked;if(el.checked)target.focus();}return true;}
    return false;
  }
  document.addEventListener('change',e=>{
    const el=e.target;
    if(el.id==='demoRole'){role=el.value;render();return;}
    if(el.id.startsWith('oodx')||Object.keys(el.dataset).some(key=>key.startsWith('oodx'))){RegGaugeOodConfiguration.change(el,d,oodContext());return;}
    if(readonly()||busy)return;
    if(['dataStart','dataEnd','excludeReason'].includes(el.id)){requestAnimationFrame(()=>{const focusId=document.activeElement?.id;render();if(focusId)$(focusId)?.focus({preventScroll:true});});return;}
    if(el.id==='flowProject'){
      const project=el.value;if(project===d.project)return;
      const apply=()=>{const newDraft=W.fresh(project,d.executionMode);d=newDraft;d.owner=role==='engineer'?'测试工程师 B':'测试负责人 A';d.name=P.name(project)+' · '+W.modeLabel(d.executionMode);mark();step=1;render();};
      confirm('更换所属项目','<p>将新建该项目的测试草稿，重新选择模型、用例和数据。当前已保存草稿仍保留。</p>','更换项目',()=>{$('flowDialog').close();apply();});render();return;
    }
    if(el.dataset.model){d.model=el.dataset.model;d.adapter=el.dataset.adapter;if(!d.caseLocked)d.selected=d.selected.filter(id=>!W.compatibility(W.caseById(id),d));d.caseConfigs={};d.dataset.mappingConfirmed=false;Object.values(d.dataset.additionalClassMappings||{}).forEach(config=>config.mappingConfirmed=false);d.ood=W.defaultOod();mark(true);render();return;}
    if(el.dataset.caseSelect){if(el.checked&&!d.selected.includes(el.dataset.caseSelect))d.selected.push(el.dataset.caseSelect);else if(!el.checked)d.selected=d.selected.filter(id=>id!==el.dataset.caseSelect);mark();render();return;}
    if(el.id==='flowCaseTemplate'){caseTemplate=el.value;render();return;}
    if(el.id==='onlyAvailable'){onlyAvailable=el.checked;render();return;}
    if(el.id==='classMappingAsset'){mappingAssetId=el.value;render();return;}
    if(el.id==='mappingConfirmed'){currentMappingConfig().mappingConfirmed=el.checked;mark(true);render();return;}
    if(el.dataset.classMap!==undefined){const config=currentMappingConfig();const classId=el.dataset.classMap;config.mapping[classId]=el.value;if(el.value===W.SPECIAL_MAPPING){config.specialHandling[classId]??={};}else delete config.specialHandling[classId];config.mappingConfirmed=false;Object.values(d.caseConfigs).forEach(c=>c.configured=false);mark(true);render();return;}
    if(el.dataset.policyMode!==undefined){const config=currentMappingConfig();const classId=el.dataset.policyMode,caseId=el.dataset.policyCase;config.specialHandling[classId]??={};config.specialHandling[classId][caseId]={mode:el.value,protocol:el.value==='ignore'?(config.specialHandling[classId][caseId]?.protocol||''):''};config.mappingConfirmed=false;Object.values(d.caseConfigs).forEach(c=>c.configured=false);mark(true);render();return;}
    if(el.id==='oodReferenceType'){d.ood.referenceType=el.value;d.ood.sampleStatus={};d.ood.scopeAcknowledged=false;d.ood.trainingUnknownAcknowledged=false;d.ood.assessment='impact';mark(true);render();return;}
    if(el.id==='oodReferenceDataset'){d.ood.referenceDatasetId=el.value;d.ood.sampleStatus={};d.ood.scopeAcknowledged=false;mark(true);render();return;}
    if(el.id==='oodScopeAcknowledged'){d.ood.scopeAcknowledged=el.checked;mark(true);render();return;}
    if(el.id==='oodTrainingUnknownAcknowledged'){d.ood.trainingUnknownAcknowledged=el.checked;mark(true);render();return;}
    if(el.id==='oodAssessment'){if(d.ood.assessment!==el.value)for(const [id,cfg] of Object.entries(d.caseConfigs))if(id.startsWith('TC-OOD'))cfg.configured=false;d.ood.assessment=el.value;if(el.value==='recognition'&&W.modelBinding(d)?.config?.oodOutput==='reject')d.ood.recognition.thresholdMode='reject';mark(true);render();return;}
    if(el.dataset.oodSampleStatus){d.ood.sampleStatus[el.dataset.oodSampleStatus]=el.value;mark(true);render();return;}
    if(editing&&changeEditorField(el))return;
    if(el.dataset.level){const level=Number(el.dataset.level);d.levels=el.checked?[...new Set([...d.levels,level])]:d.levels.filter(v=>v!==level);mark();render();return;}
    if(el.id==='flowRepeat'){d.repeat=Number(el.value);mark();render();return;}
    const key={dataSplit:['dataset','split'],dataScope:['dataset','scope'],simEnvironment:['simulation','environment'],simMap:['simulation','map'],simScene:['simulation','scene'],simWeather:['simulation','weather'],simControl:['simulation','control'],simDelta:['simulation','fixedDelta'],simHz:['simulation','sensorHz']}[el.id];
    if(key){d[key[0]][key[1]]=['fixedDelta','sensorHz'].includes(key[1])?Number(el.value):el.value;mark(true);render();document.getElementById(el.id)?.focus({preventScroll:true});}
  });
  // Window capture precedes the shared navigation handler so unsaved edits are protected.
  window.addEventListener('click',e=>{
    const a=e.target.closest('a[href]'),nav=e.target.closest('.global-nav [data-nav]');if(!a&&!nav)return;if(a?.hasAttribute('download'))return;
    let target;if(nav)target=({'首页':P.home,'工作台':P.hall,'知识库':P.knowledge,'结果与报告':P.center,'系统管理':P.system}[nav.dataset.nav]||P.hall)(role);else if(a.getAttribute('href').startsWith('#'))return;else target=a.href;
    e.preventDefault();e.stopImmediatePropagation();leave(target);
  },true);
  $('flowDialog').addEventListener('close',()=>{editing=null;dialogAction=null;if(completionPending){completionPending=false;showExecution('results',{automatic:true});}else if(opener?.isConnected)opener.focus({preventScroll:true});});
  window.addEventListener('beforeunload',e=>{if(dirty&&!readonly()){e.preventDefault();e.returnValue='';}});
  setInterval(()=>{
    if(!record||record.runtime.run!=='RUNNING'||!T.getRun(record.snapshot.runId))return;
    const p=W.progress(record.runtime);
    if(p>=1){try{
      if(T.localDemo&&role==='viewer'){record={...record,runtime:{...record.runtime,run:'SUCCEEDED',elapsed:record.runtime.duration}};}
      else record=W.updateRun(record,'tick');
      completeNavigation();
    }catch{}}else if(screen!=='config'){
      const completed=W.completedUnits(record).length;
      if(completed!==visibleCompleted&&!document.querySelector('dialog[open]')){refreshLiveView();return;}
      if(screen==='run'){
        if($('flowPercent'))$('flowPercent').textContent=Math.round(p*100)+'%';if($('flowProgress'))$('flowProgress').value=p;
        if($('flowCurrentStage'))$('flowCurrentStage').textContent=runPhases()[Math.min(runPhases().length-1,Math.floor(p*runPhases().length))];
        if($('flowCompletedUnits'))$('flowCompletedUnits').textContent=completed+' / '+record.snapshot.units.length+' 已完成';
        const phase=Math.floor(p*runPhases().length),list=$('workspacePhaseList');
        if(list&&list.dataset.phase!==String(phase)){const focus=document.activeElement?.dataset.viewRunPhase;list.innerHTML=phaseList();list.dataset.phase=String(phase);if(focus!==undefined)document.querySelector('[data-view-run-phase="'+focus+'"]')?.focus({preventScroll:true});}
        refreshUnitProgress();RegGaugeExecutionPreview.refresh();
      }
    }
  },800);
  window.addEventListener('reggauge-back',e=>{e.detail.handled=true;if(screen==='config'&&d.submitted){showExecution(lastDetailView||defaultRunView());return;}if(screen==='config'&&step>stepOrder()[0]){goStep(adjacentStep(-1));return;}if(screen==='diagnosis'){showExecution('results');return;}leave(screen==='config'||screen==='run'?P.cases(d.project,role):e.detail.target);});
  function refreshReportActions(){
    document.querySelectorAll('[data-run-report]').forEach(button=>{
      const action=record?executionReportAction():null;
      if(action){button.textContent=action.label;button.disabled=action.disabled;button.title=action.title;}
    });
  }
  function refreshCurrentRun(){
    if(record&&!T.getRun(record.snapshot.runId)){
      if($('flowDialog').open)$('flowDialog').close();
      $('main').innerHTML=`<section class="panel flow-empty"><h1>来源运行不可用</h1><p>请返回历史运行确认记录；已有报告的冻结内容继续保留。</p><a href="${esc(P.cases(d.project,role))}">返回项目用例</a></section>`;record=null;return;
    }
    refreshReportActions();
  }
  document.addEventListener('pointerdown',e=>{
    const info=$('executionInfo');if(info?.open&&!info.contains(e.target))info.open=false;
  });
  document.addEventListener('keydown',e=>{
    const info=$('executionInfo');if(e.key==='Escape'&&info?.open&&!document.querySelector('dialog[open]')){e.preventDefault();info.open=false;$('executionInfoToggle')?.focus({preventScroll:true});return;}
    if(!e.target.matches('.workspace-tabs [role="tab"]')||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
    const tabs=[...document.querySelectorAll('.workspace-tabs [role="tab"]:not(:disabled)')],index=tabs.indexOf(e.target),next=e.key==='Home'?0:e.key==='End'?tabs.length-1:(index+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;
    e.preventDefault();showExecution(tabs[next].dataset.showRun);
  });
  window.addEventListener('reggauge-analysis-unit',e=>{diagnosticUnit=e.detail.unit;if(screen==='diagnosis')history.replaceState(null,'',W.url({run:record.snapshot.runId,role,view:screen,unit:diagnosticUnit}));});
  window.addEventListener('popstate',()=>{if(!record)return;const params=new URLSearchParams(location.search);if(T.localDemo)params.set('view',params.get('panel')||'run');screen=['run','results','diagnosis','config'].includes(params.get('view'))?params.get('view'):defaultRunView();diagnosticUnit=Number(params.get('unit'))||diagnosticUnit;if(screen==='config')step=Number(params.get('step'))||5;render();});
  window.addEventListener('pageshow',refreshCurrentRun);
  window.addEventListener('storage',e=>{
    if(T.localDemo&&record&&(e.key===null||e.key===T.KEY+record.snapshot.runId)){
      const latest=T.getRun(record.snapshot.runId);
      if(!latest){refreshCurrentRun();return;}
      record=latest;
      if(isTerminal())completeNavigation();else render();
    }else if(e.key===null||[T.KEY,RegGaugeReports.KEY].includes(e.key))refreshCurrentRun();
  });
  render();
})();
