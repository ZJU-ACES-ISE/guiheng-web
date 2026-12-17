'use strict';

window.RegGaugeDatasetMainflow=(()=>{
  const code='TC-ACC-02';
  const steps=[[1,'执行方式与模型'],[3,'数据与标注'],[4,'参数与判定'],[5,'检查并启动']];
  const $=id=>document.getElementById(id);
  const esc=value=>RegGaugeProjects.esc(value);
  const badge=(text,color='neutral')=>`<span class="flow-pill ${color}">${esc(text)}</span>`;
  const field=(name,control)=>`<label class="flow-field"><span>${esc(name)}</span>${control}</label>`;
  const handleProblem=problem=>[problem?.message||'操作失败',problem?.code,
    problem?.traceId&&'追踪编号 '+problem.traceId].filter(Boolean).join(' · ');
  const runStatus=status=>({queued:'排队中',running:'执行中',succeeded:'执行成功',failed:'执行失败',
    stopped:'已终止',cancelled:'已取消',terminated:'已终止',rejected:'已拒绝',paused:'已暂停',
    pausing:'正在暂停',resuming:'正在恢复',pending:'等待执行'})[status]||status||'状态未知';
  const scopeLabel=data=>{
    if(data?.scope==='range'&&data.start!=null&&data.end!=null)return `第 ${data.start}–${data.end} 条样本`;
    return ({all:'全部样本',range:'指定范围',valid:'有效样本'})[data?.scope]||'待选择';
  };
  const route=(project,role,values)=>RegGaugeTesting.url({project,role,...values});
  const navRoute=(name,role)=>({
    '首页':RegGaugeProjects.home,'工作台':RegGaugeProjects.hall,
    '知识库':RegGaugeProjects.knowledge,'结果与报告':RegGaugeProjects.center,
    '系统管理':RegGaugeProjects.system,
  })[name]?.(role);

  function matches(live){
    const config=live.run?.snapshot?.configuration||live.draft;
    const cases=config?.selected||live.run?.caseIds;
    return config?.executionMode==='dataset'&&cases?.length===1&&cases[0]===code&&
      (live.run?.executionPurpose||config.executionPurpose)==='engineering-validation';
  }

  function mount(live){
    RegGaugeProjects.selectGlobal('工作台');
    if(live.run) showRun(live);
    else editDraft(live);
  }

  function editDraft(live){
    const {api,projectId,role}=live, P=RegGaugeProjects;
    const viewParts=RegGaugeDatasetFlowView;
    const main=$('main');
    const q=new URLSearchParams(location.search);
    const fromRun=q.get('fromRun');
    let testCase=RegGaugeTesting.caseById(code);
    let draft=live.draft, work=editableValues(draft);
    let step=Number(q.get('step')||draft.step);
    if(!steps.some(([value])=>value===step))step=3;
    let datasets=live.datasets||[];
    const definitions=live.definitions.get(code)||{};
    const parameters=definitions.parameters?.fields||[];
    const metrics=(definitions.metrics?.items||[]).filter(metric=>metric.executionSupported!==false);
    const models=live.options.filter(model=>model.selectable&&model.executionSupported&&model.adapterVersionId);
    const launcher=live.launcher(projectId);
    const contracts=new Map(), bindings=new Map(), samplesByVersion=new Map();
    let previousRun=null;
    let input=null, preflight=draft.preflight, busy='', status='', issues=[], pending=null, conflict=null, leaving=false;
    try{pending=launcher.pending(draft.draftId);}catch(error){issues=[{message:handleProblem(error)}];}
    if(pending)step=5;

    function editableValues(data){
      return structuredClone({
        name:data.name,notes:data.notes||'',model:data.model,adapter:data.adapter,dataset:data.dataset,
        caseConfigs:data.caseConfigs||{},seed:data.seed,
      });
    }
    function configuration(){
      const defaults={
        fields:{},overrides:{},selectedMetrics:metrics.map(metric=>metric.id),thresholds:{},decisionMode:'result-only',
        metricVersion:definitions.metrics?.version,templateVersion:definitions.parameters?.version,levels:[],note:'',
      };
      return {...defaults,...work.caseConfigs[code]};
    }
    function changes(){
      const previous=editableValues(draft);
      return Object.fromEntries(Object.entries(work).filter(([key,value])=>JSON.stringify(value)!==JSON.stringify(previous[key])));
    }
    const dirty=()=>Object.keys(changes()).length>0;
    const decision=()=>({'result-only':'仅输出结果',approved:'应用已批准规则',draft:'试算规则草稿'})[configuration().decisionMode]||configuration().decisionMode;
    const outsideScope=()=>draft.status!=='draft'||draft.repeat!==1||configuration().decisionMode!=='result-only';
    const readOnly=()=>role==='viewer'||!!pending||!!conflict||outsideScope();
    const model=()=>live.options.find(item=>item.modelVersionId===work.model&&item.adapterVersionId===work.adapter);
    const dataset=()=>datasets.find(item=>item.datasetVersionId===work.dataset?.id);
    const checkedInput=()=>input?.revision===draft.revision&&!dirty()?input:null;
    const currentInput=()=>!!dataset()?.selectable&&checkedInput()?.valid===true;
    const currentPreflight=()=>preflight?.valid===true&&/^[a-f0-9]{64}$/i.test(preflight.fingerprint)&&!dirty();
    const disabled=(condition)=>condition?'disabled':'';
    const option=(value,label,selected)=>`<option value="${esc(value)}" ${value===selected?'selected':''}>${esc(label)}</option>`;
    const contractLink=step=>work.model&&work.adapter?P.withUIVersion('models.html?'+new URLSearchParams({
      project:projectId,role,version:work.model,revision:work.adapter,step,
    })):P.models(projectId,role);
    const contractLabel=item=>{
      const revision=contracts.get(work.adapter)?.revisionNo??item?.adapterRevision;
      return revision!=null?`契约 r${revision}`:work.adapter?'已绑定契约':'待选择契约';
    };
    const bindingId=item=>item?.bindingIds?.[0]||model()?.bindings?.find(binding=>
      binding.datasetVersionId===item?.datasetVersionId)?.bindingId;
    const retest=()=>draft.name.endsWith(' · 复测')||!!fromRun&&previousRun?.runId===fromRun;

    function selectStep(next){
      step=next;
      history.replaceState(null,'',route(projectId,role,{task:draft.draftId,step,...(fromRun?{fromRun}:{})}));
      render();
      main.querySelector('.flow-stepper')?.scrollIntoView({block:'nearest'});
      main.querySelector('[aria-current="step"]')?.focus({preventScroll:true});
    }

    function notice(){
      return issues.length?`<div class="flow-errors" id="flowErrors" role="alert"><strong>请核对以下信息</strong><ul>
        ${issues.map(issue=>`<li>${issue.step?`第 ${esc(issue.step)} 步 · `:''}${[issue.field,issue.message,issue.code].filter(Boolean).map(esc).join(' · ')}</li>`).join('')}
      </ul>${conflict?'<button type="button" id="reviewDraftConflict">核对服务器修订</button>':''}</div>`:'';
    }

    function draftContext(){
      if(draft.status!=='draft')return '';
      const origin=fromRun&&previousRun?.runId===fromRun;
      return `<div class="flow-notice flow-record-context" data-draft-context="${esc(draft.draftId)}">
        <strong>${pending?'正在确认既有提交':'当前是未提交的执行草稿'}</strong>
        <span>草稿编号：${esc(draft.draftId)}。启动后将创建独立运行，历史结果、复核和报告继续保留。</span>
        ${previousRun?`<span>${origin?'来源运行':'当前用例的最近运行'} ${esc(previousRun.runId)}：${esc(runStatus(previousRun.status))}。</span>
          <a data-flow-leave href="${esc(route(projectId,role,{run:previousRun.runId,view:'config'}))}">查看该运行的数据与配置 ↗</a>`:''}
      </div>`;
    }

    async function loadPreviousRun(){
      const sameCase=run=>{
        const config=run?.snapshot?.configuration, cases=run?.caseIds||config?.selected;
        return run?.projectId===projectId&&(!config||config.executionMode==='dataset')&&
          (run.executionPurpose||config?.executionPurpose)==='engineering-validation'&&cases?.length===1&&cases[0]===code;
      };
      if(fromRun){
        try{
          const source=await api.run(fromRun);
          if(sameCase(source))return source;
        }catch{/* The project history still identifies the latest run when the source is unavailable. */}
      }
      const {items}=await api.projectRuns(projectId,1,undefined,100);
      return items.filter(sameCase).sort((a,b)=>(b.requestedAt||'').localeCompare(a.requestedAt||''))[0];
    }

    function modelPage(){
      return `<div class="flow-section-heading"><h2>本次用例执行方式</h2><p>此处修改仅应用于当前执行配置。</p></div>
        <div class="flow-mode-grid" role="group" aria-label="测试方式">
          <button class="flow-mode-card selected" type="button" aria-pressed="true"><span class="flow-mode-icon" aria-hidden="true">▤</span><span class="flow-mode-check" aria-hidden="true">✓</span>
            <strong>数据集测试</strong><span class="flow-mode-kicker">固定样本 · 可重复评测</span><p>绑定数据版本与标注，配置样本范围并查看指标与失败样本。</p><span class="flow-mode-count">本用例适用 <span>本次已选</span></span></button>
          <button class="flow-mode-card" type="button" aria-pressed="false" disabled><span class="flow-mode-icon" aria-hidden="true">⌘</span><span class="flow-mode-check" aria-hidden="true"></span>
            <strong>仿真测试</strong><span class="flow-mode-kicker">动态场景 · 时序交互</span><p>本用例仅适用数据集测试。</p><span class="flow-mode-count">本用例不适用 <span>不适用</span></span></button>
        </div>
        <div class="flow-form-grid">
          <div class="flow-field"><span>所属项目</span><strong>${esc(P.name(projectId))}</strong><small>本次执行属于当前项目</small></div>
          <label class="flow-field"><span>测试名称 <em>*</em></span><input id="flowName" required maxlength="80" value="${esc(work.name)}"></label>
          </div><div class="flow-subsection"><div class="flow-section-heading"><h2>被测模型与契约</h2><a data-flow-leave href="${esc(P.models(projectId,role))}">管理模型与契约 ↗</a></div>
          ${live.options.length?`<div class="flow-model-list" role="group" aria-label="本次执行的模型与契约">${live.options.map(item=>viewParts.radio({
            name:'mainflowModel',value:models.indexOf(item),title:item.name,version:item.versionLabel,selected:item===model(),
            enabled:models.includes(item),note:[item.adapterVersionId&&`契约 r${item.adapterRevision??'—'}`,'2D 目标检测',
              models.includes(item)?'已通过运行绑定校验':item.blockers?.[0]?.message].filter(Boolean).join(' · '),
          })).join('')}</div>`:'<p class="flow-help">请选择已通过预运行的模型契约。</p>'}
          ${model()?`<div class="flow-inline-info">已绑定 ${esc(model().versionLabel)} / ${esc(contractLabel(model()))}。数据与标注按当前契约准备。</div>`:''}
          <details><summary>备注</summary>${field('备注',`<input id="flowNotes" maxlength="10000" value="${esc(work.notes)}">`)}</details>
        </div>`;
    }

    function modelContract(){
      const selected=model(), record=contracts.get(work.adapter), config=record?.config;
      const dimensions=Array.isArray(config?.shape)?config.shape.join(','):config?.shape;
      const layout=[config?.layout,config?.color].filter(Boolean).join(' / ');
      const bound=viewParts.protocolDetails(bindings.get(bindingId(dataset())));
      const inputLabel=[config?.inputName,dimensions,layout].filter(Boolean).join(' · ')||bound?.input;
      const preprocessing=[({adapter:'平台适配',model:'模型内部'})[config?.preprocess],
        config?.resize,config?.normalization&&`归一化 ${config.normalization==='none'?'关闭':config.normalization}`].filter(Boolean).join(' · ')||bound?.preprocessing;
      const source=[selected?.name||work.model,selected?.versionLabel,contractLabel(selected)].filter(Boolean).join(' · ');
      const state=!work.adapter?'请先在「执行方式与模型」选择模型契约。':
        record===undefined?'正在读取模型契约…':'契约详情暂不可用。';
      return `<div class="flow-section-heading"><div><h2>从模型契约继承 · 只读</h2>
        <p>输入尺寸、颜色空间和预处理由模型接入统一维护。</p></div>
        ${work.adapter?badge([contractLabel(selected),selected?.versionLabel].filter(Boolean).join(' · '),'blue'):''}</div>
        ${config||inputLabel||preprocessing?`<dl><div><dt>输入</dt><dd>${esc(inputLabel||'契约未提供')}</dd></div>
          <div><dt>预处理</dt><dd>${esc(preprocessing||'契约未提供')}</dd></div>
          <div><dt>契约来源</dt><dd>${esc(source)}</dd></div></dl>`:`<p class="flow-help">${state}</p>`}
        <a data-flow-leave href="${esc(contractLink(2))}">${role==='viewer'?'查看模型契约':'查看或修订模型契约'} ↗</a>`;
    }

    function annotationFormat(item){
      const binding=bindings.get(bindingId(item));
      return binding?.provenance?.annotationFormat||binding?.protocol?.annotation_format||
        item.annotationFormat||(item.bindingIds?.length?'运行绑定内的标注':'标注格式未提供');
    }

    function datasetLibrary(){
      if(!datasets.length)return `<div class="dataset-empty"><div class="dataset-empty-main"><div>
        <h3>${work.model?'暂无符合当前契约的数据版本':'请先选择模型与契约'}</h3>
        <p>${work.model?'登记样本与标注并完成样例预运行后，可在这里选择数据版本。':'数据版本按所选模型契约筛选。'}</p>
        </div></div></div>`;
      return `<div class="flow-table-scroll dataset-library" tabindex="0" role="region" aria-label="项目数据集版本">
        <table class="flow-table"><thead><tr><th scope="col">数据集 / 版本</th><th scope="col">输入 / 标注格式</th>
          <th scope="col">样本与配对</th><th scope="col">选择状态</th></tr></thead><tbody>
        ${datasets.map(item=>{
          const selected=item.datasetVersionId===work.dataset?.id;
          const blocker=item.blockers?.[0]?.message;
          return `<tr class="${selected?'selected':''}"><td>
            <button type="button" class="flow-asset ${selected?'selected':''}" data-main-dataset="${esc(item.datasetVersionId)}"
              aria-label="选择 ${esc(item.name)} ${esc(item.versionLabel)}" aria-pressed="${selected}" ${disabled(!item.selectable)}>
              <strong>${esc(item.name)}</strong><small>${esc(item.versionLabel)}</small>
              ${!selected&&item.selectable?'<span class="dataset-select-hint">选择此版本 →</span>':''}</button></td>
            <td>${esc(({image:'图像',pointcloud:'点云'})[item.modality]||item.modality||'模态未提供')}
              <small ${selected?'id="mainflowAnnotationFormat"':''}>${esc(annotationFormat(item))}</small></td>
            <td>${item.sampleCount!=null?`${esc(item.sampleCount)} 条样本`:'样本数未提供'}
              <small>${item.bindingIds?.length?'沿用运行绑定的标注配对':'未关联运行绑定'}</small></td>
            <td>${!item.selectable?badge(selected?'已选 · 不可用':'不可用','amber'):selected?badge('✓ 已选择','blue'):'<span class="dataset-muted">未选择</span>'}
              ${blocker?`<small>${esc(blocker)}</small>`:''}</td></tr>`;
        }).join('')}</tbody></table></div>`;
    }

    function inputState(){
      if(busy==='正在检查输入…')return ['检查中','neutral'];
      if(!work.dataset?.id)return ['待选择数据集','neutral'];
      if(!dataset()?.selectable)return ['数据版本不可用','amber'];
      const checked=checkedInput();
      if(!checked)return ['待检查','neutral'];
      return checked.valid?['检查通过','green']:['待处理','amber'];
    }

    const sampleInfo=()=>samplesByVersion.get(work.dataset?.id);
    const hasCompleteManifest=()=>!!sampleInfo()?.registered&&sampleInfo().rows.length===dataset()?.sampleCount;
    function scopeRows(){
      const scope=work.dataset, rows=sampleInfo()?.rows||[];
      const split=scope?.split&&scope.split!=='all'?rows.filter(row=>row.split===scope.split):rows;
      if(scope?.scope==='valid')return split.filter(row=>row.annotation);
      if(scope?.scope==='range')return split.slice(Math.max(0,(scope.start||1)-1),scope.end??split.length);
      return split;
    }
    function selectedCount(){
      const checked=currentInput()?input.facts?.sampleCount:null;
      if(Number.isInteger(checked))return checked;
      if((work.dataset?.scope||'all')==='all'&&(!work.dataset?.split||work.dataset.split==='all'))return dataset()?.sampleCount;
      return hasCompleteManifest()?scopeRows().length:null;
    }
    function sampleScope(){
      const scope=work.dataset, details=sampleInfo(), selected=dataset(), count=selectedCount();
      const canEdit=hasCompleteManifest();
      const splits=[...new Set([...(details?.rows||[]).map(row=>row.split),scope.split].filter(value=>value&&value!=='all'))];
      const scopeOptions=[['all','当前划分的全部样本'],['range','指定序号范围'],['valid','仅完整配对样本']];
      const max=scope.split&&scope.split!=='all'?(details?.rows||[]).filter(row=>row.split===scope.split).length:selected.sampleCount;
      return `<div class="flow-section-heading"><div><h2>样本范围与标注</h2>
        <p>${canEdit?'按数据划分与样本范围核对标注配对。':'使用运行绑定登记的样本范围与配对标注。'}</p></div>
        <span id="mainflowScopeCount">${count!=null?badge(count+' 条纳入测试'):''}</span></div>
        <div class="flow-form-grid">
          ${field('数据划分',`<select id="mainflowSplit" ${disabled(!canEdit)}>${option('all','全部划分',scope.split||'all')}${splits.map(split=>option(split,split,scope.split)).join('')}</select>`)}
          ${field('样本范围',`<select id="mainflowScope" ${disabled(!canEdit)}>${scopeOptions.map(([value,label])=>option(value,label,scope.scope||'all')).join('')}</select>`)}
          ${scope.scope==='range'?[
            ['start','起始序号',scope.start??1],['end','结束序号',scope.end??max],
          ].map(([key,label,value])=>field(label,`<input type="number" data-main-scope="${key}" min="1" ${max>0?`max="${max}"`:''} value="${esc(value)}" ${disabled(!canEdit)}>`)).join(''):''}
          ${scope.scope==='valid'?field('排除原因',`<input data-main-scope="excludeReason" value="${esc(scope.excludeReason||'')}" ${disabled(!canEdit)}>`):''}
        </div>
        <div id="mainflowSamplePreview">${viewParts.samplePreview(scopeRows(),details===undefined?'正在读取样本清单…':undefined)}</div>`;
    }

    function datasetPage(){
      const selected=dataset(), scope=work.dataset;
      const classes=[...new Set([...(selected?.categoryIds||[]),...Object.keys(scope?.mapping||{})])];
      const names=new Map((sampleInfo()?.classes||[]).map(item=>[String(item.id),item.name]));
      return `<section id="datasetSelection" class="dataset-selection" tabindex="-1">
        <div class="flow-section-heading"><div><h2>选择数据集版本</h2>
          <p>固定数据与标注版本，让基准与扰动测试使用同一批样本。</p></div>
          ${!readOnly()?`<a class="dataset-register" data-flow-leave href="${esc(contractLink(3))}">＋ 登记新数据</a>`:''}</div>
        <div class="dataset-input-requirement"><span>本次所需输入</span><strong>图像 · 目标检测</strong>
          <span>样本与标注配对；模型输出与真值分别映射到统一类别</span></div>
        <section id="mainflowModelContract" class="flow-inherited-config" tabindex="-1">${modelContract()}</section>
        ${datasetLibrary()}
      </section>
      ${selected?`<section id="mainflowScopeSection" class="flow-subsection dataset-subsection" tabindex="-1">
        ${sampleScope()}
      </section>
      <section id="mainflowMapping" class="flow-subsection dataset-subsection" tabindex="-1">
        <div class="flow-section-heading"><div><h2>类别映射</h2><p>将所选数据版本的真值类别映射到模型契约对应的统一类别。</p></div>
          <span id="mainflowMappingState">${badge(scope.mappingConfirmed?'已确认此数据版本':'此数据版本待确认',scope.mappingConfirmed?'green':'amber')}</span></div>
        ${classes.length?`<div class="flow-table-scroll" tabindex="0" role="region" aria-label="数据集类别映射">
          <table class="flow-table dataset-mapping-table"><thead><tr><th scope="col">数据集类别 ID</th><th scope="col">数据真值类别</th><th scope="col">平台统一类别</th></tr></thead>
            <tbody>${classes.map(id=>`<tr><td>${esc(id)}</td><td data-main-category-name="${esc(id)}">${esc(names.get(String(id))||'—')}</td><td><label class="flow-field">
              <span class="sr-only">数据类别 ${esc(id)}</span><input data-main-category="${esc(id)}" value="${esc(scope.mapping?.[id]??'')}">
            </label></td></tr>`).join('')}</tbody></table></div>`:'<p class="flow-help">此数据版本未提供类别明细。</p>'}
        <label class="flow-check-label flow-map-confirm"><input type="checkbox" id="flowMappingConfirmed" ${scope.mappingConfirmed?'checked':''}> 我已核对类别映射</label>
      </section>`:''}
      ${selected?`<section class="dataset-baseline"><h3>基准配对</h3><div><strong>原始输入</strong><p>按所选版本、样本范围与类别映射评价准确性。</p></div></section>`:''}
      <section class="flow-input-check dataset-checks" aria-labelledby="mainflowCheckTitle">
        <div class="flow-section-heading"><div><h2 id="mainflowCheckTitle">数据检查</h2>
          <p>检查数据版本、样本、标注与类别映射。</p></div>
          <button id="checkInput" type="button" class="primary" ${disabled(readOnly()||busy||!selected?.selectable)}>${currentInput()?'重新检查':'检查当前输入'}</button></div>
        <div class="dataset-check-summary" role="status"><span data-main-input-state>${badge(...inputState())}</span>
          <span id="mainflowCheckResult">${checkDetail()}</span></div>
        <div id="mainflowInputChecks">${inputCheckTable()}</div>
      </section>`;
    }

    function inputCheckTable(){
      const check=checkedInput();
      const checks=[
        ['数据版本与运行绑定','datasetSelection','核对版本与模型契约。'],
        ['样本范围与标注','mainflowScopeSection','核对本次范围内的输入与真值。'],
        ['类别映射','mainflowMapping','核对真值类别及映射确认。'],
      ];
      return viewParts.table('输入检查项目与结果',['检查项目','状态','检查说明','操作'],checks.map(([name,id,hint])=>
        `<tr><td><strong>${name}</strong></td><td>${badge(check?.valid?'通过':check?'待核对':'待检查',check?.valid?'green':'neutral')}</td>
          <td>${hint}</td><td>${dataset()?`<a href="#${id}">查看配置 ↗</a>`:'—'}</td></tr>`).join(''));
    }

    function checkDetail(){
      if(!dataset()?.selectable)return work.dataset?.id?'请选择可用数据版本后重新检查。':'完成数据准备后即可检查。';
      if(currentInput())return '服务器输入检查通过。';
      if(checkedInput())return esc(checkedInput().errors?.[0]?.message||'请检查数据配置后重试。');
      return '输入检查结果适用于当前配置。';
    }

    function testSummary(){
      const selected=dataset(), boundModel=model();
      const total=selected?.sampleCount;
      const count=selectedCount();
      const sampleLabel=count!=null&&total!=null?`${count} / ${total} 条样本`:count!=null?`${count} 条样本`:'';
      const preparation=[['选择数据集版本',!!selected?.selectable],['确认样本范围与类别映射',!!selected?.selectable&&!!work.dataset?.mappingConfirmed],['检查输入，进入参数配置',currentInput()]];
      return `<aside class="flow-aside dataset-aside"><div class="dataset-aside-heading"><h2>本次测试</h2>${step===3?badge('数据集测试'):''}</div>
        <dl>${step!==3?'<div><dt>测试方式</dt><dd>数据集测试</dd></div>':''}<div><dt>模型版本</dt><dd>${esc(boundModel?.name||(work.model?'所选模型不可用':'待选择'))}
          <small>${esc([boundModel?.versionLabel,contractLabel(boundModel)].filter(Boolean).join(' · '))}</small></dd></div>
          <div><dt>测试用例</dt><dd>1 条<small>${testCase?.name?`${esc(testCase.name)}<br>`:''}${code} · ${esc(testCase?.template||'准确性模板')}</small></dd></div>
          <div><dt>数据版本</dt><dd>${esc(selected?.name||(work.dataset?.id?'所选数据版本不可用':'待选择'))}
            ${selected?`<small>${esc([selected.versionLabel,sampleLabel].filter(Boolean).join(' · '))}</small>`:''}</dd></div>
          ${step===3?`<div><dt>输入状态</dt><dd data-main-input-state>${badge(...inputState())}</dd></div>`:''}</dl>
        ${step===3?`<div class="dataset-aside-next"><h3>准备顺序</h3><ol>${preparation.map(([label,done],index)=>
          `<li class="${done?'done':''}"><span aria-hidden="true">${done?'✓':index+1}</span>${label}</li>`).join('')}</ol></div>
          <p>样本范围、参数和判定依据随运行保存。</p>`:viewParts.path(['输入准备','数据集测试','指标与失败样本'])}
      </aside>`;
    }

    function loadSelectionDetails(){
      const modelId=work.model, adapterId=work.adapter, id=bindingId(dataset()), versionId=dataset()?.datasetVersionId;
      if(modelId&&adapterId&&!contracts.has(adapterId)){
        contracts.set(adapterId,undefined);
        const matches=record=>record?.projectId===projectId&&record.modelVersionId===modelId&&record.id===adapterId;
        void api.contract(modelId,adapterId).then(record=>matches(record)?record:null).catch(()=>null).then(async record=>{
          if(record)return record;
          const version=await api.version(modelId);
          if(version.projectId===projectId)return version.revisions?.find(matches)||null;
          return null;
        }).catch(()=>null).then(record=>{
          contracts.set(adapterId,record);
          if(work.adapter===adapterId&&$('mainflowModelContract'))$('mainflowModelContract').innerHTML=modelContract();
        });
      }
      if(id&&!bindings.has(id)){
        const request=api.binding(id).then(record=>{
          if(record.projectId===projectId&&record.modelVersionId===modelId&&record.adapterVersionId===adapterId&&
            record.bindingId===id&&(!record.datasetVersionId||record.datasetVersionId===versionId))return record;
          return null;
        }).catch(()=>null);
        bindings.set(id,request);
        void request.then(record=>{
          bindings.set(id,record);
          const selected=dataset(), format=$('mainflowAnnotationFormat');
          if(bindingId(selected)===id){
            if(format)format.textContent=annotationFormat(selected);
            if($('mainflowModelContract'))$('mainflowModelContract').innerHTML=modelContract();
          }
        });
      }
      if(versionId&&!samplesByVersion.has(versionId)){
        samplesByVersion.set(versionId,undefined);
        void Promise.resolve(bindings.get(id)).then(binding=>viewParts.samples(live,binding,versionId))
          .catch(()=>null).then(details=>{
            samplesByVersion.set(versionId,details);
            if(dataset()?.datasetVersionId===versionId&&$('mainflowScopeSection')){
              $('mainflowScopeSection').innerHTML=sampleScope();
              const names=new Map((details?.classes||[]).map(item=>[String(item.id),item.name]));
              for(const cell of main.querySelectorAll('[data-main-category-name]')){
                cell.textContent=names.get(cell.dataset.mainCategoryName)||'—';
              }
              refreshInputStatus();
            }
          });
      }
    }

    const caseName=()=>testCase?.name||'2D目标检测准确性测试';
    const template=()=>testCase?.template||'准确性模板';
    const selectedMetrics=()=>metrics.filter(metric=>configuration().selectedMetrics.includes(metric.id));
    const parameterVersion=()=>configuration().templateVersion||definitions.parameters?.version||'未登记';
    const metricSummary=()=>selectedMetrics().map(metric=>metric.name).join('、')||'尚未选择指标';

    function parameterPage(){
      const configured=Object.hasOwn(work.caseConfigs,code);
      return `<div class="flow-section-heading"><div><h2>确认用例参数与判定</h2>
        <p>可选择多个评价指标。本次工程验证仅输出测试结果。</p></div>${badge(decision(),'amber')}</div>
        <div class="flow-form-grid">${field('重复次数',`<select disabled><option>${esc(draft.repeat)} 次</option></select><small>当前工程验证支持单轮运行。</small>`)}
          ${field('主随机种子',`<input id="flowSeed" type="number" step="1" min="0" max="2147483647" value="${esc(work.seed)}" ${disabled(readOnly())}>`)}
        </div><div class="flow-inline-info">参数模板来源 · ${esc(parameterVersion())}</div>
        <div class="flow-section-heading flow-parameter-heading"><h2>逐条参数</h2>
          <button type="button" id="mainflowRules">项目判定规则</button>
          <button type="button" id="mainflowDefaults" ${disabled(readOnly()||!parameters.some(p=>p.default!=null))}>使用模板默认值</button></div>
        <div class="flow-param-cards"><article><div class="flow-param-card-title"><div><small>${code} · ${esc(template())} · ${esc(parameterVersion())}</small>
          <h3>${esc(caseName())}</h3></div>${badge(configured?'已配置':'待配置',configured?'green':'amber')}</div>
          <div class="flow-param-card-body"><div><span>用户配置</span><strong>${parameters.length} 项</strong></div>
            <div><span>平台处理</span><strong>${testCase?.platformCount!=null?testCase.platformCount+' 项':'按模型契约'}</strong></div>
            <div><span>指标 / 判定状态</span><strong>${esc(metricSummary())} · ${esc(decision())}</strong></div></div>
          <div class="flow-param-card-footer"><span>当前用例的技术判定为未判定。</span>
            <button class="primary" type="button" id="editMainParameters">${configured?'查看 / 修改参数':'配置参数'}</button></div>
        </article></div>`;
    }

    function parameterDialog(){
      const config=configuration();
      dialog(caseName()+' · 参数配置',`<form id="mainflowParameterForm">
        <p class="flow-help">${code} · ${esc(template())} · ${esc(parameterVersion())}</p>
        <h3>用例参数</h3><div class="flow-form-grid">${parameters.map(p=>field(p.name,`<input name="${esc(p.id)}"
          type="number" step="any" value="${esc(config.fields?.[p.id]??p.default??'')}" ${p.min!=null?`min="${esc(p.min)}"`:''}
          ${p.max!=null?`max="${esc(p.max)}"`:''} ${p.required?'required':''} ${disabled(readOnly())}>${p.unit?`<small>${esc(p.unit)}</small>`:''}`)).join('')}</div>
        <h3>评价指标</h3><div class="metric-config-list">${metrics.map(metric=>`<label class="flow-check-label">
          <input name="metric" type="checkbox" value="${esc(metric.id)}" ${config.selectedMetrics.includes(metric.id)?'checked':''} ${disabled(readOnly())}>
          <span>${esc(metric.name)}<small> ${esc(metric.unit||'')} ${metric.direction==='lower'?'· 越低越好':metric.direction==='higher'?'· 越高越好':''}</small></span></label>`).join('')}</div>
        <p id="mainflowParameterError" role="alert"></p></form>`,readOnly()?[['关闭']]:[['取消'],['保存参数',()=>{
        const data=new FormData($('mainflowParameterForm'));
        const fields={...config.fields};
        for(const parameter of parameters){
          const value=data.get(parameter.id);
          if(value==='')delete fields[parameter.id];
          else fields[parameter.id]=Number(value);
        }
        work.caseConfigs={...work.caseConfigs,[code]:{...config,fields,selectedMetrics:data.getAll('metric')}};
        change();render();
        requestAnimationFrame(()=>$('editMainParameters')?.focus({preventScroll:true}));
      },true,'applyMainParameters']]);
      const form=$('mainflowParameterForm');
      form.addEventListener('submit',event=>{event.preventDefault();$('applyMainParameters')?.click();});
      $('applyMainParameters')?.addEventListener('click',event=>{
        if(!form.reportValidity()){event.stopImmediatePropagation();return;}
        const invalid=parameters.find(p=>p.minExclusive!=null&&form.elements.namedItem(p.id)?.value!==''&&
          form.elements.namedItem(p.id)?.valueAsNumber<=p.minExclusive);
        if(invalid||metrics.length&&!form.querySelector('[name="metric"]:checked')){
          $('mainflowParameterError').textContent=invalid?`${invalid.name}须大于 ${invalid.minExclusive}。`:'请至少选择一项评价指标。';
          event.stopImmediatePropagation();
        }
      },true);
    }

    async function projectRules(){
      try{
        const result=await api.rules(projectId);
        if(step!==4||leaving||$('flowDialog').open)return;
        const items=result.items||[];
        dialog('项目判定规则',`<p>本次工程验证 · ${esc(decision())}</p>${items.length?viewParts.table('项目判定规则',['规则','版本','状态'],
          items.map(item=>`<tr><td>${esc(item.name||item.ruleId)}</td><td>${esc(item.version||'—')}</td><td>${esc(({DRAFT:'草稿',PENDING:'待确认',CONFIRMED:'已确认',WITHDRAWN:'已撤回'})[item.state]||'—')}</td></tr>`).join('')):'<p>当前项目暂无登记规则。</p>'}`,[['关闭']]);
      }catch(error){if(step===4&&!leaving&&!$('flowDialog').open)dialog('项目判定规则',`<p role="alert">${esc(handleProblem(error))}</p>`,[['关闭']]);}
    }

    function checkPage(){
      const selected=dataset(), plan=currentPreflight()?preflight.plan:null, count=plan?.sampleCount??selectedCount();
      const units=Array.isArray(plan?.units)?plan.units:selected?.selectable?[{repeat:1}]:[];
      const configured=configuration();
      const conditions=parameters.map(p=>[p.name,configured.fields?.[p.id]??p.default]).filter(([,value])=>value!=null);
      return `<div class="flow-section-heading"><div><h2>确认执行计划</h2><p>启动后固定模型、用例、数据版本及本次判定依据。</p></div>
          ${badge(currentPreflight()?'启动前检查通过':'待预检查',currentPreflight()?'green':'amber')}</div>
        <div class="flow-stat-strip"><div><span>测试方式</span><strong>数据集测试</strong></div>
          <div><span>测试用例</span><strong>1<small> 条</small></strong></div>
          <div><span>执行单元</span><strong>${esc(plan?.unitCount??units.length)}<small> 个</small></strong></div>
          <div><span>样本执行次数</span><strong>${esc(count??'—')}</strong></div></div>
        <div class="flow-inline-info"><strong>${esc(model()?.name||'待选择模型')} ${esc(model()?.versionLabel||'')} · ${esc(contractLabel(model()))}</strong>
          <p>${esc(selected?.name||'待选择数据')} ${esc(selected?.versionLabel||'')} · ${count!=null?esc(count)+' 条样本 · ':''}${work.dataset?.mappingConfirmed?'已确认类别映射':'类别映射待确认'}</p></div>
        <section class="flow-subsection"><h2>最终生效判定规则</h2>
          <div class="flow-inline-info"><strong>${esc(caseName())}</strong><p>${esc(decision())}${configured.decisionMode==='result-only'?' · 技术判定为未判定':''}</p></div></section>
        <section class="flow-subsection"><h2>展开的执行单元</h2>${viewParts.table('执行计划',['用例 / 单元','输入条件','轮次','样本数','指标 / 判定规则'],
          units.map((unit,i)=>`<tr><td><strong>${esc(caseName())}</strong><small>${code} / U${i+1} · ${esc(parameterVersion())}</small></td>
            <td>原始输入${conditions.length?`<small>${esc(conditions.map(([label,value])=>`${label}=${value}`).join(' · '))}</small>`:''}</td>
            <td>${esc(unit.repeat??1)}</td><td>${esc(unit.sampleCount??count??'—')}</td><td>${selectedMetrics().map(metric=>
              `<div><strong>${esc(metric.name)}</strong><small>${esc(metric.unit||'')} · ${esc(decision())}</small></div>`).join('')||'尚未选择指标'}</td></tr>`).join('')||
            '<tr><td colspan="5">选择数据版本后查看执行单元。</td></tr>')}</section>
        <div class="flow-input-check"><div class="flow-section-heading"><h2>启动前检查</h2>
          <button id="preflight" type="button" class="primary" ${disabled(readOnly()||busy)}>执行预检查</button></div>
          ${currentInput()?'<p class="flow-success">服务器输入检查通过。</p>':''}
          ${currentPreflight()&&!outsideScope()?'<p class="flow-success">服务器启动前检查通过。可以开始测试。</p>':''}
          ${pending?'<p role="status">提交结果待确认。恢复时会查询或续交同一请求。</p>':''}
        </div>`;
    }

    function render(){
      document.body.classList.add('execution-config-page','dataset-mainflow-page');
      document.body.classList.toggle('dataset-input-page',step===3);
      const current=steps.findIndex(([value])=>value===step);
      const view={1:modelPage,3:datasetPage,4:parameterPage,5:checkPage}[step];
      const title=(retest()?work.name?.replace(/ · 复测$/,''):work.name)||'测试配置';
      main.innerHTML=`<div class="flow-config-header">
        <a class="flow-back-button" data-flow-leave href="${esc(P.cases(projectId,role))}">← 返回项目用例</a>
        <div class="flow-config-title"><h1>${esc(title)}</h1><div class="flow-config-meta">
          <span>${esc(P.name(projectId))}</span><span>${code}</span>${badge('工程验证')}
          <span id="mainflowRetestBadge" class="flow-pill blue" ${retest()?'':'hidden'}>来源复测</span></div></div>
        <button id="saveDraft" type="button" ${disabled(readOnly()||busy)}>保存草稿</button>
      </div>
      <div id="mainflowDraftContext">${draftContext()}</div>
      <nav class="flow-stepper" aria-label="测试配置步骤">${steps.map(([value,label],i)=>`<button type="button" data-flow-step="${value}" ${value===step?'aria-current="step"':''} ${disabled(busy||pending)}>
        <span>${i+1}</span><b>${label}</b></button>`).join('')}</nav>
      ${notice()}
      ${outsideScope()?'<p class="flow-errors">当前草稿仅供查看。此入口支持未归档的一轮仅结果草稿。</p>':''}
      <div class="flow-layout"><section class="panel flow-main-panel">
        <fieldset class="flow-step-content" ${disabled((readOnly()&&step!==4)||busy)}><legend class="sr-only">${steps[current][1]}</legend>${view()}</fieldset>
        <div class="flow-step-footer">
          <button id="previousStep" type="button" ${disabled(current===0||busy||pending)}>上一步</button>
          <span role="status">${current+1} / ${steps.length} · <span id="flowSaveState">${esc(busy||status||(dirty()?'有未保存修改':'服务器草稿 · 修订 '+draft.revision))}</span></span>
          ${step===5?`<button id="startTest" class="primary" type="button" ${disabled(role==='viewer'||busy||(!pending&&(readOnly()||!currentPreflight())))}>${pending?'恢复提交':'开始测试'}</button>`:
            `<button id="nextStep" class="primary" type="button" ${disabled(busy||pending)}>下一步 →</button>`}
          </div>
        </section>${testSummary()}</div>`;
      if(step===3)loadSelectionDetails();
    }

    function refreshInputStatus(){
      const aside=main.querySelector('.dataset-aside');
      if(aside)aside.outerHTML=testSummary();
      const state=main.querySelector('.dataset-check-summary [data-main-input-state]');
      if(state)state.innerHTML=badge(...inputState());
      const result=$('mainflowCheckResult');
      if(result)result.innerHTML=checkDetail();
      const checks=$('mainflowInputChecks');
      if(checks)checks.innerHTML=inputCheckTable();
      const check=$('checkInput');
      if(check)check.textContent=currentInput()?'重新检查':'检查当前输入';
      const mapping=$('mainflowMappingState');
      if(mapping)mapping.innerHTML=work.dataset?.mappingConfirmed?badge('已确认此数据版本','green'):badge('此数据版本待确认','amber');
      const count=$('mainflowScopeCount'),total=selectedCount();
      if(count)count.innerHTML=total!=null?badge(total+' 条纳入测试'):'';
    }

    function change(){
      input=null;
      preflight=null;
      issues=[];
      status='';
      const state=$('flowSaveState');
      if(state)state.textContent=dirty()?'有未保存修改':'服务器草稿 · 修订 '+draft.revision;
      if($('startTest'))$('startTest').disabled=true;
      $('flowErrors')?.remove();
      refreshInputStatus();
    }

    async function perform(label,fn){
      if(busy||role==='viewer')return;
      busy=label;issues=[];status='';render();
      try{await fn();}
      catch(error){
        issues=[{message:handleProblem(error)}];
        if([409,412].includes(error.status)){
          input=null;preflight=null;
          try{
            const latest=await api.draft(draft.draftId);
            if(latest.revision!==draft.revision){
              conflict=latest;
              issues.unshift({message:`服务器已有修订 ${latest.revision}，当前修改仍保留。请核对后继续。`});
            }
          }catch(problem){issues.push({message:'读取最新草稿失败 · '+handleProblem(problem)});}
        }
      }finally{
        busy='';
        if(!leaving)render();
      }
    }

    async function persist(saveStep=false){
      const patch=changes();
      if(saveStep&&step!==draft.step)patch.step=step;
      if(!Object.keys(patch).length){status='草稿已保存';return;}
      const saved=await api.saveDraft(draft.draftId,{expectedRevision:draft.revision,...patch});
      draft=saved;work=editableValues(saved);
      input=null;preflight=saved.preflight;
      status='草稿已保存 · 修订 '+saved.revision;
    }

    async function checkInput(){
      await persist();
      input=await api.inputCheck(draft.draftId,draft.revision);
      if(!input.valid){issues=input.errors||[];return false;}
      return true;
    }
    async function checkAndPrepare(){
      await persist();
      if(!currentInput()&&!await checkInput())return;
      preflight=await api.preflight(draft.draftId,draft.revision);
      if(!preflight.valid)issues=preflight.errors||[];
    }

    function dialog(title,body,actions){
      const dlg=$('flowDialog');
      $('flowDialogTitle').textContent=title;
      $('flowDialogBody').innerHTML=body;
      const footer=$('flowDialogFooter');
      footer.replaceChildren(...actions.map(([name,fn,primary,id])=>{
        const button=document.createElement('button');
        button.type='button';
        if(primary)button.className='primary';
        if(id)button.id=id;
        button.textContent=name;
        button.addEventListener('click',()=>{dlg.close();fn?.();});
        return button;
      }));
      dlg.showModal();
    }
    function go(href,prepare=false){
      if(prepare&&window.RegGaugeNavigate){
        void window.RegGaugeNavigate(href,null,()=>{leaving=true;});
        return;
      }
      leaving=true;
      location.assign(href);
    }
    function reviewConflict(){
      const latest=conflict;
      if(!latest)return;
      const edits=changes(), server=editableValues(latest);
      const serverFields=Object.fromEntries(Object.keys(edits).map(key=>[key,server[key]]));
      const renderFields=values=>`<pre class="flow-pre">${esc(JSON.stringify(values,null,2))}</pre>`;
      const resolve=values=>perform('正在读取数据选项…',async()=>{
        draft=latest;work=values;conflict=null;
        input=null;preflight=null;datasets=[];
        status=`已读取服务器修订 ${latest.revision}${dirty()?' · 修改尚未保存':''}`;
        if(work.model&&work.adapter)datasets=(await api.datasetOptions(projectId,work.model,work.adapter)).items;
      });
      dialog('核对服务器修订',`<p>服务器修订 ${esc(latest.revision)}。请核对修改过的字段，确认后可再次保存。</p>
        ${dirty()?`<h3>服务器中的值</h3>${renderFields(serverFields)}<h3>我的修改</h3>${renderFields(edits)}`:''}`,[
        ['关闭'],['读取服务器版本',()=>resolve(server)],
        ...(dirty()?[['保留我的修改',()=>resolve({...server,...edits}),true]]:[]),
      ]);
    }
    function leave(href){
      if(busy)return;
      if(!dirty()){go(href,true);return;}
      if(conflict){reviewConflict();return;}
      dialog('保存当前测试草稿？','<p>当前有未保存的修改。保存后可从工作台继续。</p>',[
        ['放弃本次修改',()=>go(href,true)],['继续编辑'],['保存并离开',()=>perform('正在保存…',async()=>{await persist(true);go(href,true);}),true],
      ]);
    }
    async function launch(){
      try{
        const receipt=await launcher.launch(draft.draftId,draft.revision,preflight?.fingerprint);
        go(route(projectId,role,{run:receipt.runId,view:'run'}));
      }catch(error){
        pending=launcher.pending(draft.draftId);
        throw error;
      }
    }
    function confirmLaunch(){
      if(role==='viewer'||busy||(!pending&&(readOnly()||!currentPreflight())))return;
      const confirm=()=>perform('正在提交…',launch);
      if(pending){void confirm();return;}
      dialog('确认开始测试',`<p>${esc(work.name)} · TC-ACC-02 · 执行 ${esc(draft.repeat)} 轮</p><p>服务器会保存本次配置快照。</p>`,[
        ['取消'],['确认开始测试',confirm,true,'dialogConfirm'],
      ]);
    }

    main.addEventListener('input',event=>{
      const el=event.target;
      if(el.id==='flowName')work.name=el.value;
      else if(el.id==='flowNotes')work.notes=el.value;
      else if(el.id==='flowSeed')work.seed=el.value===''?null:el.valueAsNumber;
      else if(el.hasAttribute('data-main-scope')){
        const key=el.dataset.mainScope;
        work.dataset={...work.dataset,[key]:key==='excludeReason'?el.value:el.value===''?null:el.valueAsNumber};
        $('mainflowSamplePreview').innerHTML=viewParts.samplePreview(scopeRows());
      }
      else if(el.hasAttribute('data-main-category')){
        const mapping={...work.dataset.mapping,[el.dataset.mainCategory]:el.value};
        work.dataset={...work.dataset,mapping,mappingConfirmed:false};
        $('flowMappingConfirmed').checked=false;
      }else return;
      change();
    });
    main.addEventListener('change',event=>{
      const el=event.target;
      if(el.name==='mainflowModel'){
        const picked=models[Number(el.value)];
        if(!picked)return;
        work={...work,model:picked?.modelVersionId||null,adapter:picked?.adapterVersionId||null,dataset:null};
        datasets=[];change();
        if(picked)void perform('正在读取可用数据集…',async()=>{
          datasets=(await api.datasetOptions(projectId,picked.modelVersionId,picked.adapterVersionId)).items;
        });
        else render();
      }else if(el.id==='mainflowSplit'||el.id==='mainflowScope'){
        if(!hasCompleteManifest()||readOnly())return;
        const split=el.id==='mainflowSplit'?el.value:work.dataset.split||'all';
        const total=sampleInfo().rows.filter(row=>split==='all'||row.split===split).length;
        work.dataset={...work.dataset,split,scope:el.id==='mainflowScope'?el.value:work.dataset.scope,start:1,end:total};
        change();
        $('mainflowScopeSection').innerHTML=sampleScope();
        $(el.id)?.focus({preventScroll:true});
      }else if(el.id==='flowMappingConfirmed'){
        work.dataset={...work.dataset,mappingConfirmed:el.checked};
        change();
      }
    });
    document.addEventListener('click',event=>{
      const item=event.target.closest('button,a');
      if(!item||item.disabled)return;
      if(item.hasAttribute('data-dialog-close')){$('flowDialog').close();return;}
      const destination=navRoute(item.dataset.nav,role);
      if(destination||item.hasAttribute('data-flow-leave')){
        event.preventDefault();leave(destination||item.href);return;
      }
      if(!main.contains(item))return;
      if(item.hasAttribute('data-main-dataset')){
        const id=item.dataset.mainDataset;
        const picked=datasets.find(item=>item.datasetVersionId===id&&item.selectable);
        if(!picked||readOnly()||busy||id===work.dataset?.id)return;
        work.dataset={id,split:'all',scope:'all',mapping:{...picked.suggestedMapping},mappingConfirmed:false};
        change();render();
        main.querySelector(`[data-main-dataset="${CSS.escape(id)}"]`)?.focus({preventScroll:true});
        return;
      }
      if(item.dataset.flowStep)selectStep(Number(item.dataset.flowStep));
      if(item.id==='previousStep'||item.id==='nextStep'){
        const next=steps[steps.findIndex(([value])=>value===step)+(item.id==='nextStep'?1:-1)];
        if(next)selectStep(next[0]);
      }
      if(item.id==='saveDraft')void perform('正在保存…',()=>persist(true));
      if(item.id==='checkInput')void perform('正在检查输入…',checkInput);
      if(item.id==='editMainParameters')parameterDialog();
      if(item.id==='mainflowRules')void projectRules();
      if(item.id==='mainflowDefaults'&&!readOnly()){
        const config=configuration();
        const defaults=Object.fromEntries(parameters.filter(p=>p.default!=null).map(p=>[p.id,p.default]));
        work.caseConfigs={...work.caseConfigs,[code]:{...config,fields:{...config.fields,...defaults}}};
        change();render();
      }
      if(item.id==='preflight')void perform('正在执行真实预检查…',checkAndPrepare);
      if(item.id==='startTest')confirmLaunch();
      if(item.id==='reviewDraftConflict')reviewConflict();
    });
    window.addEventListener('beforeunload',event=>{
      if(!leaving&&(dirty()||busy)){event.preventDefault();event.returnValue='';}
    });
    render();
    if(!testCase)void api.caseByCode(code).then(record=>{
      if(record?.case_no!==code||leaving)return;
      testCase=record;
      refreshInputStatus();
    }).catch(()=>{});
    void loadPreviousRun().then(run=>{
      if(!run||leaving)return;
      previousRun=run;
      $('mainflowDraftContext').innerHTML=draftContext();
      $('mainflowRetestBadge').hidden=!retest();
    }).catch(()=>{});
    const revision=draft.revision;
    api.latestInput(draft.draftId).then(record=>{
      if(record?.revision===revision&&draft.revision===revision&&!dirty()&&!busy&&!conflict){
        input=record;
        refreshInputStatus();
      }
    }).catch(()=>{});
  }

  function showRun(live){
    const {api,projectId,role}=live,P=RegGaugeProjects,main=$('main');
    let run=live.run, timer, controller, error='', busy=false, paused=false;
    const robustness=RegGaugeImageRobustness.isRun(run);
    const ood=RegGaugeOODFlow.isRun(run);
    const suite=run.snapshot?.caseSuite;
    const caseIds=run.caseIds||run.snapshot?.configuration?.selected||[];
    const caseId=caseIds.length===1?caseIds[0]:'';
    const review=!robustness&&!ood&&caseId===code?RegGaugeResultReview.create(live,run.runId,caseId):null;
    P.selectGlobal('工作台');
    const finished=()=>['succeeded','failed','stopped','cancelled','terminated','rejected'].includes(run.status);
    const label=()=>runStatus(run.status);
    const title=()=>run.configurationName||run.snapshot?.configuration?.name||(robustness?(RegGaugeImageRobustness.isSensorRun(run)?'相机黑屏数据集运行':'图像鲁棒性运行'):'二维目标检测运行');
    document.body.classList.add('execution-detail-page','execution-workspace-page');
    const configurationView=!robustness&&!ood&&new URLSearchParams(location.search).get('view')==='config';
    let chosenPanel=configurationView?'run':null;
    const reportUrl=()=>P.withUIVersion('reports.html?'+new URLSearchParams({project:projectId,run:run.runId,create:'1',role}));
    function render(){
      const panel=chosenPanel||(finished()?'results':'run');
      const info=[run.failureCode,run.failureMessage].filter(Boolean).join(' · ');
      const config=run.snapshot?.configuration;
      main.innerHTML=`<div class="flow-execution-toolbar"><div class="execution-heading">
        <a class="flow-back-button" href="${esc(P.cases(projectId,role))}">← 返回项目用例</a>
        <div class="execution-title"><div class="execution-title-line"><h1>${esc(title())}</h1><span id="mainflowRunStatus" role="status" class="flow-pill ${run.status==='succeeded'?'green':run.status==='failed'?'amber':'blue'}">${esc(label())}</span></div>
          <div class="execution-meta"><span>${esc(run.runId)}</span><span>${esc(caseIds.join('、'))}</span><span>工程验证</span></div></div>
        </div><div class="flow-header-actions"><a class="button-link" href="${esc(RegGaugeTesting.historyURL(projectId,caseId,role))}">历史运行 / 结果对比</a>
        <button type="button" id="mainflowRefresh">刷新状态</button>
        ${finished()&&role!=='viewer'&&(!robustness||caseId)?'<button type="button" id="mainflowRepeat" class="primary">再次执行</button>':''}</div></div>
        ${error?`<div class="flow-errors" role="alert">${esc(error)}</div>`:''}
        <nav class="flow-run-tabs workspace-tabs" aria-label="测试详情视图">
          <button type="button" data-main-panel="diagnosis" aria-controls="mainflow-diagnosis" aria-pressed="${panel==='diagnosis'}" ${!finished()?'disabled':''}>样本诊断</button>
          ${[['run','执行过程'],['results','结果概览']].map(([id,name])=>`<button type="button" data-main-panel="${id}" aria-pressed="${panel===id}" aria-controls="mainflow-${id}" ${id==='results'&&!finished()?'disabled':''}>${name}</button>`).join('')}
        </nav>
        <section id="mainflow-diagnosis" class="panel workspace-results flow-result-panel" ${panel!=='diagnosis'?'hidden':''}><div class="flow-section-heading"><h2>样本诊断</h2></div>
          <p>${run.artifacts?.length?'可下载本次运行已保存的附件。':'本次运行暂无诊断附件。'} 当前运行回包未提供逐样本预测与真值。</p></section>
        <section id="mainflow-run" class="panel workspace-process flow-run-panel" ${panel!=='run'?'hidden':''}>
          <div class="flow-section-heading"><h2>执行过程</h2></div>
          ${Number.isFinite(run.progress)?`<div class="workspace-live-progress"><strong>${Math.round(run.progress*100)}%</strong><progress max="1" value="${esc(run.progress)}" aria-label="执行进度"></progress></div>`:''}
          ${info?`<p role="alert">${esc(info)}</p>`:''}
          ${run.sampleCount!=null?`<p>样本数 ${esc(run.sampleCount)}</p>`:''}
          ${run.snapshotSha256||configurationView?`<details ${configurationView?'open':''}><summary>配置快照</summary>
            ${configurationView&&config?`<dl class="flow-confirm-facts">
              <div><dt>模型版本</dt><dd>${esc(config.model||'未提供')}</dd></div>
              <div><dt>契约修订</dt><dd>${esc(config.adapter||'未提供')}</dd></div>
              <div><dt>数据版本</dt><dd>${esc(config.dataset?.id||'未提供')}</dd></div>
              <div><dt>样本范围</dt><dd>${esc(config.dataset?scopeLabel(config.dataset):'未提供')}</dd></div>
              </dl>`:''}
            ${run.snapshotSha256?`<p class="mono">${esc(run.snapshotSha256)}</p>`:''}
            ${suite?`<p>运行绑定 ${esc(suite.bindingId)} · 随机种子 ${esc(suite.seed)} · IoU 匹配阈值 ${esc(suite.manifest?.config?.iou_threshold)}</p>`:''}</details>`:''}
        </section>
        <div id="mainflow-results" class="${review&&run.status==='succeeded'?'workspace-results-grid':''}" ${panel!=='results'?'hidden':''}>
        <section class="panel workspace-results flow-result-panel"><div class="flow-section-heading"><h2>结果概览</h2>
          ${run.status==='succeeded'&&role!=='viewer'?`<a class="button-link" href="${esc(reportUrl())}">生成报告 ↗</a>`:''}</div>
          ${run.metrics?.length?`<div class="flow-table-scroll"><table class="flow-table"><thead><tr><th>指标</th><th>结果</th><th>单位</th></tr></thead>
            <tbody>${run.metrics.map(metric=>`<tr><td>${esc(metric.id)}</td><td>${esc(metric.value??'未提供')}</td><td>${esc(metric.unit)}</td></tr>`).join('')}</tbody></table></div>`:'<p>服务器暂无指标。</p>'}
          ${robustness?RegGaugeImageRobustness.comparison(run):''}
          ${ood?RegGaugeOODFlow.comparison(run):''}
        </section></div>
        <section class="panel flow-result-panel" ${(panel==='run'||!run.artifacts?.length)?'hidden':''}>
          ${run.artifacts?.length?`<div class="flow-subsection"><h3>运行附件</h3><div class="actions">
            ${run.artifacts.map((artifact,i)=>`<button type="button" data-main-artifact="${i}">下载 ${esc(artifact.fileName)}</button>`).join('')}
          </div></div>`:''}
        </section>`;
      if(review&&run.status==='succeeded'&&panel==='results'){$('mainflow-results').append(review.node);review.start();}
    }
    async function refresh(){
      if(paused||controller)return;
      clearTimeout(timer);
      controller=new AbortController();
      try{
        const next=await api.run(run.runId,controller.signal);
        if(next.projectId!==projectId)throw Error('运行不属于当前项目。');
        run=next;error='';
      }catch(problem){if(!controller.signal.aborted)error=handleProblem(problem);}
      finally{
        controller=null;
        if(!paused){render();if(!finished())timer=setTimeout(refresh,3500);}
      }
    }
    document.addEventListener('click',async event=>{
      const button=event.target.closest('button');
      if(!button)return;
      const destination=navRoute(button.dataset.nav,role);
      if(destination){
        if(window.RegGaugeNavigate)void window.RegGaugeNavigate(destination,button);
        else location.href=destination;
        return;
      }
      if(button.dataset.mainPanel){
        chosenPanel=button.dataset.mainPanel;render();
        main.querySelector('[data-main-panel="'+chosenPanel+'"]').focus({preventScroll:true});return;
      }
      if(button.id==='mainflowRefresh'){void refresh();return;}
      if(!main.contains(button)||busy)return;
      if(button.hasAttribute('data-main-artifact')){
        const artifact=run.artifacts[Number(button.dataset.mainArtifact)];
        if(!artifact)return;
        busy=true;
        try{live.download(await live.fetchArtifact(run.runId,artifact),artifact.fileName);}
        catch(problem){error=handleProblem(problem);render();}
        finally{busy=false;}
      }
      if(button.id==='mainflowRepeat'&&role!=='viewer'&&finished()){
        if(robustness&&caseId){location.href=RegGaugeImageRobustness.configURL(projectId,caseId,role,run.runId);return;}
        if(ood&&caseId){location.href=RegGaugeOODFlow.url(projectId,caseId,role,suite?.cohortPlan?.planId);return;}
        busy=true;button.disabled=true;
        try{
          const draft=await api.draft(run.draftId);
          const next=await api.copy(draft.draftId,draft.name.slice(0,74)+' · 复测',draft.revision);
          location.href=route(projectId,role,{task:next.draftId,step:3,fromRun:run.runId});
        }catch(problem){error=handleProblem(problem);render();}
        finally{busy=false;}
      }
    });
    window.addEventListener('pagehide',()=>{paused=true;clearTimeout(timer);controller?.abort();});
    window.addEventListener('pageshow',event=>{if(event.persisted){paused=false;void refresh();}});
    render();
    if(!finished())void refresh();
  }

  return {matches,mount,showRun};
})();
