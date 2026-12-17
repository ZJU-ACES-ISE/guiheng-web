'use strict';

window.RegGaugeImageRobustness=(()=>{
  const $=id=>document.getElementById(id);
  const esc=value=>RegGaugeProjects.esc(value);
  const sensorKind='sensor-blackout-dataset',kinds=['image-robustness',sensorKind];
  // TC-SEN-01 has a separate static-image blackout branch; it uses the same checked detection pipeline.
  const sensorCase=(live,code)=>{
    const sensor=live?.sensorDataset;
    return sensor?.executionSupported===true&&sensor.kind===sensorKind&&sensor.caseId===code?
      {caseId:code,name:RegGaugeTesting.caseById(code)?.name||'相机黑屏故障测试',kind:sensorKind}:undefined;
  };
  const supported=(live,code)=>{
    const item=live?.robustness?.cases?.find(entry=>entry.caseId===code);
    return item?{...item,kind:'image-robustness'}:sensorCase(live,code);
  };
  function profile(live,code){
    if(sensorCase(live,code)){
      const sensor=live.sensorDataset,levels=(sensor.levels||[]).map(level=>level.severity).filter(Number.isInteger);
      return {kind:sensorKind,severityRange:levels.length?[Math.min(...levels),Math.max(...levels)]:[1,5],
        maxImages:sensor.maxImages,levels:sensor.levels||[],defaults:sensor.defaults||{},coverage:sensor.coverage};
    }
    const robustness=live?.robustness;
    return {kind:'image-robustness',severityRange:robustness?.severityRange||[1,5],maxImages:robustness?.maxImages,
      levels:robustness?.extensions?.levels||[],defaults:{},coverage:null};
  }
  const isRun=run=>kinds.includes(run?.snapshot?.caseSuite?.kind)||kinds.includes(run?.resultSummary?.evaluationDomain);
  const isSensorRun=run=>run?.snapshot?.caseSuite?.kind===sensorKind||run?.resultSummary?.evaluationDomain===sensorKind;
  const available=(live,code)=>(live.bindings||[]).filter(binding=>binding.projectId===live.projectId&&binding.reuseAllowed&&
    binding.readiness?.valid===true&&!binding.disabled&&binding.sampleCount>0&&binding.sampleCount<=profile(live,code).maxImages);
  const bindingName=binding=>[binding.modelName,binding.modelVersionLabel].filter(Boolean).join(' ');
  const configURL=(project,code,role,fromRun,modelVersion)=>RegGaugeTesting.url({
    project,case:code,role,view:'robustness',...(fromRun?{fromRun}:{}),...(modelVersion?{modelVersion}:{}),
  });
  const problemText=problem=>[problem?.message||'操作失败',problem?.code,
    problem?.traceId&&'追踪编号 '+problem.traceId].filter(Boolean).join(' · ');
  const limits=(live,code)=>`选择已通过预运行的二维检测绑定。每次使用绑定内全部样本，最多 ${profile(live,code).maxImages??'—'} 张。`;
  const conditionDetail=condition=>condition.parameters?.radius_px!=null?'圆盘半径 '+condition.parameters.radius_px+' 像素':
    condition.parameters?.gain!=null?'信号增益 '+condition.parameters.gain+(Number(condition.parameters.gain)===0?'（全黑）':''):condition.branch;

  function editDemoURL(record,role){
    const request=new URLSearchParams({project:record.snapshot.projectId,case:record.snapshot.cases[0].id,
      view:'robustness',role,copyDemo:record.snapshot.runId});
    return RegGaugeProjects.withUIVersion('testing.html?'+request);
  }
  async function mount(live,connectPlan){
    const {api,projectId,role}=live,P=RegGaugeProjects,main=$('main');
    const viewParts=RegGaugeDatasetFlowView;
    const query=new URLSearchParams(location.search),code=query.get('case');
    const isRetest=query.has('fromRun')||query.has('copyDemo');
    const openCaseSelection=!isRetest&&query.get('chooseCase')==='1';
    const back=`<a class="flow-back-button" href="${esc(P.cases(projectId,role))}">← 返回项目用例</a>`;
    P.selectGlobal('工作台');
    const destinations={'首页':P.home,'工作台':P.hall,'知识库':P.knowledge,'结果与报告':P.center,'系统管理':P.system};
    document.addEventListener('click',event=>{
      const button=event.target.closest('button[data-nav]');
      const destination=destinations[button?.dataset.nav];
      if(destination)void window.RegGaugeNavigate(destination(role),button);
    });
    const test=supported(live,code),sensor=test?.kind===sensorKind,suite=profile(live,code);
    main.innerHTML=`<div class="flow-config-header">${back}<div class="flow-config-title"><h1>${sensor?'相机黑屏数据集测试':'图像鲁棒性测试'}</h1></div></div>`;
    const account=live.session.user.id;
    const projectCases=live.plans.get(projectId)?.items||[];
    const blocked=live.robustnessProblem?problemText(live.robustnessProblem):!test?'后端能力列表中当前没有此项数据集测试。':
      !projectCases.some(row=>row.test_case.case_no===code)?'请先将此用例加入项目。':'';
    if(blocked){
      main.insertAdjacentHTML('beforeend',`<section class="panel flow-run-panel"><p role="alert">${esc(blocked)}</p></section>`);
      return;
    }

    const options=available(live,code);
    const catalogCase=RegGaugeTesting.caseById(code);
    const title=catalogCase?.name||test.name;
    const simulationApplicable=RegGaugeTesting.applicableModes(code).includes('simulation');
    let mode=code==='TC-SEN-01'&&simulationApplicable&&query.get('mode')==='simulation'?'simulation':'dataset';
    const modeLabel=()=>mode==='dataset'?'数据集测试':'仿真测试';
    const stepsForMode=()=>[[1,'执行方式与模型'],
      ...(mode==='dataset'?[[2,'选择测试用例']]:[]),
      [3,mode==='dataset'?'数据与标注':'仿真场景准备'],
      [4,'参数与判定'],[5,'检查并启动'],
    ];
    const defaultName=()=>title+' · '+modeLabel();
    const [min,max]=suite.severityRange;
    const severityLevels=Array.from({length:max-min+1},(_,i)=>min+i);
    const defaultSeverity=Math.min(Math.max(suite.defaults.severity??3,min),max);
    const defaultSeed=suite.defaults.seed??42,defaultIou=suite.defaults.iouThreshold??0.5;
    const carriedBinding=openCaseSelection?options.find(b=>b.bindingId===query.get('preferredBinding')):null;
    let initial={name:defaultName(),binding:carriedBinding?.bindingId||options.find(b=>b.modelVersionId===query.get('modelVersion'))?.bindingId||options[0]?.bindingId,
      severity:defaultSeverity,seed:defaultSeed,iouThreshold:defaultIou,confirmScope:false};
    let checked=null,pending=null,busy='',failure='',submitting=false,fromDatasetRun=false;
    try{
      pending=api.pendingRobustness(projectId,account,code);
      if(pending)initial={...pending.values,binding:pending.values.bindingId};
      else if(query.has('fromRun')){
        const old=await api.run(query.get('fromRun'));
        const suite=old.snapshot?.caseSuite;
        if(old.projectId!==projectId||!isRun(old)||!suite?.caseIds?.includes(code))throw Error('无法读取此用例的运行配置。');
        const severity=suite.conditions?.find(condition=>condition.case_id===code&&severityLevels.includes(condition.severity))?.severity;
        initial={...initial,name:(old.snapshot?.configuration?.name||title).slice(0,74)+' · 复测',binding:suite.bindingId,
          severity:severity>=min&&severity<=max?severity:initial.severity,
          seed:suite.seed??initial.seed,iouThreshold:suite.manifest?.config?.iou_threshold??initial.iouThreshold};
        fromDatasetRun=true;
      }
    }catch(error){
      failure=problemText(error);
      if(!query.has('fromRun')){
        main.insertAdjacentHTML('beforeend',`<section class="panel flow-run-panel"><p role="alert">${esc(failure)}</p></section>`);
        return;
      }
    }

    // A saved preview belongs to this account, project, case and source run.
    const storageKey='guiheng.robustness.draft.v1.'+JSON.stringify([account,projectId,code,query.get('fromRun')||'',query.get('modelVersion')||'',...(query.has('copyDemo')?[query.get('copyDemo')]:[])]);
    let lastSaved=null,restored=null,dirtyDraft=false;
    if(!pending){
      try{
        lastSaved=localStorage.getItem(storageKey);
        let saved=lastSaved&&JSON.parse(lastSaved);
        if(!saved&&query.has('copyDemo')){
          const local=RegGaugeTasks.forSimulation().getRun(query.get('copyDemo'));
          if(!local||!local.snapshot.cases.some(c=>c.id===code))throw Error('当前项目找不到这条演示运行。');
          saved={...local.snapshot.workflowDraft.editorDraft,schema:1,id:'TASK-CFG-'+crypto.randomUUID().toUpperCase(),mode:'simulation',step:1,sceneCheck:null};
        }
        const oldStep=saved?.schema===1&&[1,2,3,4].includes(saved.step);
        const newStep=saved?.schema===2&&[1,2,3,4,5].includes(saved.step);
        if(typeof saved?.id==='string'&&(oldStep||newStep)){
          restored={...saved,step:oldStep&&saved.step>1?saved.step+1:saved.step};
          if(!openCaseSelection&&saved.mode==='simulation'&&simulationApplicable)mode='simulation';
          initial={...initial,name:typeof saved.name==='string'?saved.name.slice(0,80):initial.name,
            binding:saved.binding??initial.binding,severity:saved.severity??initial.severity,
            seed:saved.seed??initial.seed,iouThreshold:saved.iou??initial.iouThreshold,confirmScope:false};
        }
      }catch(error){failure='无法读取本机草稿：'+error.message;}
    }
    let datasetSelected=!!pending||(restored?
      (Object.hasOwn(restored,'datasetSelected')?restored.datasetSelected===true:!!restored.binding):fromDatasetRun);
    let inputHash=datasetSelected&&restored?.mode!=='simulation'?restored?.checkedInputHash:null;
    let inputError='';
    const datasetMetadata=new Map(), sampleDetails=new Map();
    const draftId=restored?.id||'TASK-CFG-'+crypto.randomUUID().toUpperCase();
    document.body.classList.add('execution-config-page');
    const modeCards=[
      ['dataset','数据集测试','固定样本 · 可重复评测','绑定数据版本与标注，配置样本范围和扰动，对比指标与失败样本。','▤'],
      ['simulation','仿真测试','动态场景 · 时序交互','绑定 CARLA 场景、传感器与运行条件；按模型能力选择感知或闭环测试。','⌘'],
    ];
    const template=catalogCase?.template||'图像/视频扰动模板';
    const templateVersion=RegGaugeTesting.TEMPLATE_VERSION;
    const parameterDefinitions=catalogCase?.parameters||[];
    const automaticParameters=parameterDefinitions.filter(parameter=>parameter.owner==='platform'||
      RegGaugeTesting.templateResolvedParameter(catalogCase,parameter));
    const measuredMetrics=['Precision','Recall','AP50'];
    const datasetCases=projectCases.flatMap(({test_case: row})=>{
      const offered=supported(live,row.case_no);
      const entry=RegGaugeTesting.caseById(row.case_no);
      if(!offered||offered.kind!==test.kind||entry&&!entry.modes.includes('dataset')&&row.case_no!==code)return [];
      return [{id:row.case_no,name:entry?.name||offered.name||row.name,template:entry?.template||'图像/视频扰动模板'}];
    });
    const canSwitchCase=()=>mode==='dataset'&&!isRetest&&!pending&&!busy&&!submitting&&role!=='viewer';
    const modelsUrl=esc(P.models(projectId,role));
    const compactId=id=>typeof id==='string'&&id.length>30?id.slice(0,8)+'…'+id.slice(-4):id;
    function modelOption(item){
      const picked=initial.binding===item.bindingId;
      const note=[compactId(item.adapterVersionId),'2D 目标检测','已通过样例预运行',
        item.sampleCount+' 张样本',compactId(item.datasetVersionId)].filter(Boolean).join(' · ');
      return `<label class="flow-model-option${picked?' selected':''}"><input type="radio" name="robustnessBinding" value="${esc(item.bindingId)}"
        ${picked?'checked':''} required><span><strong>${esc(item.modelName||'已登记模型')} <b>${esc(item.modelVersionLabel||'')}</b></strong>
        <small title="${esc([item.adapterVersionId,item.datasetVersionId,item.bindingId].filter(Boolean).join(' / '))}">${esc(note)}</small></span>
        <span class="flow-pill green">可用</span></label>`;
    }

    main.innerHTML=`<div class="flow-config-header">${back}
      <div class="flow-config-title"><h1 id="robustnessTitle">${esc(title)} · ${modeLabel()}</h1><div class="flow-config-meta"><span>${esc(P.name(projectId))}</span><span>${esc(code)}</span><span class="flow-pill neutral" id="robPreviewBadge" ${mode==='simulation'?'':'hidden'}>${code==='TC-SEN-01'?'CARLA 固定场景':'交互演示'}</span></div></div>
      <button type="button" id="saveDraft">保存草稿</button></div>
    <div class="flow-notice flow-record-context" data-draft-context="${esc(draftId)}">
      <strong>${pending?'正在确认既有提交':'当前是未提交的执行草稿'}</strong>
      <span>草稿编号：${esc(draftId)}。可在此调整数据、标注与参数，启动前不会覆盖当前结果。</span>
      <span id="robDraftFeedback" role="status" hidden></span></div>
    <div class="flow-errors" role="alert" id="robPlanErrors" tabindex="-1" hidden></div>
    <div class="flow-layout">
      <section class="panel flow-main-panel">
        <form id="robustnessForm">
          <fieldset id="robustnessFields" class="flow-step-content">
            <legend class="sr-only">测试配置</legend><section data-suite-panel="1">
            <div class="flow-section-heading"><h2>本次用例执行方式</h2><p>此处修改仅应用于当前执行配置。</p></div>
            <div class="flow-mode-grid" role="group" aria-label="测试方式">${modeCards.map(([id,label,kicker,desc,icon])=>{
              const applicable=id==='dataset'||simulationApplicable;
              return `<button type="button" class="flow-mode-card${mode===id?' selected':''}" data-mode="${id}" aria-pressed="${mode===id}" ${applicable?'':'disabled'}>
                <span class="flow-mode-icon" aria-hidden="true">${icon}</span><span class="flow-mode-check" aria-hidden="true">${mode===id?'✓':''}</span>
                <strong>${label}</strong><span class="flow-mode-kicker">${kicker}</span><p>${applicable?desc:'本用例在当前项目仅支持数据集测试。'}</p>
                <span class="flow-mode-count">${applicable?'本用例适用':'本用例不适用'} <span>${mode===id?'本次已选':applicable?'选择此方式':'不适用'}</span></span></button>`;
            }).join('')}</div>
            <div class="flow-form-grid"><div class="flow-field"><span>所属项目</span><strong>${esc(P.name(projectId))}</strong><small>本次执行属于当前项目</small></div>
              <label class="flow-field"><span>测试名称 <em>*</em></span><input id="robustnessName" required maxlength="80" value="${esc(initial.name)}" placeholder="例如：道路检测模型 · 夜间数据回归"></label>
            </div><div class="flow-subsection"><div class="flow-section-heading"><h2>被测模型与契约</h2><a href="${modelsUrl}">管理模型与契约 ↗</a></div>
            ${options.length?`<div class="flow-model-list">${options.map(modelOption).join('')}</div>`:`<div class="flow-empty"><h3>项目还没有可选模型</h3><p>${esc(limits(live))}</p><a href="${modelsUrl}">前往模型与契约 ↗</a></div>`}
            <div id="robustnessContractNote" class="flow-inline-info" role="status"></div></div></section>
            <section data-suite-panel="2" id="robustnessCaseSelection">
              <div class="flow-section-heading"><div><h2 id="robustnessCaseHeading">选择本次测试用例</h2>
                <p>${isRetest?'本次复测沿用来源运行的测试用例。':sensor?'相机黑屏静态数据集评价每次只执行本用例。':'从当前项目中选择一条支持数据集执行的图像鲁棒性用例。参数模板随用例确定。'}</p></div>
                <span class="flow-pill blue">已选 1 条</span></div>
              <div class="flow-table-scroll flow-case-scroll" tabindex="0" role="region" aria-labelledby="robustnessCaseHeading">
                <table class="flow-table robustness-case-table"><thead><tr><th scope="col">测试用例</th><th scope="col">参数模板</th><th scope="col">选择状态</th></tr></thead>
                  <tbody>${datasetCases.filter(item=>canSwitchCase()||item.id===code).map(item=>`<tr ${item.id===code?'class="selected"':''}>
                    <th scope="row"><strong>${esc(item.name)}</strong><small>${esc(item.id)}</small><small class="robustness-case-template">${esc(item.template)}</small></th><td>${esc(item.template)}</td>
                    <td>${item.id===code?'<span class="flow-pill blue">✓ 已选择</span>':
                      `<button type="button" class="flow-link" data-rob-case-choice="${esc(item.id)}" aria-label="选择 ${esc(item.name)}">选择此用例 →</button>`}</td>
                  </tr>`).join('')}</tbody>
                </table>
              </div>
            </section>
            <section data-suite-panel="3">
              <div data-rob-dataset>
                <section id="robDatasetSelection" class="dataset-selection" tabindex="-1" aria-labelledby="robDatasetTitle">
                  <div class="flow-section-heading"><div><h2 id="robDatasetTitle">选择数据集版本</h2><p>固定数据与标注版本，让基准与扰动测试使用同一批样本。</p></div>
                    ${role==='viewer'?'':`<a id="robRegisterDataset" class="dataset-register" href="${modelsUrl}">＋ 登记新数据</a>`}</div>
                  <div class="dataset-input-requirement"><span>本次所需输入</span><strong>图像 · 目标检测</strong><span>样本与标注配对，基准与扰动共用所选运行绑定。</span></div>
                  <section id="robDatasetContract" class="flow-inherited-config" tabindex="-1"><div class="flow-section-heading"><div><h2>从模型契约继承 · 只读</h2><p>输入尺寸、颜色空间和预处理由模型接入统一维护。</p></div><span id="robContractBadge" class="flow-pill blue" hidden></span></div>
                    <dl><div><dt>输入</dt><dd id="robContractInput"></dd></div>
                      <div><dt>预处理</dt><dd id="robContractPreprocess"></dd></div>
                      <div><dt>契约来源</dt><dd id="robContractSource"></dd></div></dl>
                    <a id="robOpenContract" href="${modelsUrl}">查看或修订模型契约 ↗</a>
                  </section>
                  <div id="robDatasetLibrary" class="flow-table-scroll dataset-library" tabindex="0" role="region" aria-label="可用数据集版本">
                    <table class="flow-table"><thead><tr><th scope="col">数据集 / 版本</th><th scope="col">输入 / 标注格式</th><th scope="col">样本与配对</th><th scope="col">选择状态</th></tr></thead><tbody id="robDatasetRows"></tbody></table>
                  </div>
                  <div id="robDatasetEmpty" class="dataset-empty" hidden><div class="dataset-empty-main"><div><h3>暂无符合当前契约的数据版本</h3><p>在模型与契约中登记样本及标注，建立运行绑定并通过样例预运行后，可在这里选择。</p></div></div></div>
                </section>
                <section id="robDatasetScope" class="flow-subsection dataset-subsection" tabindex="-1" hidden>
                  <div class="flow-section-heading"><div><h2>样本范围与标注</h2><p>基准与扰动使用同一运行绑定内的全部样本。</p></div>
                    <span id="robDatasetScopeTitle" class="flow-pill neutral"></span></div>
                  <div class="flow-form-grid"><div class="flow-field"><span>样本范围</span><select disabled aria-label="样本范围"><option>绑定内全部样本</option></select></div></div>
                  <div id="robSamplePreview"></div>
                </section>
                <section id="robDatasetMapping" class="flow-subsection dataset-subsection" tabindex="-1" hidden>
                  <div class="flow-section-heading"><div><h2>类别映射</h2><p>沿用选定运行绑定的标注类别与模型输出映射。</p></div><span class="flow-pill neutral">从运行绑定继承</span></div>
                  <div id="robMappingRows"></div></section>
                <section id="robDatasetChecks" class="flow-input-check dataset-checks" tabindex="-1" aria-labelledby="robDatasetChecksTitle">
                  <div class="flow-section-heading"><div><h2 id="robDatasetChecksTitle">数据检查</h2><p id="robDatasetCheckHelp">选择数据集后，检查版本、样本、标注与类别映射。</p></div><button id="robCheckInput" type="button" aria-describedby="robDatasetCheckHelp" disabled>检查当前输入</button></div>
                  <div class="dataset-check-summary" role="status"><span id="robInputState" class="flow-pill neutral">等待选择数据集</span><span id="robInputDetail">完成数据准备后即可检查</span></div>
                  <div class="flow-table-scroll flow-check-results dataset-check-table" tabindex="0" role="region" aria-label="输入检查项目与结果"><table class="flow-table"><thead><tr><th scope="col">检查项目</th><th scope="col">状态</th><th scope="col">检查说明</th><th scope="col">操作</th></tr></thead><tbody id="robInputChecks"></tbody></table></div>
                </section>
              </div>
              <div data-rob-simulation id="robustnessScene" hidden>
                <div class="flow-section-heading"><div><h2>仿真场景准备</h2><p>${code==='TC-SEN-01'?'下方为草稿预览。实际仿真使用 CARLA 固定模型、路线和黑屏参数。':'沿用相同的用例与参数流程，输入来自仿真采集。'}</p></div><span class="flow-pill violet">${code==='TC-SEN-01'?'草稿预览':'CARLA 场景演示'}</span></div>
                <div class="flow-sim-preview"><div class="flow-road" aria-hidden="true"><i></i><i></i><i></i><span class="flow-car car-one"></span><span class="flow-car car-two"></span></div>
                  <div><strong id="robustnessSceneName"></strong><p>示意图 · 场景控制车辆，模型接收传感器输入。此处展示仿真场景配置预览。</p></div></div>
                <div class="flow-form-grid">
                  <label class="flow-field"><span>仿真环境</span><select id="simEnvironment"><option value="CARLA-DEMO">${code==='TC-SEN-01'?'CARLA 固定场景 · 草稿预览':'CARLA 演示环境 · 版本由登记记录固定'}</option></select></label>
                  <label class="flow-field"><span>地图</span><select id="simMap"><option value="Town04">Town04（示例）</option><option value="Town03">Town03（示例）</option></select></label>
                  <label class="flow-field"><span>场景模板</span><select id="simScene"><option value="straight-perception">直线路段感知</option><option value="junction-perception">交叉口感知</option></select></label>
                  <label class="flow-field"><span>天气档位</span><select id="simWeather"><option value="clear">晴天基准</option><option value="overcast">阴天</option><option value="rain">雨天</option><option value="fog">雾天</option></select></label>
                  <label class="flow-field"><span>车辆控制方式</span><select id="simControl"><option value="scenario">场景控制车辆 · 仅评价感知</option><option value="system" disabled>被测系统控制车辆 · 当前契约缺少控制接口</option></select></label>
                  <label class="flow-field"><span>同步步长（秒）</span><select id="simDelta"><option value="0.05">0.05</option><option value="0.1">0.1</option></select></label>
                  <label class="flow-field"><span>传感器采样频率（Hz）</span><select id="simHz"><option value="10">10</option><option value="20" selected>20</option></select></label>
                  <label class="flow-field"><span>运行时长（秒）</span><input id="simDuration" type="number" min="10" max="600" value="60"><small>示例约束 10～600 秒；按时长结束并重置场景</small></label>
                </div>
                <section class="flow-inherited-config"><div class="flow-section-heading"><div><h2>从模型契约继承 · 只读</h2><p>输入尺寸和预处理由所选运行绑定确定。</p></div></div>
                  <dl><div><dt>模型版本</dt><dd id="robustnessSceneModel"></dd></div><div><dt>输入</dt><dd id="robustnessSceneInput"></dd></div><div><dt>契约来源</dt><dd id="robustnessSceneContract"></dd></div></dl>
                  <a href="${modelsUrl}">查看或修订模型契约 ↗</a></section>
                <div class="flow-inline-info">传感器方案：前向 RGB 相机＋场景真值。分辨率、位姿与帧配对由场景模板固定，输入按已选模型契约转换。</div>
                <div class="flow-input-check"><div class="flow-section-heading"><div><h2>场景配置检查</h2><p id="robustnessSceneCheckHint"></p></div>
                  <button type="button" id="checkSceneInput" class="primary">检查当前输入</button></div>
                  <div id="robustnessSceneChecks" class="flow-check-results" role="status" hidden></div>
                  <p class="flow-help">检查场景配置、采样频率及结束条件。</p></div>
              </div>
            </section>
            <section data-suite-panel="4">
              <div data-rob-dataset>
                <div class="flow-section-heading"><div><h2>确认用例参数与判定</h2><p>按本次用例设置扰动条件。评估同一批样本在原图与扰动后的指标变化。</p></div><span class="flow-pill amber">默认仅出结果 · 不作通过判定</span></div>
                ${sensor&&suite.coverage?.notice?`<p class="flow-inline-info" id="robSensorCoverage">${esc(suite.coverage.notice)}</p>`:''}
                <div class="flow-form-grid">
                  <label class="flow-field"><span>重复次数</span><select disabled><option>1 次</option></select><small>本次运行执行一轮原图与扰动图对比。</small></label>
                  <label class="flow-field"><span>主随机种子</span><input id="robustnessSeed" type="number" min="0" max="2147483647" step="1" value="${esc(initial.seed)}" required></label>
                </div>
                <div class="flow-inline-info">参数模板来源：知识库快照 ${esc(templateVersion)}。扰动等级和匹配阈值在对应的用例内配置。</div>
                <div class="flow-section-heading flow-parameter-heading"><h2>逐条参数</h2><button type="button" id="robustnessRules">项目判定规则</button><button type="button" id="robustnessDefaults">使用默认参数</button></div>
                <div class="flow-param-cards"><article><div class="flow-param-card-title"><div><small>${esc(code)} · ${esc(RegGaugeTesting.caseById(code)?.template||'图像/视频扰动模板')}</small><h3>${esc(title)}</h3></div><span id="robustnessParamState" class="flow-pill"></span></div>
                  <div class="flow-param-card-body"><div><span>扰动等级</span><strong id="robustnessParamLevel"></strong></div><div><span>IoU 匹配阈值</span><strong id="robustnessParamIou"></strong></div><div><span>指标 / 判定状态</span><strong>Precision、Recall、AP50（仅结果）</strong></div></div>
                  <div class="flow-param-card-footer"><span>本用例输出实测指标，业务判定为未判定。</span><button type="button" class="primary" id="robustnessEditParameters">查看 / 修改参数</button></div></article></div>
                <dialog id="robustnessParameterDialog" class="flow-dialog robustness-parameter-dialog" aria-labelledby="robustnessParameterTitle">
                  <header><h2 id="robustnessParameterTitle">${esc(title)} · 参数配置</h2><button type="button" data-rob-param-cancel aria-label="关闭参数配置">×</button></header>
                  <div class="dialog-body">
                    <p class="flow-help">${esc(code)} · ${esc(template)} · 参数模板来源：知识库快照 ${esc(templateVersion)}</p>
                    <p class="flow-inline-info">优先使用模板预设。平台按所选等级解析扰动参数，并使用本次测试配置中的主随机种子。</p>
                    <fieldset class="flow-levels" aria-describedby="robustnessLevelHelp">
                      <legend>本条用例的扰动等级</legend>
                      ${severityLevels.map(level=>`<label><input type="radio" name="robustnessSeverity" value="${level}" ${level===Number(initial.severity)?'checked':''}>L${level}</label>`).join('')}
                      <p id="robustnessLevelHelp" class="flow-help">数据集测试每次运行可选一个扰动等级。</p>
                    </fieldset>
                    <h3>常用模板选项</h3>
                    <div class="flow-form-grid"><p class="flow-help">此模板没有需要用户选择的常用参数。</p></div>
                    <details class="flow-source-details">
                      <summary>模板自动解析项与平台处理项（${automaticParameters.length} 项）</summary>
                      ${automaticParameters.length?`<ul class="flow-source-params">${automaticParameters.map(parameter=>`<li>${esc(parameter.name)}</li>`).join('')}</ul>`:''}
                      <p id="robustnessConditions" class="flow-help" role="status"></p>
                    </details>
                    <h3>评价指标与合格门槛</h3>
                    <div class="flow-form-grid">
                      <label class="flow-field"><span>评价分支</span><input value="${sensor?'静态图像信号衰减 / 黑屏':'扰动鲁棒性'}" readonly></label>
                      <label class="flow-field"><span>判定方式</span><select disabled><option>仅输出测试结果（默认）</option></select></label>
                    </div>
                    <div class="metric-config-list"><strong>本次评价指标</strong>
                      ${measuredMetrics.map(name=>`<div class="robustness-metric-description"><strong>${name}</strong><small>比例（0–1）</small></div>`).join('')}
                    </div>
                    <div class="flow-form-grid">
                      <label class="flow-field"><span>IoU 匹配阈值</span><input id="robustnessIou" type="number" min="0" max="1" step="any" value="${esc(initial.iouThreshold)}" aria-describedby="robustnessIouHelp robustnessParamError" required>
                        <small id="robustnessIouHelp">用于匹配预测框与标注框，取值大于 0 且不超过 1。</small></label>
                    </div>
                    <p class="flow-inline-info">当前数据集运行仅输出实测指标与样本结果，判定状态为“未判定”。</p>
                    <p id="robustnessParamError" role="alert" class="form-error"></p>
                  </div>
                  <footer><button type="button" data-rob-param-cancel>取消</button><button type="button" id="robustnessApplyParameters" class="primary">保存本条配置</button></footer>
                </dialog>
                <dialog id="robustnessRulesDialog" class="flow-dialog" aria-labelledby="robustnessRulesTitle"><header><h2 id="robustnessRulesTitle">项目判定规则</h2></header>
                  <div class="dialog-body"><h3>本次运行的判定方式</h3><p>原图与扰动图使用同一套检测指标。当前运行仅输出工程验证结果，未绑定合格判定阈值。</p></div>
                  <footer><button type="button" id="robustnessCloseRules">关闭</button></footer></dialog>
              </div>
              <div data-rob-simulation id="simParameters" hidden></div>
            </section>
            <section data-suite-panel="5">
              <div data-rob-dataset>
                <div class="flow-section-heading"><div><h2>确认执行计划</h2><p>启动后固定模型、用例、数据版本、执行参数和本次判定规则。</p></div><span id="robustnessPlanState" class="flow-pill amber">待预检查</span></div>
                <div class="flow-stat-strip">
                  <div><span>测试方式</span><strong>数据集测试</strong></div>
                  <div><span>测试用例</span><strong>1<small> 条</small></strong></div>
                  <div><span>执行单元</span><strong><output id="robustnessPlanUnits">—</output><small> 个</small></strong></div>
                  <div><span>样本执行次数</span><strong id="robustnessPlanExecutions">—</strong></div>
                </div>
                <div class="flow-inline-info"><strong id="robustnessPlanModel"></strong><p id="robustnessPlanData"></p></div>
                <section class="flow-subsection" aria-labelledby="robustnessPlanDecision">
                  <h2 id="robustnessPlanDecision">最终生效判定规则</h2>
                  <p>基准与扰动单元使用同一套评价指标。</p>
                  <div class="flow-inline-info"><strong>${esc(title)}</strong><p>仅输出测试结果 · 技术判定为未判定</p></div>
                </section>
                <section class="flow-subsection" aria-labelledby="robustnessPlanTableTitle">
                  <h2 id="robustnessPlanTableTitle">展开的执行单元</h2>
                  <div class="flow-table-scroll" tabindex="0" role="region" aria-labelledby="robustnessPlanTableTitle">
                    <table class="flow-table robustness-plan-table"><thead><tr><th scope="col">用例 / 单元</th><th scope="col">输入条件</th><th scope="col">轮次</th><th scope="col">样本数</th><th scope="col">指标 / 判定规则</th></tr></thead>
                    <tbody id="robustnessPlanInput"></tbody></table>
                  </div>
                </section>
                <section class="flow-input-check" aria-labelledby="robustnessPlanCheckTitle">
                  <div class="flow-section-heading"><div><h2 id="robustnessPlanCheckTitle">启动前检查</h2><p>修改执行条件后，需要重新预检查。</p></div>
                    <button id="preflight" class="primary" type="submit" aria-describedby="robustnessStatus">执行预检查</button></div>
                  <label class="flow-check-label"><input type="checkbox" id="robustnessScope" ${initial.confirmScope?'checked':''}> 我已核对所选数据与扰动等级</label>
                  <p id="robustnessStatus" class="flow-help robustness-plan-status" role="status"></p>
                </section>
              </div>
              <div data-rob-simulation id="simPlan" hidden></div>
            </section>
          </fieldset>
          <div data-suite-panel="5"><div class="flow-step-footer robustness-launch-footer" data-rob-dataset>
            <span id="robustnessLaunchNote">配置预览</span>
            <button id="startTest" class="primary" type="button" aria-describedby="robustnessStatus">开始测试</button>
          </div></div>
        </form>
      </section>
      <aside class="flow-aside" id="robStandardAside"><h2>本次测试</h2><dl>
        <div><dt>测试方式</dt><dd id="robustnessSummaryMode"></dd></div>
        <div><dt>模型版本</dt><dd><span id="robustnessSummaryBinding"></span><small id="robustnessSummaryContract"></small></dd></div>
        <div><dt>测试用例</dt><dd>1 条<small>${esc(template)}</small></dd></div>
        <div><dt id="robustnessSummaryInputLabel">数据版本</dt><dd><span id="robustnessSummaryInput"></span><small id="robustnessSummaryCount"></small></dd></div>
      </dl><div class="flow-aside-path"><span>输入准备</span><i aria-hidden="true">↓</i><span>基准 / 扰动测试</span><i aria-hidden="true">↓</i><span>指标与失败样本</span></div>
      <p>每个执行单元保留输入范围、参数和判定依据，结果可追溯到本次配置。</p></aside>
      <aside class="flow-aside dataset-aside" id="robDatasetAside" hidden></aside>
    </div><p class="flow-errors" role="alert" id="robustnessError" hidden></p>`;
    const W=RegGaugeTesting;
    const form=$('robustnessForm');
    const binding=()=>options.find(item=>item.bindingId===form.querySelector('input[name="robustnessBinding"]:checked')?.value);
    const inputBinding=()=>datasetSelected?binding():null;
    const inputReady=()=>!!inputHash&&inputHash===inputBinding()?.bindingSha256;
    const sourceMatches=!!restored&&!!binding()&&restored.bindingHash===binding().bindingSha256;
    const simDraft={
      project:projectId,taskId:draftId,executionMode:'simulation',caseLocked:true,selected:[code],name:initial.name,
      caseConfigs:{},repeat:[1,3,5].includes(restored?.repeat)?restored.repeat:1,
      seed:restored?.simSeed===''?'':Number.isInteger(restored?.simSeed)?restored.simSeed:initial.seed,
      preflight:false,submitted:null,
    };
    const stateForSave=()=>({
      schema:2,id:draftId,mode,step:wizard.step,name:$('robustnessName').value,binding:binding()?.bindingId,
      bindingHash:binding()?.bindingSha256,datasetSelected,checkedInputHash:inputReady()?inputHash:null,severity:selectedSeverity(),
      seed:$('robustnessSeed').value,iou:$('robustnessIou').value,scene:sceneValues(),
      sceneCheck:simDraft.simulation?.check?.fingerprint||null,simPreflight:simDraft.preflight?.fingerprint||null,
      simSeed:simDraft.seed,repeat:simDraft.repeat,parameter:simDraft.caseConfigs[code]||null,
    });
    function saveLocalDraft(notify){
      if(role==='viewer'||pending||busy||submitting)return false;
      try{
        if(localStorage.getItem(storageKey)!==lastSaved){
          throw Error('这份草稿已在其他标签页更改。请在原标签页继续，或刷新读取已保存版本。');
        }
        const serialized=JSON.stringify(stateForSave());
        localStorage.setItem(storageKey,serialized);
        lastSaved=serialized;
        dirtyDraft=false;
        if(notify){$('robDraftFeedback').hidden=false;$('robDraftFeedback').textContent='草稿已保存在当前浏览器。';}
        return true;
      }catch(error){
        $('robDraftFeedback').hidden=false;
        $('robDraftFeedback').textContent='保存失败：'+error.message;
        return false;
      }
    }
    function changed(){
      dirtyDraft=true;
      simDraft.preflight=false;
      clearPlanErrors();
      $('robDraftFeedback').hidden=true;
      $('robDraftFeedback').textContent='';
    }
    function syncSimulation(){
      const b=binding();
      Object.assign(simDraft,{runtimeBindingId:b?.bindingId||'',model:b?.modelVersionId||'',adapter:b?.adapterVersionId||'',
        modelName:b?.modelName||'',modelLabel:b?.modelVersionLabel||'',name:$('robustnessName').value.trim()});
      simDraft.simulation={...sceneValues(),check:sceneChecks?simDraft.simulation?.check:null};
      W.ensureDraft(simDraft);
    }
    function renderPlanStep(){
      if(mode!=='simulation')return;
      syncSimulation();
      if(wizard.step===4)$('simParameters').innerHTML=planUI.parameters();
      if(wizard.step===5){
        const ready=simDraft.preflight?.fingerprint===W.preflightFingerprint(simDraft)&&!W.configurationErrors(simDraft).length;
        $('simPlan').innerHTML=planUI.plan()+`<div class="flow-step-footer"><span>${planUI.blackout()?'CARLA 固定场景':'本地交互演示'}</span><button id="startSimulation" type="button" class="primary" ${ready&&role!=='viewer'&&!pending&&!busy&&!submitting?'':'disabled'}>开始测试</button></div>`;
        if(planUI.blackout())void planUI.prepareBlackout($('startSimulation'));
      }
    }
    const planUI=connectPlan(simDraft,{
      active:()=>mode==='simulation',
      editable:()=>role!=='viewer'&&!pending&&!busy,
      render:renderPlanStep,changed,
    });
    const planError=$('robPlanErrors');
    function clearPlanErrors(){
      planError.hidden=true;
      planError.replaceChildren();
    }
    function showPlanErrors(issues){
      planError.innerHTML='<strong>请先处理以下内容</strong><ul>'+issues.map(issue=>
        `<li><button type="button" data-rob-error-step="${issue.step}">${esc(issue.message)}</button></li>`).join('')+'</ul>';
      planError.hidden=false;
      planError.focus();
    }
    const restoredStep=restored?.step||1;
    const startingStep=openCaseSelection?2:mode==='dataset'&&role!=='viewer'&&!inputReady()?Math.min(restoredStep,3):restoredStep;
    const wizard=RegGaugeSuiteSteps.mount(main,pending?5:startingStep,{
      steps:stepsForMode(),
      beforeChange(from,to){
        if(mode==='dataset'&&to>from&&to>3&&role!=='viewer'&&!pending&&!inputReady()){
          wizard.show(3);
          update();
          showPlanErrors([{step:3,message:inputBinding()?'请检查当前输入后继续。':'请选择数据集版本。'}]);
          return false;
        }
        if(mode==='simulation'&&to>from&&role!=='viewer'){
          syncSimulation();
          const issues=W.configurationErrors(simDraft,to-1);
          if(issues.length){showPlanErrors(issues);return false;}
        }
        return true;
      },
      afterChange(){
        clearPlanErrors();
        update();
        renderPlanStep();
        saveLocalDraft(false);
        window.scrollTo(0,0);
      },
    });
    main.querySelector('.flow-layout').before(planError);
    planError.addEventListener('click',event=>{
      const control=event.target.closest('[data-rob-error-step]');
      if(!control)return;
      const domainStep=Number(control.dataset.robErrorStep);
      wizard.show(mode==='simulation'&&domainStep===2?1:domainStep);
      update();
      renderPlanStep();
      clearPlanErrors();
      if(domainStep===4)$('simParameters').querySelector('[data-edit-case]')?.focus();
    });
    $('saveDraft').addEventListener('click',()=>saveLocalDraft(true));
    $('robustnessCaseSelection').addEventListener('click',event=>{
      const button=event.target.closest('[data-rob-case-choice]');
      if(!button||button.hasAttribute('aria-busy')||!canSwitchCase())return;
      const next=button.dataset.robCaseChoice;
      if(next===code||!datasetCases.some(item=>item.id===next))return;
      if(dirtyDraft&&!saveLocalDraft(false)){
        showPlanErrors([{step:2,message:$('robDraftFeedback').textContent}]);
        return;
      }
      const target=new URL(configURL(projectId,next,role,null,query.get('modelVersion')),location.href);
      target.searchParams.set('chooseCase','1');
      const currentBinding=binding();
      if(currentBinding)target.searchParams.set('preferredBinding',currentBinding.bindingId);
      void window.RegGaugeNavigate(target.href,button);
    });
    const modeDialog=$('flowDialog');
    let requestedMode=null;
    let modeOpener=null;
    let parametersNeedReview=false;
    const scenePanel=$('robustnessScene');
    const sceneControls=scenePanel.querySelectorAll('input,select,button');
    let sceneChecks=null,sceneBindingId=null;

    function sceneValues(){
      return {environment:$('simEnvironment').value,map:$('simMap').value,scene:$('simScene').value,
        weather:$('simWeather').value,control:$('simControl').value,fixedDelta:Number($('simDelta').value),
        sensorHz:Number($('simHz').value),duration:$('simDuration').valueAsNumber};
    }
    function updateScene(selected,dataset){
      if(dataset||selected?.bindingId!==sceneBindingId){
        sceneChecks=null;
        simDraft.preflight=false;
        if(selected?.bindingId!==sceneBindingId&&simDraft.caseConfigs[code])simDraft.caseConfigs[code].configured=false;
      }
      sceneBindingId=selected?.bindingId;
      // Inactive scenario inputs must not participate in dataset form validation.
      for(const control of sceneControls)control.disabled=dataset;
      if(dataset)return;
      const scene=sceneValues(), protocol=selected?.protocol;
      $('robustnessSceneName').textContent=scene.map+' · '+$('simScene').selectedOptions[0].textContent;
      $('robustnessSceneModel').textContent=selected?bindingName(selected):'待选择';
      $('robustnessSceneContract').textContent=selected?.adapterVersionId||'待选择';
      const dims=Array.isArray(protocol?.input_size)?protocol.input_size.join(' × '):'';
      $('robustnessSceneInput').textContent=[dims,protocol?.input_layout].filter(Boolean).join(' · ')||'待确认';
      $('robustnessSummaryInput').textContent=scene.map;
      $('robustnessSummaryCount').textContent=(Number.isFinite(scene.duration)?scene.duration+' 秒':'时长待填写')+' · '+scene.sensorHz+' Hz';
      $('robustnessSceneCheckHint').textContent=sceneChecks?'当前检查绑定本次配置。':'输入或配置更改后需要重新检查。';
      $('checkSceneInput').textContent=sceneChecks?'重新检查':'检查当前输入';
      const results=$('robustnessSceneChecks');
      results.hidden=!sceneChecks;
      results.innerHTML=(sceneChecks||[]).map(item=>`<div class="${item.ok?'ok':'failed'}"><b aria-hidden="true">${item.ok?'✓':'!'}</b><div><strong>${item.ok?'通过':'待处理'} · ${esc(item.name)}</strong><p>${esc(item.detail)}</p></div></div>`).join('');
    }
    function sceneChanged(){
      sceneChecks=null;
      updateScene(binding(),mode==='dataset');
    }
    scenePanel.addEventListener('input',sceneChanged);
    scenePanel.addEventListener('change',sceneChanged);
    $('checkSceneInput').addEventListener('click',()=>{
      if(mode!=='simulation')return;
      syncSimulation();
      sceneChecks=W.inputChecks(simDraft);
      simDraft.simulation.check={items:sceneChecks,ok:sceneChecks.every(check=>check.ok),fingerprint:W.inputFingerprint(simDraft)};
      changed();
      updateScene(binding(),false);
    });
    const parameterDialog=$('robustnessParameterDialog');
    const rulesDialog=$('robustnessRulesDialog');
    const severityControls=[...parameterDialog.querySelectorAll('[name="robustnessSeverity"]')];
    const selectedSeverity=()=>Number(severityControls.find(input=>input.checked)?.value);
    const setSeverity=level=>{
      const input=severityControls.find(control=>Number(control.value)===level);
      if(input)input.checked=true;
    };
    const iouControl=$('robustnessIou'),parameterError=$('robustnessParamError');
    if(!Number.isFinite(selectedSeverity()))setSeverity(defaultSeverity);
    let originalParameters;
    function openParameters(){
      if(mode!=='dataset'||role==='viewer'||pending||busy)return;
      originalParameters={severity:selectedSeverity(),iou:iouControl.value};
      parameterError.textContent='';
      parameterDialog.querySelector('.flow-source-details').open=false;
      parameterDialog.showModal();
      severityControls.find(input=>input.checked)?.focus({preventScroll:true});
      parameterDialog.querySelector('.dialog-body').scrollTop=0;
    }
    function closeParameters(save){
      if(save){
        if(!Number.isFinite(iouControl.valueAsNumber)||iouControl.valueAsNumber<=0||iouControl.valueAsNumber>1){
          parameterError.textContent='IoU 匹配阈值须大于 0 且不超过 1。';
          iouControl.focus();
          return;
        }
      }else{
        setSeverity(originalParameters.severity);
        iouControl.value=originalParameters.iou;
      }
      const edited=selectedSeverity()!==originalParameters.severity||iouControl.value!==originalParameters.iou;
      parameterDialog.close();
      if(edited){
        $('robustnessScope').checked=false;
        form.dispatchEvent(new Event('input',{bubbles:true}));
      }else update();
      if(save)saveLocalDraft(false);
    }
    $('robustnessEditParameters').addEventListener('click',openParameters);
    $('robustnessApplyParameters').addEventListener('click',()=>closeParameters(true));
    for(const button of parameterDialog.querySelectorAll('[data-rob-param-cancel]')){
      button.addEventListener('click',()=>closeParameters(false));
    }
    parameterDialog.addEventListener('cancel',event=>{event.preventDefault();closeParameters(false);});
    parameterDialog.addEventListener('input',event=>{
      event.stopPropagation();
      parameterError.textContent='';
      if(severityControls.includes(event.target))showConditions(selectedSeverity());
    });
    parameterDialog.addEventListener('keydown',event=>{
      if(event.key==='Enter'&&event.target===iouControl){event.preventDefault();closeParameters(true);}
    });
    $('robustnessRules').addEventListener('click',()=>rulesDialog.showModal());
    $('robustnessCloseRules').addEventListener('click',()=>rulesDialog.close());
    $('robustnessDefaults').addEventListener('click',()=>{
      setSeverity(defaultSeverity);
      iouControl.value=String(defaultIou);
      $('robustnessSeed').value=String(defaultSeed);
      $('robustnessScope').checked=false;
      form.dispatchEvent(new Event('input',{bubbles:true}));
      saveLocalDraft(false);
    });
    function perturbationsAt(level){
      const recorded=checked?.configuration.severity===level?checked.record.conditions:null;
      const conditions=Array.isArray(recorded)&&recorded.length?recorded:suite.levels;
      return conditions.filter(condition=>condition.case_id===code&&condition.severity===level&&condition.condition_id!=='clean');
    }
    const perturbationDetail=conditionDetail;
    function showConditions(level){
      const details=perturbationsAt(level).map(perturbationDetail).filter(Boolean);
      $('robustnessConditions').textContent=details.length?'L'+level+' 平台参数 · '+details.join('、'):'执行预检查后可查看本次运行解析的扰动条件。';
    }
    const sameContract=(left,right)=>!!left&&!!right&&left.modelVersionId===right.modelVersionId&&left.adapterVersionId===right.adapterVersionId;
    const metadataKey=model=>model.modelVersionId+'/'+model.adapterVersionId;
    function metadataFor(selected){
      return selected&&datasetMetadata.get(metadataKey(selected))?.get(selected.datasetVersionId);
    }
    function fetchDatasetMetadata(model){
      if(!model||datasetMetadata.has(metadataKey(model)))return;
      const key=metadataKey(model);
      datasetMetadata.set(key,new Map());
      api.datasetOptions(projectId,model.modelVersionId,model.adapterVersionId).then(page=>{
        datasetMetadata.set(key,new Map(page.items.map(item=>[item.datasetVersionId,item])));
        if(main.isConnected&&sameContract(model,binding()))update();
      },()=>{}); // The inventory and check use verified bindings even when names are unavailable.
    }
    function choicesForModel(model){
      const rows=new Map();
      for(const option of options){
        if(sameContract(option,model)&&(!rows.has(option.datasetVersionId)||option.bindingId===model.bindingId)){
          rows.set(option.datasetVersionId,option);
        }
      }
      return [...rows.values()];
    }
    function contractLink(model,step){
      return model?P.withUIVersion('models.html?'+new URLSearchParams({
        project:projectId,role,version:model.modelVersionId,revision:model.adapterVersionId,step,
      })):P.models(projectId,role);
    }
    const pill=(value,style='neutral')=>`<span class="flow-pill ${style}">${esc(value)}</span>`;
    function datasetLabel(option){
      return metadataFor(option)?.name||'数据版本 '+compactId(option.datasetVersionId);
    }
    function renderDataset(){
      const model=binding(),data=inputBinding(),ready=inputReady(),checking=busy==='正在检查输入…';
      const rows=choicesForModel(model),meta=metadataFor(data);
      fetchDatasetMetadata(model);
      const lock=role==='viewer'||!!busy||!!pending;
      const details=viewParts.protocolDetails(data||model);
      $('robContractBadge').hidden=!model;
      $('robContractBadge').textContent=[compactId(model?.adapterVersionId),model?.modelVersionLabel].filter(Boolean).join(' · ');
      $('robContractInput').textContent=details?.input||'契约未提供';
      $('robContractPreprocess').textContent=details?.preprocessing||'契约未提供';
      $('robContractSource').textContent=model?bindingName(model)+' · '+model.adapterVersionId:'待选择';
      $('robOpenContract').href=contractLink(model,2);
      if($('robRegisterDataset'))$('robRegisterDataset').href=contractLink(model,3);
      $('robDatasetLibrary').hidden=!rows.length;
      $('robDatasetEmpty').hidden=!!rows.length;
      $('robDatasetRows').innerHTML=rows.map(item=>{
        const active=data?.bindingId===item.bindingId;
        const meta=metadataFor(item),id=item.datasetVersionId;
        const format=item.provenance?.annotationFormat||item.protocol?.annotation_format||'目标检测标注';
        return `<tr class="${active?'selected':''}"><td>
          <button type="button" class="flow-asset ${active?'selected':''}" data-rob-dataset-choice="${esc(item.bindingId)}" aria-pressed="${active}" ${lock?'disabled':''}>
            <strong>${esc(datasetLabel(item))}</strong><small title="${esc(id)}">${esc(meta?.versionLabel||compactId(id))} · 已登记运行绑定</small>
            ${active?'':'<span class="dataset-select-hint">选择此版本 →</span>'}</button></td>
          <td>图像<small>${esc(format)}</small></td>
          <td>${esc(item.sampleCount)} 条样本<small>沿用绑定内的标注配对</small></td>
          <td>${active?pill('✓ 已选择','blue'):'<span class="dataset-muted">未选择</span>'}</td></tr>`;
      }).join('');
      $('robDatasetScope').hidden=!data;
      $('robDatasetScopeTitle').textContent=data?data.sampleCount+' 条纳入测试':'';
      $('robDatasetMapping').hidden=!data;
      if(data){
        const mapping=Object.entries(data.protocol?.class_mapping||{});
        $('robMappingRows').innerHTML=mapping.length?viewParts.table('运行绑定类别映射',['模型输出类别','数据真值类别'],
          mapping.map(([from,to])=>`<tr><td>${esc(from)}</td><td>${esc(to)}</td></tr>`).join('')):
          `<p class="flow-help">${esc(data.classes?.length?'登记类别 · '+data.classes.join('、'):'运行绑定未返回类别明细。')}</p>`;
        const draw=()=>{$('robSamplePreview').innerHTML=viewParts.samplePreview(sampleDetails.get(data.bindingId)?.rows||[],
          sampleDetails.get(data.bindingId)===undefined?'正在读取样本清单…':undefined);};
        draw();
        if(!sampleDetails.has(data.bindingId)){
          sampleDetails.set(data.bindingId,undefined);
          void viewParts.samples(live,data,data.datasetVersionId).catch(()=>null).then(result=>{
            sampleDetails.set(data.bindingId,result);
            if(inputBinding()?.bindingId===data.bindingId)draw();
          });
        }
      }
      $('robDatasetCheckHelp').textContent=data?'核对所选数据版本的运行绑定、样本和标注登记。':'选择数据集后，检查版本、样本、标注与类别映射。';
      const status=!data?'等待选择数据集':checking?'检查中':ready?'检查通过':inputError?'待处理':'待检查';
      const tone=ready?'green':inputError?'amber':'neutral';
      $('robInputState').textContent=status;
      $('robInputState').className='flow-pill '+tone;
      $('robInputDetail').textContent=inputError||(!data?'完成数据准备后即可检查':ready?'可以进入下一步，配置参数与判定条件':'此检查以当前所选绑定为准');
      $('robCheckInput').disabled=!data||lock;
      $('robCheckInput').classList.toggle('primary',!!data&&!lock);
      $('robCheckInput').textContent=checking?'检查中…':ready?'重新检查':'检查当前输入';
      const evidence=[
        ['数据版本与运行绑定',ready?'版本、项目及模型契约一致。':'核对数据版本和当前模型契约。','robDatasetSelection'],
        ['样本范围',ready?data.sampleCount+' 条样本，以绑定登记的范围为准。':'确认所选绑定的样本范围。','robDatasetScope'],
        ['标注与类别映射',ready?'运行绑定有效，已通过样例预运行。':'读取运行绑定的标注与样例预运行状态。','robDatasetMapping'],
      ];
      $('robInputChecks').innerHTML=evidence.map(([name,detail,target])=>
        `<tr><td><strong>${name}</strong></td><td>${pill(ready?'通过':data?'待核对':'待准备',ready?'green':'neutral')}</td>
          <td>${esc(detail)}</td><td>${data?`<button type="button" class="flow-link" data-rob-dataset-jump="${target}">查看配置 ↗</button>`:'—'}</td></tr>`).join('');
      const preparation=[['选择数据集版本',!!data],['确认样本范围与类别映射',!!data],['检查输入，进入参数配置',ready]];
      $('robDatasetAside').innerHTML=`<div class="dataset-aside-heading"><h2>本次测试</h2>${pill('数据集测试')}</div>
        <dl><div><dt>模型版本</dt><dd>${esc(model?.modelName||'待选择')}<small>${esc([model?.modelVersionLabel,compactId(model?.adapterVersionId)].filter(Boolean).join(' · '))}</small></dd></div>
        <div><dt>测试用例</dt><dd>1 条<small>${esc(title)}<br>${esc(code)} · ${esc(template)}</small></dd></div>
        <div><dt>数据版本</dt><dd>${esc(data?datasetLabel(data):'待选择')}${data?`<small>${esc(meta?.versionLabel||compactId(data.datasetVersionId))} · ${esc(data.sampleCount)} 条样本</small>`:''}</dd></div>
        <div><dt>输入状态</dt><dd>${pill(data?status:'待选择数据集',tone)}</dd></div></dl>
        <div class="dataset-aside-next"><h3>准备顺序</h3><ol>${preparation.map(([label,done],i)=>
          `<li class="${done?'done':''}"><span aria-hidden="true">${done?'✓':i+1}</span>${label}</li>`).join('')}</ol></div>
        <p>基准与扰动测试共用本次输入；样本范围、参数和判定依据随运行保存。</p>`;
    }
    $('robDatasetRows').addEventListener('click',event=>{
      const button=event.target.closest('[data-rob-dataset-choice]');
      if(!button||button.disabled||role==='viewer'||busy||pending)return;
      const candidate=choicesForModel(binding()).find(item=>item.bindingId===button.dataset.robDatasetChoice);
      if(!candidate||candidate.bindingId===inputBinding()?.bindingId)return;
      const radio=[...form.querySelectorAll('[name="robustnessBinding"]')].find(input=>input.value===candidate.bindingId);
      if(!radio)return;
      radio.checked=true;
      datasetSelected=true;inputHash=null;checked=null;inputError='';failure='';
      $('robustnessScope').checked=false;
      changed();update();saveLocalDraft(false);
      $('robDatasetRows').querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
    });
    $('robInputChecks').addEventListener('click',event=>{
      const target=$(event.target.closest('[data-rob-dataset-jump]')?.dataset.robDatasetJump);
      if(!target)return;
      target.scrollIntoView({block:'start'});target.focus({preventScroll:true});
    });
    $('robCheckInput').addEventListener('click',async()=>{
      const selected=inputBinding();
      if(!selected||$('robCheckInput').disabled||mode!=='dataset')return;
      inputHash=null;checked=null;inputError='';failure='';busy='正在检查输入…';update();
      try{
        const current=await api.binding(selected.bindingId);
        if(current.bindingId!==selected.bindingId||current.projectId!==projectId||
           current.datasetVersionId!==selected.datasetVersionId||!sameContract(current,selected)||
           current.bindingSha256!==selected.bindingSha256||current.sampleCount!==selected.sampleCount||
           !available({...live,bindings:[current]},code).length){
          throw Error('运行绑定版本或可用状态已变化。请刷新页面后重新选择数据版本。');
        }
        inputHash=selected.bindingSha256;
        clearPlanErrors();
      }catch(error){inputError=problemText(error);}
      finally{busy='';update();saveLocalDraft(false);}
    });

    const datasetVersionLabel=data=>metadataFor(data)?.versionLabel||data?.datasetVersionLabel;
    function renderDatasetPlan(data,level){
      const conditions=perturbationsAt(level);
      const count=checked?.record.sampleCount??data?.sampleCount;
      const units=data?[
        {label:'干净基准',detail:'使用原始样本'},
        ...(conditions.length?conditions.map(condition=>({
          label:'扰动 L'+level,detail:perturbationDetail(condition),
        })):[{label:'扰动 L'+level,detail:'按本次等级解析扰动参数'}]),
      ]:[];
      const number=value=>value==null?'—':value.toLocaleString('zh-CN');
      $('robustnessPlanState').textContent=pending?'待确认提交':checked?'预检查通过':failure?'待处理':'待预检查';
      $('robustnessPlanState').className='flow-pill '+(checked?'green':'amber');
      $('robustnessPlanUnits').textContent=units.length||'—';
      $('robustnessPlanExecutions').textContent=number(units.length&&Number.isFinite(count)?units.length*count:null);
      const model=$('robustnessPlanModel'),dataset=$('robustnessPlanData');
      model.textContent=data?[bindingName(data),compactId(data.adapterVersionId)].filter(Boolean).join(' · '):'待选择模型';
      model.title=data?.adapterVersionId||'';
      dataset.textContent=data?[
        [datasetLabel(data),datasetVersionLabel(data)].filter(Boolean).join(' / '),
        number(count)+' 条样本','沿用绑定类别映射',
      ].join(' · '):'待选择数据版本';
      dataset.title=data?.datasetVersionId||'';
      $('robustnessPlanInput').innerHTML=units.length?units.map(({label,detail},index)=>`<tr>
        <td><strong>${esc(title)}</strong><small>${esc(code)} / U${index+1} · 模板 ${esc(templateVersion)}</small></td>
        <td>${esc(label)}${detail?`<small>${esc(detail)}</small>`:''}</td>
        <td>1</td><td>${number(count)}</td>
        <td><strong>${esc(measuredMetrics.join('、'))}</strong><small>比例（0–1） · 仅输出结果</small></td></tr>`).join(''):
        '<tr><td colspan="5">完成数据选择后可查看执行单元。</td></tr>';
    }

    function updateDatasetParameters(level){
      const valid=Number.isFinite(iouControl.valueAsNumber)&&iouControl.valueAsNumber>0&&iouControl.valueAsNumber<=1;
      $('robustnessParamState').textContent=valid?(parametersNeedReview?'待确认':'已配置'):'待配置';
      $('robustnessParamState').className='flow-pill '+(valid&&!parametersNeedReview?'green':'amber');
      $('robustnessParamLevel').textContent='L'+level;
      $('robustnessParamIou').textContent=iouControl.value||'待填写';
    }

    function update(){
      const selected=binding(),level=selectedSeverity(),dataset=mode==='dataset',data=inputBinding();
      const dataStep=dataset&&wizard.step===3,planStep=dataset&&wizard.step===5;
      updateDatasetParameters(level);
      if(planStep){
        fetchDatasetMetadata(data);
        renderDatasetPlan(data,level);
      }
      document.body.classList.toggle('dataset-input-page',dataStep);
      $('robDatasetAside').hidden=!dataStep;
      $('robStandardAside').hidden=dataStep;
      if(dataStep)renderDataset();
      for(const card of form.querySelectorAll('[data-mode]')){
        const picked=card.dataset.mode===mode;
        card.classList.toggle('selected',picked);
        card.setAttribute('aria-pressed',String(picked));
        card.querySelector('.flow-mode-check').textContent=picked?'✓':'';
        card.querySelector('.flow-mode-count span').textContent=picked?'本次已选':card.disabled?'不适用':'选择此方式';
      }
      for(const radio of form.querySelectorAll('input[name="robustnessBinding"]')){
        radio.closest('label').classList.toggle('selected',radio.checked);
      }
      for(const panel of form.querySelectorAll('[data-rob-dataset]'))panel.hidden=!dataset;
      for(const panel of form.querySelectorAll('[data-rob-simulation]'))panel.hidden=dataset;
      const contract=[selected?.modelVersionLabel,compactId(selected?.adapterVersionId)].filter(Boolean).join(' / ');
      const contractNote=$('robustnessContractNote');
      contractNote.hidden=dataset&&!selected;
      contractNote.textContent=dataset?'已绑定 '+(contract||'所选模型版本')+'。下一步会检查用例与这个契约的匹配关系。':
        code==='TC-SEN-01'?'CARLA 使用固定模型与路线。所选契约仅用于草稿检查。': '本用例的仿真执行尚未接入。当前可查看配置，选择数据集测试可继续已有的测试流程。';
      $('robustnessSummaryMode').textContent=modeLabel();
      $('robustnessSummaryBinding').textContent=selected?.modelName||'待选择';
      $('robustnessSummaryContract').textContent=contract;
      $('robustnessSummaryInputLabel').textContent=dataset?'数据版本':'仿真场景';
      $('robustnessSummaryInput').textContent=dataset?(data?datasetLabel(data):'待选择'):'待接入';
      $('robustnessSummaryInput').title=dataset?(data?.datasetVersionId||''):'';
      $('robustnessSummaryCount').textContent=dataset&&data?
        [datasetVersionLabel(data),data.sampleCount+' 条样本'].filter(Boolean).join(' · '):'';
      updateScene(selected,dataset);
      showConditions(level);
      $('robustnessFields').disabled=role==='viewer'||!!busy||!!pending;
      $('saveDraft').disabled=role==='viewer'||!!busy||!!pending;
      $('robPreviewBadge').hidden=dataset;
      $('robustnessTitle').textContent=title+' · '+modeLabel();
      const readOnly=role==='viewer',scopeConfirmed=$('robustnessScope').checked;
      $('preflight').disabled=readOnly||!!busy||!!pending||!dataset||!inputReady()||!scopeConfirmed;
      $('preflight').textContent=busy==='正在预检查…'?'检查中…':checked?'重新预检查':'执行预检查';
      $('startTest').disabled=readOnly||!!busy||!dataset||(!pending&&!checked);
      $('startTest').textContent=busy==='正在提交测试…'?'提交中…':pending?'恢复提交':'开始测试';
      $('robustnessLaunchNote').textContent=pending?'待确认提交':checked?'执行计划已就绪':'配置预览';
      const status=$('robustnessStatus');
      status.classList.toggle('flow-success',!!checked&&!busy&&!failure);
      status.classList.toggle('flow-errors',!!failure&&!busy);
      status.textContent=busy||failure||(pending?'提交结果待确认，可恢复提交。':checked?'✓ 服务器预检查通过，可以开始测试。':
        readOnly?'当前角色仅可查看配置。':!inputReady()?'请在「数据与标注」完成输入检查。':
        scopeConfirmed?'执行预检查后即可开始测试。':'确认所选数据与扰动等级后，即可执行预检查。');
      $('robustnessError').textContent=planStep?'':failure;
      $('robustnessError').hidden=planStep||!failure;
    }
    form.addEventListener('change',event=>{
      if(mode==='simulation'&&event.target.id==='flowRepeat'){
        simDraft.repeat=Number(event.target.value);changed();
      }
    });
    $('simPlan').addEventListener('click',event=>{
      const action=event.target.closest('button');
      if(!action||mode!=='simulation')return;
      event.preventDefault();
      if(action.dataset.errorStep){
        const step=Number(action.dataset.errorStep);
        wizard.show(step===2?1:step);renderPlanStep();return;
      }
      if(role==='viewer'||pending||busy||submitting)return;
      if(action.id==='startSimulation'){
        syncSimulation();
        const issues=W.configurationErrors(simDraft);
        if(issues.length||simDraft.preflight?.fingerprint!==W.preflightFingerprint(simDraft)){
          simDraft.preflight=false;renderPlanStep();
          showPlanErrors(issues.length?issues:[{step:5,message:'执行条件已变化，请重新预检查'}]);
          return;
        }
        if(planUI.blackout()){
          if(!dirtyDraft||saveLocalDraft(false))void planUI.launchBlackout(action);
          return;
        }
        try{
          submitting=true;action.disabled=true;
          const draft=W.clone(simDraft);
          draft.workflow=W.FLOW;draft.owner=live.session.user.name;
          const sourceId=query.get('copyDemo')||query.get('fromRun');
          if(sourceId)draft.origin={runId:sourceId};
          draft.editorDraft=stateForSave();
          const record=W.start(draft,role,RegGaugeTasks.forSimulation());
          location.assign(W.demoURL(projectId,{run:record.snapshot.runId,view:'run',role}));
        }catch(error){
          submitting=false;failure=problemText(error);update();renderPlanStep();
        }
        return;
      }
      if(action.id!=='simPreflight')return;
      syncSimulation();
      const issues=W.configurationErrors(simDraft);
      simDraft.preflight=issues.length?false:{fingerprint:W.preflightFingerprint(simDraft)};
      renderPlanStep();
      if(issues.length)showPlanErrors(issues);
      else {clearPlanErrors();saveLocalDraft(false);$('simPreflight')?.focus({preventScroll:true});}
    });
    function values(){
      if(mode!=='dataset')throw Error('当前用例的仿真执行尚未接入。');
      const selected=inputBinding();
      const name=$('robustnessName').value.trim(),threshold=$('robustnessIou').valueAsNumber;
      if(!selected||!name||!Number.isFinite(threshold)||threshold<=0||threshold>1){
        wizard.reveal(!selected?(form.querySelector('input[name="robustnessBinding"]')||$('robustnessName')):!name?$('robustnessName'):$('robustnessIou'));
        if(selected&&name){
          requestAnimationFrame(()=>{openParameters();if(parameterDialog.open)iouControl.focus();});
        }
        throw Error('请填写测试名称、选择绑定，并将 IoU 匹配阈值设在大于 0 且不超过 1 的范围。');
      }
      return {name,kind:test.kind,bindingId:selected.bindingId,expectedBindingSha256:selected.bindingSha256,
        caseIds:[code],severity:selectedSeverity(),seed:$('robustnessSeed').valueAsNumber,
        iouThreshold:threshold,confirmScope:$('robustnessScope').checked};
    }
    function openRun(receipt){
      if(receipt.projectId!==projectId||!receipt.runId)throw Error('服务器回执缺少此项目的运行记录。');
      submitting=true;
      try{if(localStorage.getItem(storageKey)===lastSaved)localStorage.removeItem(storageKey);}catch{}
      location.href=RegGaugeTesting.url({project:projectId,run:receipt.runId,view:'run',role});
    }
    async function recover(){
      const requestId=pending.requestId;
      let receipt;
      try{receipt=await live.gateway.receipt(requestId);}
      catch(error){if(error.status===404)return false;throw error;}
      if(receipt.requestId!==requestId||receipt.projectId!==projectId)throw Error('服务器返回的回执与当前提交不一致。');
      api.clearRobustnessIntent(projectId,account,code,requestId);
      openRun(receipt);
      return true;
    }

    form.addEventListener('click',event=>{
      const card=event.target.closest('button[data-mode]');
      if(!card||card.matches(':disabled')||card.dataset.mode===mode||modeDialog.open)return;
      requestedMode=card.dataset.mode;
      modeOpener=card;
      $('flowDialogTitle').textContent='切换测试方式';
      const targetLabel=requestedMode==='simulation'?'仿真测试':'数据集测试';
      $('flowDialogBody').innerHTML=`<p>将改为<strong>${targetLabel}</strong>。所选用例均支持新方式。</p>
        <p>数据集与场景草稿分别保留，输入检查和用例参数需要重新确认。</p>`;
      $('flowDialogFooter').innerHTML='<button type="button" data-dialog-close>取消</button><button type="button" id="dialogConfirm" class="primary">切换方式</button>';
      modeDialog.setAttribute('aria-describedby','flowDialogBody');
      modeDialog.showModal();
      $('flowDialogBody').scrollTop=0;
      modeDialog.querySelector('[data-dialog-close]').focus({preventScroll:true});
    });
    let leaveTarget=null;
    window.addEventListener('click',event=>{
      if(!dirtyDraft||busy||pending||submitting||role==='viewer'||modeDialog.open||
         event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
      const link=event.target.closest('a[href]');
      const nav=event.target.closest('.global-nav [data-nav]');
      if(!nav&&(!link||link.hasAttribute('download')||link.getAttribute('href').startsWith('#')||link.target==='_blank'))return;
      const to=nav?destinations[nav.dataset.nav]?.(role):link.href;
      if(!to||new URL(to,location.href).origin!==location.origin)return;
      event.preventDefault();event.stopImmediatePropagation();
      leaveTarget=to;modeOpener=nav||link;
      $('flowDialogTitle').textContent='保存当前测试草稿？';
      $('flowDialogBody').innerHTML='<p>当前还有未保存的修改。保存后可在此浏览器继续配置。</p><p id="robLeaveError" role="alert"></p>';
      $('flowDialogFooter').innerHTML='<button type="button" data-leave-draft="discard">放弃本次修改</button><button type="button" data-leave-draft="stay">继续编辑</button><button type="button" data-leave-draft="save" class="primary">保存并离开</button>';
      modeDialog.showModal();
    },true);
    window.addEventListener('beforeunload',event=>{
      if(dirtyDraft&&!submitting&&!pending&&role!=='viewer'){event.preventDefault();event.returnValue='';}
    });
    modeDialog.addEventListener('click',event=>{
      if(leaveTarget){
        const button=event.target.closest('button');
        if(!button)return;
        if(button.dataset.leaveDraft==='stay'||button.hasAttribute('data-dialog-close')){modeDialog.close();return;}
        if(button.dataset.leaveDraft==='save'&&!saveLocalDraft(false)){
          $('robLeaveError').textContent=$('robDraftFeedback').textContent;return;
        }
        if(!['save','discard'].includes(button.dataset.leaveDraft))return;
        const target=leaveTarget;dirtyDraft=false;modeDialog.close();
        void window.RegGaugeNavigate(target);
        return;
      }
      if(!requestedMode)return;
      const control=event.target.closest('button');
      if(!control||!modeDialog.open)return;
      if(control.hasAttribute('data-dialog-close')){
        modeDialog.close();
        return;
      }
      if(control.id!=='dialogConfirm'||!requestedMode)return;
      if(role==='viewer'||pending||busy||requestedMode==='simulation'&&!simulationApplicable){
        modeDialog.close();
        return;
      }
      const name=$('robustnessName');
      const useDefault=!name.value.trim()||name.value===defaultName();
      mode=requestedMode;
      changed();
      if(simDraft.caseConfigs[code])simDraft.caseConfigs[code].configured=false;
      simDraft.simulation.check=null;
      if(mode==='dataset'){
        $('simParameters').replaceChildren();
        $('simPlan').replaceChildren();
      }
      if(useDefault)name.value=defaultName();
      checked=null;inputHash=null;inputError='';
      failure='';
      parametersNeedReview=true;
      $('robustnessScope').checked=false;
      $('robustnessTitle').textContent=title+' · '+modeLabel();
      wizard.setSteps(stepsForMode());
      modeDialog.close();
      update();
      renderPlanStep();
    });
    modeDialog.addEventListener('close',()=>{
      if(modeDialog.open)return;
      requestedMode=null;leaveTarget=null;
      modeOpener?.focus({preventScroll:true});
      modeOpener=null;
    });
    $('robustnessScope').addEventListener('input',()=>{
      if($('robustnessScope').checked)parametersNeedReview=false;
    });
    form.addEventListener('input',event=>{
      if(event.target.id==='blackoutMode')return;
      if(event.target.name==='robustnessBinding'){
        datasetSelected=false;inputHash=null;inputError='';
        $('robustnessScope').checked=false;
      }
      if(event.target.id==='flowSeed')simDraft.seed=event.target.value===''?'':Number(event.target.value);
      if(event.target.id==='flowRepeat')simDraft.repeat=Number(event.target.value);
      changed();
      checked=null;
      failure='';
      update();
    });
    form.addEventListener('submit',async event=>{
      event.preventDefault();
      if(wizard.step!==5||$('preflight').disabled)return;
      failure='';checked=null;busy='正在预检查…';update();
      try{
        const configuration=values();
        const record=await api.checkRobustness(projectId,configuration);
        if(!record.valid){
          failure=(record.errors||[]).map(problemText).join('。')||'服务器预检查未通过。';
        }else if(!/^[a-f0-9]{64}$/.test(record.checkSha256)||!record.caseIds?.includes(code)){
          throw Error('预检查回执缺少当前用例的有效摘要。');
        }else checked={record,configuration};
      }catch(error){failure=problemText(error);}
      finally{busy='';update();}
    });
    $('startTest').addEventListener('click',async()=>{
      if($('startTest').disabled)return;
      busy='正在提交测试…';failure='';update();
      try{
        if(pending&&await recover())return;
        const input=pending?.values||{...checked.configuration,expectedCheckSha256:checked.record.checkSha256};
        openRun(await api.startRobustness(projectId,account,code,input));
      }catch(error){
        failure=problemText(error);
        try{
          pending=api.pendingRobustness(projectId,account,code);
          if(pending&&await recover())return;
        }catch(recovery){failure+=' · '+problemText(recovery);}
        if(!pending)checked=null;
      }finally{
        if(!submitting){busy='';update();}
      }
    });
    if(restored?.scene){
      const fields={simEnvironment:'environment',simMap:'map',simScene:'scene',simWeather:'weather',simControl:'control',simDelta:'fixedDelta',simHz:'sensorHz',simDuration:'duration'};
      for(const [id,property] of Object.entries(fields)){
        const field=$(id),value=restored.scene[property];
        if(field.options){
          if(Array.from(field.options).some(o=>!o.disabled&&o.value===String(value)))field.value=String(value);
        }else if(typeof value==='number'||value===null)field.value=value==null?'':String(value);
      }
    }
    update();
    syncSimulation();
    const savedCfg=restored?.parameter;
    if(savedCfg&&typeof savedCfg==='object'&&Array.isArray(savedCfg.selectedMetrics)&&Array.isArray(savedCfg.levels)&&savedCfg.fields&&savedCfg.thresholds){
      simDraft.caseConfigs[code]=W.clone(savedCfg);
      simDraft.caseConfigs[code].configured=sourceMatches&&savedCfg.templateVersion===W.TEMPLATE_VERSION&&savedCfg.configured===true;
    }
    if(mode==='simulation'&&sourceMatches&&restored.sceneCheck===W.inputFingerprint(simDraft)){
      sceneChecks=W.inputChecks(simDraft);
      simDraft.simulation.check={items:sceneChecks,ok:sceneChecks.every(check=>check.ok),fingerprint:restored.sceneCheck};
      updateScene(binding(),false);
    }
    if(mode==='simulation'&&sourceMatches&&restored.simPreflight===W.preflightFingerprint(simDraft)&&!W.configurationErrors(simDraft).length){
      simDraft.preflight={fingerprint:restored.simPreflight};
    }
    if(mode==='simulation'&&wizard.step>1){
      const issues=W.configurationErrors(simDraft,wizard.step-1);
      if(issues.length){
        const first=Math.min(...issues.map(issue=>issue.step));
        wizard.show(first===2?1:first);
        showPlanErrors(issues);
      }
    }
    renderPlanStep();
    if(openCaseSelection){
      saveLocalDraft(false);
      const address=new URL(location.href);
      address.searchParams.delete('chooseCase');
      address.searchParams.delete('preferredBinding');
      history.replaceState(null,'',address);
    }
  }


  function comparison(run){
    const details=run.resultSummary?.details;
    const metrics=[['precision','Precision'],['recall','Recall'],['ap50','AP50']];
    const percent=value=>Number.isFinite(value)?(value*100).toLocaleString('zh-CN',{maximumFractionDigits:2})+'%':'—';
    const delta=value=>Number.isFinite(value)?(value*100).toLocaleString('zh-CN',{maximumFractionDigits:2,signDisplay:'exceptZero'})+' 个百分点':'—';
    const rows=details?.conditions?.flatMap(condition=>{
      const key=condition.condition_id,observed=details.conditionMetrics?.[key];
      if(!observed)return [];
      const title=`L${condition.severity} · ${conditionDetail(condition)}`;
      return metrics.map(([id,label])=>`<tr><td>${esc(condition.case_id)} · ${esc(title)}</td><th scope="row">${label}</th>
        <td>${percent(details.conditionMetrics?.clean?.[id])}</td><td>${percent(observed[id])}</td>
        <td>${delta(details.changesFromClean?.[key]?.[id]?.absoluteChange)}</td></tr>`);
    })||[];
    if(!rows.length)return '';
    return `<div class="flow-subsection" id="robustnessComparison"><h2>原图与扰动图对比</h2>
      <div class="flow-table-scroll"><table class="flow-table"><thead><tr><th>扰动条件</th><th>指标</th><th>原图</th><th>扰动后</th><th>变化</th></tr></thead>
      <tbody>${rows.join('')}</tbody></table></div>
      ${details.inferenceCalls!=null?`<p class="flow-help">实际推理 ${esc(details.inferenceCalls)} 次</p>`:''}
      ${isSensorRun(run)?'<p class="flow-help">静态图像信号衰减/黑屏评价；未评价真实传感器故障发现、降级状态、响应时间或恢复时间。</p>':''}</div>`;
  }

  return {supported,profile,isRun,isSensorRun,available,bindingName,configURL,editDemoURL,limits,mount,comparison,conditionDetail};
})();
