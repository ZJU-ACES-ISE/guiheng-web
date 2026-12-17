'use strict';

window.RegGaugeOODFlow=(()=>{
  const $=id=>document.getElementById(id);
  const esc=value=>RegGaugeProjects.esc(value);
  const groupNames={normal:'范围内参考组',outside:'范围外测试组'};
  const isRun=run=>run?.snapshot?.caseSuite?.kind==='ood-generalization';
  const supported=(live,id)=>!!live?.generalization&&live.generalization.caseId===id;
  const candidates=live=>RegGaugeOODContract.bindings(live).filter(RegGaugeOODContract.isReady);
  const url=(project,caseId,role,plan)=>RegGaugeTesting.url({project,case:caseId,role,view:'ood',...(plan?{plan}:{})});
  const failure=error=>[error?.message||'操作失败',error?.code,error?.traceId&&'追踪编号 '+error.traceId].filter(Boolean).join(' · ');
  const field=(label,control)=>`<label class="flow-field"><span>${esc(label)}</span>${control}</label>`;
  const problems=items=>(items||[]).map(failure).join('。');
  const line=(label,value)=>`<div><dt>${esc(label)}</dt><dd>${esc(value??'—')}</dd></div>`;
  const bindingTitle=item=>[item.modelName,item.modelVersionLabel,item.sampleCount+' 张',item.bindingId.slice(0,8)].filter(Boolean).join(' · ');

  async function mount(live){
    const {api,projectId,role}=live,P=RegGaugeProjects,main=$('main');
    const query=new URLSearchParams(location.search);
    const code=query.get('case')||live.generalization?.caseId;
    const back=`<a class="flow-back-button" href="${esc(P.cases(projectId,role))}">← 返回项目用例</a>`;
    P.selectGlobal('工作台');
    main.innerHTML=`<div class="flow-config-header">${back}<div class="flow-config-title"><h1>OOD 双组泛化测试</h1>
      <div class="flow-config-meta">${esc(P.name(projectId))} · ${esc(code)}</div></div></div><div id="oodContent" aria-live="polite"></div>`;
    const destinations={'首页':P.home,'工作台':P.hall,'知识库':P.knowledge,'结果与报告':P.center,'系统管理':P.system};
    const content=$('oodContent');
    document.addEventListener('click',event=>{
      const button=event.target.closest('button[data-nav]');
      const dest=destinations[button?.dataset.nav];
      if(dest)void window.RegGaugeNavigate(dest(role),button);
    });
    try{
      if(query.has('plan')){
        const plan=await api.oodPlan(query.get('plan'));
        if(plan.projectId!==projectId)throw Error('计划不属于当前项目。');
        showPlan(live,content,code||'TC-OOD-01',plan);
      }else{
        if(!supported(live,code))throw live.robustnessProblem||Error('后端当前未开放此双组泛化用例。');
        const inProject=live.plans.get(projectId)?.items.some(row=>row.test_case.case_no===code);
        if(!inProject)throw Error('请先将该用例加入当前项目。');
        const [scopes,plans]=await Promise.all([
          live.allPages(n=>api.oodScopes(projectId,n)),live.allPages(n=>api.oodPlans(projectId,n)),
        ]);
        configure(live,content,code,scopes,plans);
      }
    }catch(error){
      content.innerHTML=`<section class="panel flow-run-panel"><p role="alert">${esc(failure(error))}</p></section>`;
    }
  }

  function configure(live,root,code,scopes,plans){
    const {api,projectId,role}=live,P=RegGaugeProjects;
    const viewParts=RegGaugeDatasetFlowView;
    const bindings=candidates(live);
    const requestedBinding=new URLSearchParams(location.search).get('binding');
    const initialBinding=bindings.find(item=>item.bindingId===requestedBinding);
    let busy=false, scope=scopes.find(item=>item.scope?.metadataField)||null,binding=null,samples=[],labels=new Map(),preview=null;
    const heading=(step,title,body)=>`<section data-suite-panel="${step}" class="flow-subsection"><div class="flow-section-heading"><h2>${title}</h2></div>${body}</section>`;
    const input=(id,limit=120)=>`<input id="${id}" maxlength="${limit}" required>`;
    const area=(id)=>`<textarea id="${id}" rows="2" maxlength="2000" required></textarea>`;
    const options=(items,selected)=>items.map(item=>`<option value="${esc(item)}" ${item===selected?'selected':''}>${esc(item)}</option>`).join('');
    root.innerHTML=`<div class="flow-layout"><section class="panel flow-main-panel"><div class="flow-step-content">
      ${heading(1,'本次用例执行方式',`<div class="flow-inline-info"><strong>数据集测试</strong><p>使用同一模型契约比较范围内与范围外的样本。</p></div>
        <div class="flow-form-grid"><div class="flow-field"><span>所属项目</span><strong>${esc(P.name(projectId))}</strong></div></div>
        <div class="flow-section-heading"><h2>被测模型与契约</h2><a id="oodContractLink" href="${esc(RegGaugeOODContract.modelsURL(projectId,role,initialBinding,null,'ood-setup'))}">管理模型与契约 ↗</a></div>
        ${bindings.length?`<div id="oodSource" class="flow-model-list" role="group" aria-label="已通过预运行的模型契约">${bindings.map(item=>viewParts.radio({
          name:'oodSourceBinding',value:item.bindingId,title:item.modelName,version:item.modelVersionLabel,selected:item===initialBinding,
          note:[item.adapterVersionId,item.sampleCount+' 条样本'].filter(Boolean).join(' · '),
        })).join('')}</div>`:'<p>请先在模型契约页完成必要检查和样例预运行。</p>'}`)}
      ${plans.length?heading(1,'已冻结计划',`<ul>${plans.map(plan=>`<li><a href="${esc(url(projectId,code,role,plan.planId))}">${esc(plan.name)} ↗</a>
        · ${esc(plan.groups?.normal?.sampleCount)} / ${esc(plan.groups?.outside?.sampleCount)} 张</li>`).join('')}</ul>`):''}
      ${heading(2,'OOD 评价范围',`<div class="flow-form-grid">
        ${field('范围声明',`<select id="oodScope"><option value="">选择已保存的范围</option>${scopes.filter(item=>item.scope?.metadataField).map(item=>
          `<option value="${esc(item.scopeRevisionId)}" ${scope===item?'selected':''}>${esc(item.scope.name)} · ${esc(item.scope.version)}</option>`).join('')}</select>`)}
        <div id="oodScopeSummary"></div></div>
        <details id="oodNewScope" ${!scope&&role!=='viewer'?'open':''}><summary>新建范围声明</summary>
          <form id="oodScopeForm"><fieldset ${role==='viewer'?'disabled':''}><div class="flow-form-grid">
            ${field('范围名称',input('oodScopeName'))} ${field('声明版本',input('oodScopeVersion',80))}
            ${field('依据类型',`<select id="oodBasis"><option value="project-reference">项目参考</option><option value="manufacturer-declaration">制造商声明</option><option value="output-contract">输出契约</option></select>`)}
            ${field('分组元数据字段',`<select id="oodField">${options(live.generalization.metadataFields,'source_dataset')}</select>`)}
            ${field('范围内说明',area('oodNormalRange'))} ${field('范围外说明',area('oodOutsideRange'))}
            ${field('范围内取值（逗号分隔）',input('oodNormalValues',600))} ${field('范围外取值（逗号分隔）',input('oodOutsideValues',600))}
            ${field('范围依据与证据',area('oodEvidence'))}
          </div><p class="flow-help">训练分布记录为未知。请填写项目实际的分组依据。</p>
          <button class="primary" id="saveOodScope" type="submit">保存范围声明</button></fieldset></form>
        </details>`)}
      ${heading(2,'样本范围与标注',`<section class="flow-inherited-config"><h3>从模型契约继承 · 只读</h3><div id="oodSourceContract"></div></section>
      <p class="flow-help">每组可评价 1 至 ${esc(live.generalization.maxImagesPerGroup)} 张图。可导入来源标签 JSON，或逐图填写取值与证据。</p>
      ${field('导入来源标签 JSON','<input id="oodLabels" type="file" accept=".json,application/json">')}
      <div id="oodSampleRows"></div>`)}
      ${heading(3,'确认用例参数与判定',`<div class="flow-inline-info"><strong>${esc(code)} · OOD 双组泛化</strong><p>本次工程验证仅输出两组实测指标。</p></div>
        <h3>逐条参数</h3><div class="flow-form-grid">${field('IoU 匹配阈值', '<input type="number" min="0" max="1" step="any" value="0.5" id="oodIou" required>')}</div>
        <div id="oodClasses"></div><button id="previewOod" type="button">预览分组</button><div id="oodPreview" role="status"></div>`)}
      ${heading(4,'确认执行计划',`<div id="oodPlanPreview"></div><h3>最终生效判定规则</h3><div class="flow-inline-info">仅输出测试结果 · 技术判定为未判定</div>
        <div class="flow-form-grid">${field('计划名称',input('oodPlanName',80))}
        <label class="flow-check-label"><input id="oodConfirmFreeze" type="checkbox"> 已核对两组样本与来源证据</label></div>
        <button id="freezeOod" class="primary" type="button">确认并冻结计划</button>`)}
      <p id="oodError" class="flow-errors" role="alert" hidden></p></div></section>
      <aside class="flow-aside"><h2>本次测试</h2><dl>
        <div><dt>测试方式</dt><dd>数据集测试</dd></div>
        <div><dt>模型版本</dt><dd id="oodSummaryModel"></dd></div>
        <div><dt>测试用例</dt><dd>${esc(code)}</dd></div>
        <div><dt>评价范围</dt><dd id="oodSummaryScope"></dd></div>
        <div><dt>数据与标注</dt><dd id="oodSummaryInput"></dd></div>
      </dl>${viewParts.path(['输入准备','双组测试','指标与失败样本'])}</aside></div>`;

    const wizard=RegGaugeSuiteSteps.mount(root);

    function error(message=''){
      $('oodError').textContent=message;
      $('oodError').hidden=!message;
    }
    function update(){
      $('oodSummaryScope').textContent=scope?.scope?.name||'待选择';
      $('oodSummaryInput').textContent=binding?bindingTitle(binding):'待选择';
      $('oodContractLink').href=RegGaugeOODContract.modelsURL(projectId,role,binding,null,'ood-setup');
      $('oodSummaryModel').textContent=binding?[binding.modelName,binding.modelVersionLabel].filter(Boolean).join(' · '):'待选择';
      const inherited=viewParts.protocolDetails(binding);
      $('oodSourceContract').innerHTML=binding?`<dl class="flow-confirm-facts">${line('输入',inherited?.input||'未提供')}${line('预处理',inherited?.preprocessing||'未提供')}${line('契约来源',binding.adapterVersionId)}</dl>`:'<p>请先选择源运行绑定。</p>';
      $('oodScopeSummary').innerHTML=scope?`<p>${esc(scope.scope.normalRange)} → ${esc(scope.scope.outsideRange)}</p>
        <small>声明修订 ${esc(scope.revision)} · ${esc(scope.scope.basisType)}</small><p>${esc(scope.scope.evidence)}</p>`:'';
      $('oodScopeForm').querySelector('fieldset').disabled=busy||role==='viewer';
      for(const radio of root.querySelectorAll('[name="oodSourceBinding"]')){
        radio.disabled=busy;
        radio.closest('label').classList.toggle('selected',radio.checked);
      }
      $('oodScope').disabled=busy;
      $('oodLabels').disabled=busy||role==='viewer'||!samples.length;
      $('previewOod').disabled=busy||role==='viewer'||!scope||!binding||!samples.length;
      $('freezeOod').disabled=busy||role==='viewer'||preview?.record.valid!==true||!$('oodConfirmFreeze').checked;
      $('oodPreview').innerHTML=preview?`<p>${preview.record.valid?'分组预览通过':'分组预览未通过'} · 范围内 ${esc(preview.record.counts?.normal)}
        · 范围外 ${esc(preview.record.counts?.outside)} · 待确认 ${esc(preview.record.counts?.candidate)} · 排除 ${esc(preview.record.counts?.excluded)}</p>`:'';
      $('oodPlanPreview').innerHTML=preview?.record.valid?`<h3>展开的执行单元</h3>${viewParts.table('双组执行单元',['用例 / 单元','输入条件','样本数'],
        Object.entries(groupNames).map(([key,label],i)=>`<tr><td>${esc(code)} / U${i+1}</td><td>${esc(label)}</td><td>${esc(preview.record.counts?.[key]??'—')}</td></tr>`).join(''))}`:
        '<p class="flow-help">确认范围与参数后，先预览两组样本。</p>';
    }
    async function perform(action){
      if(busy)return;
      busy=true;error();update();
      try{await action();}
      catch(problem){error(failure(problem));}
      finally{busy=false;update();}
    }
    function invalidate(){
      preview=null;$('oodConfirmFreeze').checked=false;error();update();
    }
    function drawSamples(){
      const classList=binding?.classes||[];
      $('oodClasses').innerHTML=classList.length?`<h3>评价类别</h3><div class="flow-form-grid">
        ${classList.map(item=>{const id=typeof item==='string'?item:item.id;return `<label class="flow-check-label"><input type="checkbox" data-ood-class="${esc(id)}" checked> ${esc(item.name||id)}</label>`;}).join('')}</div>`:'';
      const allowed=[...new Set([...(scope?.scope.normalValues||[]),...(scope?.scope.outsideValues||[])])];
      $('oodSampleRows').innerHTML=samples.length?`<div class="flow-table-scroll"><table class="flow-table"><thead>
        <tr><th>样本</th><th>图片与真值</th><th>已登记元数据</th><th>来源标签</th><th>标签证据</th></tr></thead><tbody>
        ${samples.map((item,i)=>{
          const current=labels.get(item.sampleId),value=current?.excluded?'@exclude':current?.value||'';
          const path='/api/v1/runtime-bindings/'+encodeURIComponent(binding.bindingId)+'/ood-sample-preview?';
          const image=item.previewUrl?.startsWith(path)?`<img loading="lazy" src="${esc(item.previewUrl)}" alt="样本 ${esc(item.sampleId)}" width="160">`:'';
          const truth=(item.groundTruth||[]).map(info=>`${esc(info.classId||info.class_id||info.label||info.categoryId||'')} [${esc(info.bbox?.join(', ')||'')}]`).join('；');
          return `<tr><th scope="row">${esc(item.sampleId)}</th><td><details><summary>查看样本与真值</summary>${image}<p>${truth||'当前样本没有真值框。'}</p></details></td>
            <td>${esc(item.metadata?.[scope?.scope.metadataField]??'未登记')}</td>
            <td><select data-ood-label="${i}" aria-label="${esc(item.sampleId)} 来源标签"><option value="">待确认</option>
              ${options(allowed,value)}<option value="@exclude" ${value==='@exclude'?'selected':''}>排除</option></select></td>
            <td><input data-ood-evidence="${i}" aria-label="${esc(item.sampleId)} 标签证据" value="${esc(current?.evidence||'')}"></td></tr>`;
        }).join('')}</tbody></table></div>`:'';
    }
    function currentInput(){
      const evaluationClasses=[...root.querySelectorAll('[data-ood-class]:checked')].map(item=>item.dataset.oodClass);
      const iouThreshold=$('oodIou').valueAsNumber;
      if(!evaluationClasses.length||iouThreshold<=0||iouThreshold>1||!Number.isFinite(iouThreshold)){
        wizard.reveal(!evaluationClasses.length?root.querySelector('[data-ood-class]'):$('oodIou'));
        throw Error('至少选择一个评价类别，IoU 匹配阈值须大于 0 且不超过 1。');
      }
      const submitted=[...labels.values()].filter(item=>item.value||item.excluded);
      const missingEvidence=submitted.find(item=>!item.evidence?.trim());
      if(missingEvidence){
        const index=samples.findIndex(sample=>sample.sampleId===missingEvidence.sampleId);
        wizard.reveal(root.querySelector('[data-ood-evidence="'+index+'"]'));
        throw Error('请为已填写的来源标签和排除项补充证据。');
      }
      return {scopeRevisionId:scope.scopeRevisionId,expectedScopeSha256:scope.recordSha256,
        sources:[{bindingId:binding.bindingId,bindingSha256:binding.bindingSha256}],
        labels:submitted,evaluationClasses,iouThreshold};
    }
    const text=id=>$(id).value.trim();
    const parseValues=id=>[...new Set(text(id).split(/[,，\n]+/).map(x=>x.trim()).filter(Boolean))];
    $('oodScopeForm').addEventListener('submit',event=>{
      event.preventDefault();
      if(role==='viewer')return;
      void perform(async()=>{
        const normalValues=parseValues('oodNormalValues'),outsideValues=parseValues('oodOutsideValues');
        if(!normalValues.length||!outsideValues.length||outsideValues.some(v=>normalValues.includes(v)))throw Error('请填写两组不同的有效取值。');
        const record=await api.createOodScope(projectId,{basisType:text('oodBasis'),name:text('oodScopeName'),version:text('oodScopeVersion'),
          normalRange:text('oodNormalRange'),outsideRange:text('oodOutsideRange'),evidence:text('oodEvidence'),trainingDistribution:'unknown',
          metadataField:text('oodField'),normalValues,outsideValues});
        scopes.unshift(record);scope=record;
        $('oodScope').add(new Option(record.scope.name+' · '+record.scope.version,record.scopeRevisionId,true,true),1);
        $('oodNewScope').open=false;invalidate();drawSamples();
      });
    });
    $('oodScope').addEventListener('change',()=>{
      scope=scopes.find(item=>item.scopeRevisionId===text('oodScope'))||null;labels.clear();invalidate();drawSamples();
    });
    function selectBinding(selected){
      binding=selected;samples=[];labels.clear();invalidate();drawSamples();
      if(binding)void perform(async()=>{
        const response=await api.oodSamples(binding.bindingId);
        if(response.bindingId!==binding.bindingId||response.bindingSha256!==binding.bindingSha256)throw Error('样本来源与所选绑定不一致。');
        samples=response.items;drawSamples();
      });
    }
    $('oodSource')?.addEventListener('change',event=>selectBinding(bindings.find(item=>item.bindingId===event.target.value)));
    $('oodLabels').addEventListener('change',()=>{
      const file=$('oodLabels').files[0];if(!file)return;
      invalidate();
      void perform(async()=>{
        if(file.size>2_000_000)throw Error('来源标签文件过大。');
        const data=JSON.parse(await file.text()),items=Array.isArray(data)?data:data.labels||data.request?.labels;
        const allowed=[...(scope?.scope.normalValues||[]),...(scope?.scope.outsideValues||[])];
        const known=new Set(samples.map(item=>item.sampleId));
        if(!Array.isArray(items)||!items.length||new Set(items.map(item=>item.sampleId)).size!==items.length||
            items.some(item=>item.bindingId!==binding?.bindingId||!known.has(item.sampleId)||!item.evidence?.trim()||
              (item.excluded!==true&&!allowed.includes(item.value))))throw Error('标签必须对应当前绑定及选定范围，样本不能重复，并需填写来源依据。');
        labels=new Map(items.map(item=>[item.sampleId,{
          bindingId:item.bindingId,sampleId:item.sampleId,value:item.value??null,excluded:item.excluded===true,
          evidence:item.evidence,labelledBy:item.labelledBy||live.session.user.name,labelledAt:item.labelledAt||new Date().toISOString(),
        }]));
        drawSamples();
      });
    });
    root.addEventListener('input',event=>{
      const el=event.target;
      const index=el.dataset.oodLabel??el.dataset.oodEvidence;
      if(index!=null&&binding&&role!=='viewer'){
        const sample=samples[Number(index)],old=labels.get(sample.sampleId)||{},selected=root.querySelector('[data-ood-label="'+index+'"]').value;
        labels.set(sample.sampleId,{bindingId:binding.bindingId,sampleId:sample.sampleId,value:selected==='@exclude'?null:selected,
          excluded:selected==='@exclude',evidence:el.dataset.oodEvidence!=null?el.value:old.evidence||'',
          labelledBy:live.session.user.name,labelledAt:new Date().toISOString()});
        invalidate();
      }else if(el.id==='oodIou'||el.hasAttribute('data-ood-class'))invalidate();
      else if(el.id==='oodConfirmFreeze')update();
    });
    $('previewOod').addEventListener('click',()=>{
      preview=null;
      void perform(async()=>{
        const input=currentInput(),record=await api.previewOod(projectId,input);
        preview={input,record};$('oodConfirmFreeze').checked=false;
        if(record.valid!==true)error(problems(record.blockers)||'服务器阻止了分组。');
      });
    });
    $('freezeOod').addEventListener('click',()=>{
      if(preview?.record.valid!==true||!$('oodConfirmFreeze').checked)return;
      void perform(async()=>{
        const name=text('oodPlanName');if(!name)throw Error('请填写计划名称。');
        const plan=await api.freezeOodPlan(projectId,{...preview.input,name,expectedPreviewSha256:preview.record.previewSha256,confirmPlan:true});
        location.href=url(projectId,code,role,plan.planId);
      });
    });
    if(initialBinding)selectBinding(initialBinding);
    else {update();if(requestedBinding)error('原模型契约的预运行结果已不可用，请选择已通过预运行的模型契约。');}
  }

  async function showPlan(live,root,code,plan){
    const {api,projectId,role}=live;
    const account=live.session.user.id;
    const groups=Object.entries(groupNames);
    let busy=true,error='',checked=null,pending=null,navigating=false,ready={};
    try{pending=api.pendingOodRun(projectId,account,plan.planId);}
    catch(problem){root.innerHTML=`<p role="alert">${esc(failure(problem))}</p>`;return;}
    root.innerHTML=`<section class="panel flow-run-panel">
      <div class="flow-section-heading"><div><h2>确认执行计划</h2><p>${esc(plan.name)} · ${esc(plan.planId)}</p></div>
        <a href="${esc(url(projectId,code,role))}">回到范围与样本 ↗</a></div>
      <div class="flow-stat-strip"><div><span>测试方式</span><strong>数据集测试</strong></div>
        <div><span>测试用例</span><strong>1<small> 条</small></strong></div>
        <div><span>执行单元</span><strong>2<small> 个</small></strong></div>
        <div><span>样本执行次数</span><strong>${esc((plan.groups.normal.sampleCount??0)+(plan.groups.outside.sampleCount??0))}</strong></div></div>
      <dl class="flow-confirm-facts">
        ${line('声明',plan.scopeReference?.scope?.name)}${line('范围内',plan.scopeReference?.scope?.normalRange)}
        ${line('范围外',plan.scopeReference?.scope?.outsideRange)}${line('范围依据',plan.scopeReference?.scope?.evidence)}
        ${line('评价类别',plan.evaluationClasses?.join('、'))}
        ${line('计划摘要',plan.recordSha256)}
      </dl><div class="flow-subsection"><h3>最终生效判定规则</h3><div class="flow-inline-info">仅输出测试结果 · 技术判定为未判定</div></div>
      <div class="flow-subsection"><h3>展开的执行单元</h3><div id="oodGroups"></div></div>
    </section><section class="panel flow-run-panel"><h2>检查并启动</h2>
      <label class="flow-check-label"><input id="oodConfirmRun" type="checkbox" ${pending?'checked':''}> 已核对冻结范围与两组输入</label>
      <div class="actions"><button id="checkOodPlan" type="button">执行预检查</button><button id="startOodPlan" class="primary" type="button">开始测试</button></div>
      <p id="oodPlanStatus" role="status"></p><p id="oodPlanError" class="flow-errors" role="alert" hidden></p>
    </section>`;
    const checkReady=record=>record?.valid===true&&record?.facts?.realModelInference===true&&record?.facts?.sampleInferenceVerified===true;
    function render(){
      $('oodGroups').innerHTML=`<div class="flow-table-scroll"><table class="flow-table"><thead><tr><th>分组</th><th>样本</th><th>模型版本与协议</th><th>输入绑定</th><th>真实预运行</th></tr></thead><tbody>
        ${groups.map(([key,name])=>{
          const group=plan.groups[key],state=ready[key];
          return `<tr><th scope="row">${name}</th><td>${esc(group.sampleCount)} 张</td>
            <td>${esc(group.modelVersionId)}<small>${esc(group.adapterVersionId)}</small></td>
            <td>${esc(group.bindingId)}<small>数据版本 ${esc(group.datasetVersionId)}</small></td>
            <td><button type="button" data-probe-group="${key}" ${busy||pending||role==='viewer'?'disabled':''}>${checkReady(state)?'重新预运行':'运行样例'}</button>
            <p>${checkReady(state)?'真实预运行通过':'待真实预运行'}${state?.evidenceId?' · '+esc(state.evidenceId):''}</p></td></tr>`;
        }).join('')}</tbody></table></div>`;
      $('oodConfirmRun').disabled=busy||!!pending||role==='viewer';
      $('checkOodPlan').disabled=busy||!!pending||role==='viewer'||!$('oodConfirmRun').checked;
      $('startOodPlan').disabled=busy||role==='viewer'||(!pending&&!checked);
      $('startOodPlan').textContent=pending?'恢复提交':'开始测试';
      $('oodPlanStatus').textContent=busy?'正在读取或提交…':pending?'提交结果待确认':checked?'服务器预检查通过':'等待服务器预检查';
      $('oodPlanError').textContent=error;$('oodPlanError').hidden=!error;
    }
    async function perform(action){
      if(busy||role==='viewer')return;
      busy=true;error='';render();
      try{await action();}catch(problem){error=failure(problem);}
      finally{if(!navigating){busy=false;render();}}
    }
    function go(receipt){
      if(receipt.projectId!==projectId||!receipt.runId)throw Error('服务器回执缺少当前项目的运行记录。');
      navigating=true;location.href=RegGaugeTesting.url({project:projectId,role,run:receipt.runId,view:'run'});
    }
    async function recover(){
      let receipt;
      try{receipt=await live.gateway.receipt(pending.requestId);}
      catch(problem){if(problem.status===404)return false;throw problem;}
      if(receipt.requestId!==pending.requestId||receipt.projectId!==projectId)throw Error('回执与本次提交不一致。');
      api.clearOodRun(projectId,account,plan.planId,pending.requestId);go(receipt);return true;
    }
    root.addEventListener('click',event=>{
      const item=event.target.closest('button[data-probe-group]');
      if(!item||item.disabled)return;
      const key=item.dataset.probeGroup,group=plan.groups[key];
      checked=null;
      void perform(async()=>{
        const state=await api.probeRuntime(group.bindingId,group.bindingSha256);
        ready[key]=state;
        if(!checkReady(state))throw Error(groupNames[key]+'预运行未通过。'+(state.facts?.message||state.code||''));
      });
    });
    $('oodConfirmRun').addEventListener('change',()=>{checked=null;render();});
    $('checkOodPlan').addEventListener('click',()=>{
      checked=null;
      void perform(async()=>{
        const command={expectedPlanSha256:plan.recordSha256,confirmScope:$('oodConfirmRun').checked,requestId:crypto.randomUUID()};
        const record=await api.checkOodPlan(plan.planId,command);
        if(record.valid!==true)throw Error(problems(record.errors||record.blockers)||'服务器预检查未通过。');
        if(!/^[a-f0-9]{64}$/.test(record.checkSha256))throw Error('服务器未提供有效的检查摘要。');
        checked={command,record};
      });
    });
    $('startOodPlan').addEventListener('click',()=>{
      void perform(async()=>{
        try{
          if(pending&&await recover())return;
          const command=pending?.values||{expectedPlanSha256:checked.command.expectedPlanSha256,confirmScope:checked.command.confirmScope,
            expectedCheckSha256:checked.record.checkSha256};
          const id=pending?.requestId||checked.command.requestId;
          go(await api.startOodPlan(projectId,account,plan.planId,id,command));
        }catch(problem){
          pending=api.pendingOodRun(projectId,account,plan.planId);
          if(pending){try{if(await recover())return;}catch{/* Retain the pending command. */}}
          else checked=null;
          throw problem;
        }
      });
    });
    render();
    try{
      const status=await Promise.all(groups.map(async([key])=>[key,(await api.binding(plan.groups[key].bindingId)).readiness]));
      ready=Object.fromEntries(status);
    }catch(problem){error=failure(problem);}
    finally{busy=false;}
    render();
  }

  function comparison(run){
    const details=run.resultSummary?.details;
    if(!details?.groupMetrics)return '';
    const pct=value=>Number.isFinite(value)?(100*value).toLocaleString('zh-CN',{maximumFractionDigits:2})+'%':'—';
    const diff=value=>Number.isFinite(value)?value.toLocaleString('zh-CN',{maximumFractionDigits:2,signDisplay:'exceptZero'})+' 个百分点':'—';
    const metrics=[['precision','Precision'],['recall','Recall'],['ap50','AP50'],['map','mAP']];
    return `<div class="flow-subsection" id="oodComparison"><h2>范围内与范围外指标对比</h2>
      <p>范围内 ${esc(details.groupCounts?.normal?.sampleCount??details.cohorts?.normal?.sampleCount??'—')} 张 · 范围外 ${esc(details.groupCounts?.outside?.sampleCount??details.cohorts?.outside?.sampleCount??'—')} 张 · 真实推理 ${esc(details.inferenceCalls)} 次</p>
      ${details.sameModelAndProtocol===true?'<p>两组共用同一模型和推理协议。</p>':''}
      <div class="flow-table-scroll"><table class="flow-table"><thead><tr><th>指标</th><th>范围内</th><th>范围外</th><th>范围外减范围内</th></tr></thead><tbody>
      ${metrics.map(([key,label])=>`<tr><th scope="row">${label}</th><td>${pct(details.groupMetrics.normal?.[key])}</td><td>${pct(details.groupMetrics.outside?.[key])}</td>
        <td>${diff(details.differences?.[key]?.changePercentagePoints)}</td></tr>`).join('')}</tbody></table></div>
      <dl class="flow-confirm-facts">${line('范围内',details.scope?.normalRange)}${line('范围外',details.scope?.outsideRange)}
        ${line('范围依据',details.scope?.evidence)}${line('评价类别',details.evaluationClasses?.join('、'))}
        ${line('训练分布',details.trainingDistribution==='unknown'?'未知':details.trainingDistribution)}</dl>
      ${Array.isArray(details.limitations)?`<ul>${details.limitations.map(value=>`<li>${esc(value)}</li>`).join('')}</ul>`:''}</div>`;
  }

  return {isRun,supported,candidates,url,mount,comparison};
})();
