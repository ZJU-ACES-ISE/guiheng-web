'use strict';
(() => {
  const P=RegGaugeProjects,T=RegGaugeTasks,W=RegGaugeTesting,D=RegGaugeRegulations,M=RegGaugeModels,O=RegGaugeProjectOverview;
  const $=id=>document.getElementById(id),esc=P.esc,q=new URLSearchParams(location.search),PAGE='projects.html';
  let projectId=q.get('project'),view=q.get('view')==='setup'?'setup':'cases',role=['lead','engineer','viewer'].includes(q.get('role'))?q.get('role'):'lead';
  let casePage=1,casePageSize=10,deletingCase=null;
  let search='',contractFilter='all',pickerSearch='',pickerTemplate='all',pickerRegulation='eu-ai-act',pendingCases=new Set(),opener=null,execution=null,launching=false,storageDirty=false;
  const readOnly=()=>role==='viewer';
  function navigate(href,control){
    if(window.RegGaugeNavigate)void window.RegGaugeNavigate(href,control);
    else location.href=href;
  }
  const url=params=>P.withUIVersion(PAGE+'?'+new URLSearchParams(params));
  const pill=(value,tone='neutral')=>`<span class="flow-pill ${tone}">${esc(value)}</span>`;
  const date=value=>new Date(value).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
  const projectScope=()=>RegGaugeProjectOverview.scope(P.get(projectId)||{id:projectId},T.read().tasks);
  const casesForProject=()=>projectScope().cases.map(c=>c.id).filter(id=>W.caseById(id));
  const tasksForCase=id=>projectScope().configs.filter(t=>t.draft.selected?.includes(id)||t.runs.some(r=>r.snapshot.cases.some(c=>c.id===id)));
  const runsForCase=id=>projectScope().runs.filter(r=>r.snapshot.cases.some(c=>c.id===id));
  const status=r=>O.caseResult(r,r.snapshot.cases[0]?.id).execution;
  const notice=message=>{ $('setupToast').textContent=message;$('setupToast').hidden=false;setTimeout(()=>$('setupToast').hidden=true,2600); };
  function fatal(message){$('main').innerHTML=`<section class="panel setup-empty"><h1>无法打开项目</h1><p>${esc(message)}</p><a href="${esc(P.hall(role))}">返回工作台</a></section>`;}
  function modal(title,body,footer){
    if(!$('setupDialog').open)opener=document.activeElement;
    $('setupDialogTitle').textContent=title;$('setupDialogBody').innerHTML=body;$('setupDialogFooter').innerHTML=footer||'<button data-close-setup>关闭</button>';
    if(!$('setupDialog').open)$('setupDialog').showModal();
    $('setupDialogBody').scrollTop=0;
    ($('setupDialogBody').querySelector('input:not(:disabled),select:not(:disabled),button:not(:disabled)')||$('setupDialogFooter').querySelector('button'))?.focus({preventScroll:true});
  }
  const C=RegGaugeProjectContracts;
  const projectRequirements=()=>C.requirements(casesForProject());
  const table=(title,headers,body,cls='')=>`<div class="setup-table-scroll" tabindex="0" role="region" aria-label="${esc(title)}，可横向滚动"><table class="setup-table ${cls}"><caption class="sr-only">${esc(title)}</caption><thead><tr>${headers.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>`;
  function contractTarget(binding,step){return binding?P.withUIVersion('models.html?'+new URLSearchParams({project:projectId,role,version:binding.modelVersion,revision:binding.revision?binding.adapter:'draft',step:step||(binding.revision?'3':'1'),from:view==='cases'?'project-cases':'project-setup'})):P.models(projectId,role);}
  function contractRequirementsTable(project){
    const rows=projectRequirements(),states=rows.map(r=>C.resolve(project,r));
    if(!rows.length)return `<section class="panel setup-panel"><div class="setup-section-heading"><div><h2>本项目所需契约校验</h2><p>先选择测试用例，再按用例的输入、输出与专用接口加载校验清单。</p></div><button data-add-cases class="primary" ${readOnly()?'disabled':''}>选择测试用例</button></div><div class="setup-empty"><h3>尚未选择测试用例</h3><p>选择后会显示需要哪些契约、关联哪些用例，以及已有模型可复用的校验记录。</p></div></section>`;
    return `<section class="panel setup-panel" id="requiredContracts"><div class="setup-section-heading"><div><h2 id="requiredContractsTitle" tabindex="-1">本项目所需契约校验 <span class="setup-count">${rows.length}</span></h2><p>${casesForProject().length} 条已选用例，共需 ${rows.length} 类契约；相同要求已合并，可复用 ${states.filter(r=>r.ready).length} 类有效校验。</p></div><div class="setup-heading-actions"><a class="setup-button" href="${esc(P.cases(projectId,role))}">查看已选用例</a><button data-add-cases ${readOnly()?'disabled':''}>＋ 添加测试用例</button></div></div>
    ${table('所选用例需要的契约校验',['所需契约','关联用例','校验范围','匹配模型 / 契约','当前校验','操作'],rows.map((r,i)=>{const s=states[i],b=s.binding;return `<tr data-required-contract="${r.id}"><td><strong>${esc(r.name)}</strong><small>${r.checks.length} 项校验内容</small></td><td><span>${r.cases.length} 条用例</span><small>${r.cases.slice(0,2).map(c=>esc(c.id)).join('<br>')}${r.cases.length>2?'<br>等 '+r.cases.length+' 条':''}</small></td><td>${esc(r.summary)}</td><td>${b?`<strong>${esc(b.modelName)} ${esc(b.modelLabel)}</strong><small>${esc(b.adapter)}<br>${s.automatic?'自动匹配，可更换':'已关联到本项目'}</small>`:`<span>${s.missing?'原关联版本不可用':'尚无匹配模型'}</span>`}</td><td>${pill(s.label,s.tone)}<small>${esc(s.ready?('环境 e'+b.envRevision+' · '+(r.id==='sample'?b.preRunId:b.checkId)):s.reason)}</small></td><td><div class="setup-row-actions"><button class="setup-text-button" data-contract-requirement="${r.id}">查看校验项</button>${b&&(r.supported||r.declared&&window.RegGaugeLive)?`<a href="${esc(contractTarget(b,r.declared&&!s.ready?'2':undefined))}">${s.ready?'查看校验记录':'配置与校验'} ↗</a>`:''}<button class="setup-text-button" data-bind-contract="${r.id}" ${readOnly()?'disabled':''}>${b?'更换关联模型':'关联模型'}</button></div></td></tr>`;}).join(''),'setup-contract-table')}
    <p class="setup-help setup-table-note">清单随已选用例更新；模型校验须对应当前契约修订和环境。数据集或仿真方式仍在执行每条用例时选择。</p></section>`;
  }
  function modelTable(project){
    const models=M.read().models.filter(m=>m.project===projectId),bindings=W.modelChoices(projectId),ready=bindings.filter(b=>b.ready);
    const rows=bindings.map(b=>{const {cfg,revision}=C.record(b),v=M.validationState(revision),io=b.taskType==='detection'?`${cfg.boxes||'—'} / ${cfg.scores||'—'} / ${cfg.labels||'—'}`:'按模型任务定义输出';return `<tr data-project-model="${esc(b.modelVersion)}"><td><strong>${esc(b.modelName)}</strong><small>${esc(b.modelLabel)} · ${esc(b.modelVersion)}</small>${pill(b.ready?'已验证可执行':b.status,b.ready?'green':'amber')}</td><td>${esc(b.adapter)}<small>${revision?'已冻结修订':'编辑草稿'}</small></td><td><span>${esc(cfg.inputName||'待配置')} · ${esc(cfg.shape||'待配置')}</span><small>${esc(cfg.layout||'—')} / ${esc(cfg.color||'—')} · ${esc(cfg.resize||'—')} · ${esc(cfg.normalization||'—')}</small><small>输出：${esc(io)}</small></td><td>${esc(cfg.environment||'待选择')}<small>CPU ${cfg.cpu??'—'} / GPU ${cfg.gpu??'—'}<br>内存 ${cfg.memory??'—'} GB · 超时 ${cfg.timeout??'—'} 秒</small></td><td>${pill(v.check.label,v.check.color)}<small>${esc(v.check.detail)}</small></td><td>${pill(v.pre.label,v.pre.color)}<small>${esc(v.pre.detail)}</small></td><td><div class="setup-row-actions"><a href="${esc(contractTarget(b))}">${readOnly()?'查看契约':b.ready?'查看已验证契约':'继续契约校验'} ↗</a><button class="setup-text-button" data-inspect-contract="${esc(b.modelVersion)}" data-adapter="${esc(b.adapter)}">契约与记录详情</button></div></td></tr>`;});
    for(const model of models.filter(m=>!m.versions.length))rows.push(`<tr><td><strong>${esc(model.name)}</strong><small>${esc(model.id)}</small></td><td colspan="5">尚未创建模型版本，添加版本后配置调用契约。</td><td><a href="${esc(P.models(projectId,role))}">管理模型 ↗</a></td></tr>`);
    return `<section class="panel setup-panel"><div class="setup-section-heading"><div><h2>被测模型与校验记录</h2><p>${models.length} 个模型档案 · ${new Set(bindings.map(b=>b.modelVersion)).size} 个模型版本 · ${bindings.filter(b=>b.revision).length} 个已冻结契约 · ${ready.length} 个可执行契约</p></div><a class="setup-button" href="${esc(P.models(projectId,role))}">管理模型与契约 ↗</a></div>${rows.length?table('项目模型与契约验证记录',['模型 / 版本','契约修订','输入与输出','运行资源','必要检查','样例预运行','操作'],rows.join(''),'setup-model-table'):`<div class="setup-empty"><h3>尚未登记被测模型</h3><p>${casesForProject().length?'根据上方校验清单登记所需模型，已有校验记录会自动匹配。':'选择用例后，将按所需接口提示模型接入要求。'}</p>${casesForProject().length?`<a class="setup-button" href="${esc(P.models(projectId,role))}">登记模型与版本 ↗</a>`:''}</div>`}</section>`;
  }
  function setupView(project){
    const facts=[['项目编号',project.id,'负责人',project.owner],['责任单位',project.organization,'创建时间',new Date(project.createdAt).toLocaleString('zh-CN')],['项目成员',(project.members||[]).join('、')||project.owner,'关联知识库',P.knowledgeLibraryName(project.knowledgeLibrary||'eu-ai-act')]];
    return `<section class="panel setup-panel"><div class="setup-section-heading"><h2>项目档案</h2></div><div class="setup-table-scroll"><table class="setup-table setup-archive-table"><colgroup><col style="width:14%"><col style="width:36%"><col style="width:14%"><col style="width:36%"></colgroup><caption class="sr-only">项目基础资料</caption><tbody>${facts.map(row=>`<tr><th scope="row">${row[0]}</th><td>${esc(row[1])}</td><th scope="row">${row[2]}</th><td>${esc(row[3])}</td></tr>`).join('')}${project.description?`<tr><th scope="row">项目说明</th><td colspan="3" class="setup-pre">${esc(project.description)}</td></tr>`:''}</tbody></table></div></section>`+contractRequirementsTable(project)+modelTable(project);
  }
  function requirementDetails(id){
    const r=projectRequirements().find(r=>r.id===id);if(!r)return;
    const s=C.resolve(P.get(projectId),r);
    modal(r.name+' · 校验清单',`<p class="setup-help">${esc(r.summary)}。${s.binding?'当前匹配：'+esc(s.binding.modelName)+' '+esc(s.binding.modelLabel)+' · '+esc(s.binding.adapter):'尚未关联匹配模型。'}</p>${table('契约校验项',['校验项','要求与检查内容','当前配置 / 记录','状态'],s.checks.map(c=>`<tr><th scope="row">${esc(c.name)}</th><td>${esc(c.expected)}</td><td>${esc(c.value)}</td><td>${pill(c.label,c.label==='已通过（演示）'?'green':'neutral')}</td></tr>`).join(''),'setup-check-table')}<h3 class="setup-detail-title">要求来源：已选测试用例</h3>${table('契约要求来源',['用例编号','测试用例'],r.cases.map(c=>`<tr><td>${esc(c.id)}</td><td>${esc(c.name)}</td></tr>`).join(''),'setup-source-table')}<p class="setup-help">${r.supported?'必要检查和样例预运行使用现有演示记录；选用用例本身不会产生通过结果。':'此专用接口已纳入项目准备清单；当前原型尚未接入对应的检查器和执行链路。'}</p>`,`<button data-close-setup>关闭</button>${s.binding&&r.supported?`<a class="setup-button" href="${esc(contractTarget(s.binding))}">${s.ready?'查看校验记录':'配置与校验'} ↗</a>`:''}`);
  }
  let bindingRequirement=null;
  function bindingDialog(id){
    const r=projectRequirements().find(r=>r.id===id);if(!r)return;bindingRequirement=r;
    const choices=W.modelChoices(projectId),current=C.resolve(P.get(projectId),r).binding,available=choices.filter(b=>C.matches(r,b)&&!b.disabled),key=b=>JSON.stringify([b.modelVersion,b.adapter]);
    modal('关联模型 · '+r.name,`<p class="setup-help">用于追踪本项目的契约校验。执行用例时仍会确认本次模型版本与输入方式。</p>${available.length?`<label class="setup-field"><span>本项目模型版本与契约修订</span><select id="contractBindingChoice">${choices.map(b=>`<option value="${esc(key(b))}" ${b.modelVersion===current?.modelVersion&&b.adapter===current?.adapter?'selected':''} ${!C.matches(r,b)||b.disabled?'disabled':''}>${esc(b.modelName)} ${esc(b.modelLabel)} · ${esc(b.adapter)} · ${esc(b.status)}${r.declared&&C.declaredOn({...b,project:b.project||projectId})?' · 已填写传感器契约':''}</option>`).join('')}</select></label>`:`<div class="setup-empty"><h3>暂无类型匹配的模型</h3><p>${r.supported?'先登记本项目的模型版本，再返回关联。':'需要接入此专用接口的模型及检查器；普通目标检测模型不能替代。'}</p><a class="setup-button" href="${esc(P.models(projectId,role))}">管理模型与契约 ↗</a></div>`}<p id="bindingError" class="form-error" role="alert"></p>`,`<button data-close-setup>取消</button><button class="primary" id="saveContractBinding" ${available.length?'':'disabled'}>保存关联</button>`);
    if(available.length&&!available.some(b=>key(b)===$('contractBindingChoice').value))$('contractBindingChoice').value=key(available[0]);
  }
  function inspectContract(id,adapter){
    const x=M.get(id),r=x?.version.revisions.find(v=>v.id===adapter),cfg=r?.config||x?.version.draft?.config;
    if(!x||!cfg)return;
    const facts=[['模型版本',x.model.name+' / '+x.version.label],['契约修订',r?.id||'编辑草稿'],['输入',`${cfg.inputName} · ${cfg.shape} · ${cfg.layout} / ${cfg.color}`],['预处理',`${cfg.preprocess==='model'?'模型内部':'平台适配'} · ${cfg.resize} · ${cfg.normalization}`],['输出字段',`${cfg.boxes} / ${cfg.scores} / ${cfg.labels}`],['类别映射',Object.entries(cfg.mapping).map(([k,v])=>k+' → '+v).join('；')],['资源',`${cfg.environment} · ${cfg.cpu} CPU / ${cfg.memory} GB / ${cfg.gpu} GPU · 超时 ${cfg.timeout} 秒`]];
    const validation=M.validationState(r);
    modal('模型契约与验证记录',`<p class="setup-help">当前必要检查：${esc(validation.check.label)}；当前样例预运行：${esc(validation.pre.label)}。${esc(validation.pre.detail)}。</p><dl class="setup-facts">${facts.map(([k,v])=>`<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl><h3>检查与样例预运行</h3>${r?[...r.checks,...r.preRuns].map(b=>`<details class="setup-contract-record"><summary>${esc(b.id)} · ${esc(b.state)} · 环境 e${b.envRevision}${b.checkId?' · 对应检查 '+esc(b.checkId):''} · ${date(b.at)}</summary><ul>${b.items.map(i=>`<li>${esc(i.name)}：${esc(i.detail)}</li>`).join('')}</ul></details>`).join(''):'<p>草稿尚无验证记录。</p>'}<p class="setup-help">契约验证用于确认调用链路；不代表模型准确性或鲁棒性已经达标。</p>`);
  }
  const liveDetectionCase=id=>!!window.RegGaugeLive&&id==='TC-ACC-02';
  const liveRobustnessCase=id=>RegGaugeImageRobustness.supported(window.RegGaugeLive,id);
  const liveOodCase=id=>RegGaugeOODFlow.supported(window.RegGaugeLive,id);
  function oodContractTarget(){
    const live=RegGaugeLive, C=RegGaugeOODContract, bindings=C.bindings(live);
    const selected=bindings.find(C.isReady)||bindings.find(C.meetsScope)||bindings[0];
    const option=(live.options||[]).find(item=>['detection','detection2d'].includes(item.taskType));
    return C.modelsURL(projectId,role,selected,option);
  }
  function caseState(id){
    if(liveOodCase(id)){
      const source=RegGaugeOODFlow.candidates(RegGaugeLive)[0];
      const binding=source?{modelName:source.modelName,modelLabel:source.modelVersionLabel}:null;
      return {ood:true,ready:!!binding,binding,label:binding?'契约校验可用':'待契约校验',tone:binding?'green':'amber',
        reason:binding?'可配置范围声明与双组计划。':RegGaugeLive.robustnessProblem?.message||'请完成当前模型修订的必要检查和样例预运行，并准备至少两张已标注样本。'};
    }
    if(liveRobustnessCase(id)){
      const live=RegGaugeLive,source=RegGaugeImageRobustness.available(live,id)[0];
      const binding=source?{modelName:source.modelName,modelLabel:source.modelVersionLabel}:null;
      return {robustness:true,ready:!!binding,binding,label:binding?'运行绑定就绪':'待有效运行绑定',
        tone:binding?'green':'amber',reason:binding?'可使用该绑定执行真实预检查。':
          live.robustnessProblem?.message||RegGaugeImageRobustness.limits(live,id)};
    }
    if(!liveDetectionCase(id))return C.caseReadiness(P.get(projectId),id);
    const binding=W.modelChoices(projectId).find(choice=>choice.ready);
    return {ready:!!binding,binding,label:binding?'运行绑定就绪':'待真实预运行',
      tone:binding?'green':'amber',reason:binding?'服务器已确认该运行绑定可执行。':'请先完成本项目二维检测模型的运行绑定与真实预运行。'};
  }
  const caseContractTarget=s=>s.ood?oodContractTarget():s.robustness?P.models(projectId,role):s.conflict||s.missing?P.config(projectId,role):contractTarget(s.binding,s.states?.some(x=>x.requirement.declared&&!x.ready)?'2':undefined);
  function caseReportAction(run,id){
    if(!run)return null;
    const diagnostic=run.runtime.run==='TERMINATED',action=RegGaugeRunReportAction.resolve(run,role,id,diagnostic);
    if(liveDetectionCase(id)&&run.server&&run.runtime.run==='SUCCEEDED'&&action?.label!=='查看报告'){
      return {label:'查看复核与报告',disabled:false,title:'打开真实运行的复核记录与结果报告入口',
        href:W.url({project:projectId,run:run.server.runId,view:'results',role})+'#liveResultReview'};
    }
    if(liveRobustnessCase(id)&&run.server&&run.runtime.run==='SUCCEEDED'&&action?.label!=='查看报告'){
      return {label:'生成诊断报告',disabled:readOnly(),title:'使用本次真实运行生成诊断报告',
        href:RegGaugeReports.url({project:projectId,run:run.server.runId,create:'1',role})};
    }
    if(!action)return null;
    if(diagnostic&&action.label==='生成报告')return {...action,label:'生成诊断材料',disabled:action.disabled||!W.completedUnits(run).length,title:!W.completedUnits(run).length?'本次运行没有已完成单元，暂无可生成的诊断材料':action.title};
    return action;
  }
  function caseReportButton(run,id){
    const action=caseReportAction(run,id);if(!action)return '';
    return `<button type="button" class="setup-button setup-latest-report" data-run-report="${esc(run.snapshot.runId)}" data-report-case="${esc(id)}" data-latest-report aria-label="${esc(action.label)} · ${esc(run.snapshot.runId)}" title="${esc(action.title)}" ${action.disabled?'disabled':''}>${esc(action.label)} ↗</button>`;
  }
  function executionLinks(runs){
    const run=runs[0];if(!run)return '';
    const view=['SUCCEEDED','TERMINATED'].includes(run.runtime.run)?'results':'run';
    const target=run.server?W.url({project:projectId,run:run.snapshot.runId,view,role}):T.runURL(run,role,view==='run'?'stages':view);
    return `<a class="setup-text-button" data-case-run="${esc(run.snapshot.runId)}" href="${esc(target)}">查看执行 ↗</a>`;
  }
  function casePagination(total){
    const pages=Math.max(1,Math.ceil(total/casePageSize));
    casePage=Math.max(1,Math.min(casePage,pages));
    const numbers=Array.from({length:pages},(_,i)=>i+1).filter(n=>n===1||n===pages||Math.abs(n-casePage)<=2);
    return `<div class="setup-case-pagination"><span role="status">共 ${total} 条${total?` · 第 ${(casePage-1)*casePageSize+1}–${Math.min(total,casePage*casePageSize)} 条`:''}</span><div class="setup-pagination-controls"><label>每页 <select id="projectCasePageSize" aria-label="每页用例数量">${[5,10,20,50].map(n=>`<option value="${n}" ${n===casePageSize?'selected':''}>${n} 条</option>`).join('')}</select></label><nav aria-label="项目用例分页"><button data-case-page="${casePage-1}" aria-label="上一页" ${casePage===1?'disabled':''}>‹</button>${numbers.map((n,i)=>(i&&n-numbers[i-1]>1?'<span aria-hidden="true">…</span>':'')+`<button data-case-page="${n}" aria-label="第 ${n} 页" ${n===casePage?'aria-current="page"':''}>${n}</button>`).join('')}<button data-case-page="${casePage+1}" aria-label="下一页" ${casePage===pages?'disabled':''}>›</button></nav><span>第 ${casePage} / ${pages} 页</span></div></div>`;
  }
  function deleteCaseDialog(id){
    if(!casesForProject().includes(id))return;
    const c=W.caseById(id);deletingCase=id;
    modal('确认删除用例？',`<p>将从项目「${esc(P.name(projectId))}」删除以下用例：</p><div class="setup-delete-case"><strong>${esc(c.name)}</strong><small>${esc(id)}</small></div><p class="setup-help">删除后会更新项目用例数量与所需契约清单。已有执行记录和报告保留；之后可从知识库重新添加。</p><p id="deleteCaseError" class="form-error" role="alert"></p>`,`<button data-close-setup>取消</button><button id="confirmDeleteCase" class="setup-danger-button">确认删除</button>`);
  }
  function caseRows(){
    const ids=casesForProject().filter(id=>{const c=W.caseById(id),s=caseState(id);return [id,c.name,c.template].join(' ').toLowerCase().includes(search.toLowerCase())&&(contractFilter==='all'||(contractFilter==='passed'?s.ready:!s.ready));});
    const pagination=casePagination(ids.length),offset=(casePage-1)*casePageSize;
    if(!ids.length)return `<div class="setup-empty"><h3>${search||contractFilter!=='all'?'没有符合条件的用例':'项目中还没有测试用例'}</h3><p>${search||contractFilter!=='all'?'调整关键词或契约状态筛选。':'添加测试用例后，查看所需契约及校验结果。'}</p>${search||contractFilter!=='all'?'<button id="resetCaseSearch">清除筛选</button>':`<button data-add-cases class="primary" ${readOnly()?'disabled':''}>从知识库添加用例</button>`}</div>`+pagination;
    return table('项目用例与契约校验状态',['序号','测试用例','契约校验','数据与配置','参数模板','适用方式','当前运行','判定与复核','配置草稿','操作'],ids.slice(offset,offset+casePageSize).map((id,index)=>{
      const c=W.caseById(id),s=caseState(id),tasks=tasksForCase(id),runs=runsForCase(id),draft=tasks.filter(t=>!t.runs.length&&!t.draft.submitted).sort((a,b)=>(b.updatedAt||'').localeCompare(a.updatedAt||''))[0],latest=runs[0],result=O.caseResult(latest,id,projectScope().cases),reviewed=runs.find(run=>O.isReviewed(run,id)),hasActive=runs.some(r=>!['SUCCEEDED','TERMINATED'].includes(r.runtime.run));
      return `<tr data-project-case="${id}" data-contract-ready="${s.ready}">
        <td class="setup-sequence">${offset+index+1}</td>
        <td><strong>${esc(c.name)}</strong><small>${id}</small><button class="setup-text-button" data-case-requirements="${id}">参数要求</button></td>
        <td>${pill(s.label,s.tone)}${liveDetectionCase(id)||s.robustness||s.ood?'':`<small>${s.passed} / ${s.total} 类契约通过${s.ready?' · 当前记录有效':''}</small>`}${s.binding?`<small class="setup-case-model">${esc(s.binding.modelName)} ${esc(s.binding.modelLabel)}</small>`:''}<small id="case-contract-reason-${id}">${esc(s.reason)}</small><button class="setup-text-button" data-case-contract="${id}">查看校验明细</button></td>
        <td class="setup-case-data-cell">${latest?`<span>${esc(latest.snapshot.data?.name||'本次运行数据')}</span><small>当前运行配置${latest.snapshot.data?.version?' · '+esc(latest.snapshot.data.version):''}</small><a class="setup-text-button" data-case-config="${esc(latest.snapshot.runId)}" href="${esc(W.url({run:latest.snapshot.runId,view:'config',step:3,role}))}">查看数据与配置 ↗</a>`:'<span class="setup-muted">暂无运行配置</span>'}</td>
        <td>${esc(c.template)}<small>用户 ${c.userCount} 项<br>平台 ${c.platformCount} 项</small></td>
        <td><div class="setup-tags">${W.applicableModes(id).map(m=>pill(m==='dataset'?'数据集':'仿真','neutral')).join('')}</div><small>${s.ood?'双组泛化对比':s.robustness?'按运行绑定执行':latest?'再次执行复用当前方式':'首次执行时选择'}</small></td>
        <td class="setup-case-run-cell"><div data-case-field="execution">${pill(result.execution,result.executionTone)}</div>${latest?`<small data-case-field="runId">${esc(result.runId)}</small><small>${W.modeLabel(latest.snapshot.execution)} · ${date(result.createdAt)}</small><small>运行模型：${esc(latest.snapshot.modelName||'已冻结模型')} ${esc(latest.snapshot.modelLabel||'')}</small>`:'<small>尚未运行，暂无结果</small>'}${executionLinks(runs,id)}${latest?`<small>${latest.snapshot.configuration?`配置 V${latest.snapshot.configuration.version}`:'历史配置（版本未登记）'}</small><a class="setup-text-button" href="${esc(W.historyURL(projectId,id,role))}">历史运行（${runs.length}）</a><a class="setup-text-button" href="${esc(W.historyURL(projectId,id,role,latest.snapshot.runId))}">结果对比</a>`:''}</td>
        <td class="setup-case-verdict-cell"><div data-case-field="technical"><span>技术判定</span>${pill(result.technical,result.technicalTone)}</div><div data-case-field="review"><span>复核状态</span>${pill(result.review,result.reviewTone)}</div>${reviewed&&reviewed!==latest?`<small>上次已复核：${esc(O.caseResult(reviewed,id).technical)} · ${date(reviewed.snapshot.createdAt)}</small><a class="setup-text-button" href="${esc(W.url({run:reviewed.snapshot.runId,view:'results',role}))}">${esc(reviewed.snapshot.runId)} ↗</a>`:''}</td>
        <td class="setup-case-draft-cell">${draft?`<div class="setup-draft-context" data-case-draft="${esc(draft.id)}">${pill('配置草稿 · 未提交','amber')}<small>${W.modeLabel(draft.draft.executionMode)}</small><small class="setup-draft-id">${esc(draft.id)}</small><a class="setup-text-button" href="${esc(T.configURL(draft.id,role))}">继续修改配置 ↗</a><small>${latest?'启动后新增运行，保留历史结果和报告':'待完成数据、标注与参数配置后启动'}</small></div>`:'<span class="setup-muted">暂无草稿</span>'}</td>
        <td><div class="setup-row-actions">${!s.ready?`<a class="setup-button" data-case-check="${id}" href="${esc(caseContractTarget(s))}">${readOnly()?'查看契约':'去校验'} ↗</a>`:''}<button data-execute-case="${id}" class="${s.ready?'primary':''}" ${readOnly()||(!s.ready&&!hasActive&&!sensorDemoReady(id,s))?'disabled':''} title="${hasActive?'查看当前运行进度':latest?'复用原配置创建独立运行，保留历史结果与报告':'首次执行需准备数据与参数'}" aria-describedby="case-contract-reason-${id}">${hasActive?'查看进度':latest?'再次执行':'执行用例'}</button>${latest?`<button class="setup-text-button" data-edit-execution="${id}" ${readOnly()||hasActive?'disabled':''}>修改配置</button>`:''}${caseReportButton(latest,id)}<button data-delete-case="${id}" class="setup-text-button setup-delete-button" ${readOnly()||hasActive?'disabled':''} title="${readOnly()?'当前角色只有查阅权限':hasActive?'该用例仍有运行未结束，请先结束运行后再删除':'从当前项目删除此用例'}">删除用例</button></div></td>
      </tr>`;
    }).join(''),'setup-case-table')+pagination;
  }
  function casesView(){
    const ids=casesForProject(),passed=ids.filter(id=>caseState(id).ready).length;
    const legacy=T.read().tasks.filter(t=>t.draft.project===projectId&&t.draft.selected?.some(id=>!W.caseById(id)));
    return `<section class="panel setup-panel setup-case-panel" aria-labelledby="projectCasesTitle"><h1 id="projectCasesTitle" class="sr-only" tabindex="-1">项目用例</h1><div class="setup-case-toolbar"><label class="setup-search"><span class="sr-only">搜索项目用例</span><input id="projectCaseSearch" type="search" value="${esc(search)}" placeholder="搜索用例编号、名称或模板"></label><div class="setup-case-toolbar-actions"><div class="setup-contract-filters" role="group" aria-label="按契约校验结果筛选">${[['all','全部用例',ids.length],['passed','契约已通过',passed],['unpassed','契约未就绪',ids.length-passed]].map(([key,label,n])=>`<button data-contract-filter="${key}" aria-pressed="${contractFilter===key}">${label} <span>${n}</span></button>`).join('')}</div><button data-add-cases class="primary" ${readOnly()?'disabled':''}>＋ 添加测试用例</button></div></div><div id="projectCaseRows">${caseRows()}</div><p class="setup-help setup-table-note">再次执行复用原配置版本并创建独立运行；历史结果、复核和报告完整保留。需要调整数据或参数时，先修改配置；未启动的修改不会影响当前结果。</p></section>${legacy.length?`<p class="setup-help">保留 ${legacy.length} 条原有演示配置。<a href="${esc(P.withUIVersion('workspace.html?'+new URLSearchParams({view:'cases',project:projectId,role})))}">查阅历史配置中的用例 ↗</a></p>`:''}`;
  }
  function caseContractDetails(id){
    if(liveDetectionCase(id)||liveRobustnessCase(id)||liveOodCase(id)){
      const current=caseState(id);
      const checks=C.requirements([id]).map(requirement=>requirement.checks.map(([name,expected],index)=>
        `<tr>${index===0?`<th scope="rowgroup" data-case-required="${esc(requirement.id)}" rowspan="${requirement.checks.length}">${esc(requirement.name)}</th>`:''}
          <td><strong>${esc(name)}</strong></td><td>${esc(expected)}</td></tr>`).join('')).join('');
      modal(W.caseById(id).name+' · 契约校验',
        `<div class="setup-case-check-summary">${pill(current.label,current.tone)}<p>${esc(current.reason)}</p></div>
         ${current.binding?`<p class="setup-help">模型：${esc(current.binding.modelName)} ${esc(current.binding.modelLabel)}</p>`:''}
         ${table('本用例所需契约与校验依据',['所需契约','校验内容','目录要求'],checks,'setup-case-check-table')}`,
        `<button data-close-setup>关闭</button><a class="setup-button" href="${esc(current.ood?oodContractTarget():P.models(projectId,role))}">${current.ood?'打开契约校验':'查看模型与契约'} ↗</a>
         ${current.ready&&!readOnly()?`<button class="primary" data-execute-case="${esc(id)}">执行用例 →</button>`:''}`);
      return;
    }
    const c=W.caseById(id),s=caseState(id),b=s.binding,validation=b?M.validationState(C.record(b).revision):null;
    modal(c.name+' · 契约校验',`<div class="setup-case-check-summary">${pill(s.label,s.tone)}<strong>${s.passed} / ${s.total} 类契约通过</strong><p>${esc(s.reason)}</p></div>${b?`<p class="setup-help">模型：${esc(b.modelName)} ${esc(b.modelLabel)}<br>契约：${esc(b.adapter)}${b.envRevision!=null?' · 当前环境 e'+esc(b.envRevision):''}<br>${window.RegGaugeLive?`服务器状态：${b.ready?'可执行（样例预运行已通过）':'未就绪，请在契约校验页运行样例'}${b.reason?' · '+esc(b.reason):''}`:`必要检查：${esc(validation.check.label)} · ${esc(b.checkId||'暂无记录')}<br>样例预运行：${esc(validation.pre.label)} · ${esc(b.preRunId||'暂无记录')}`}</p>`:'<p class="setup-help">尚无可统一使用的模型与契约，请根据下列要求完成关联。</p>'}${table('本用例所需契约与校验依据',['所需契约','校验内容','当前状态','依据 / 待处理项'],s.states.map(r=>r.checks.map((check,i)=>`<tr>${i===0?`<th scope="rowgroup" data-case-required="${r.requirement.id}" rowspan="${r.checks.length}">${esc(r.requirement.name)}</th>`:''}<td><strong>${esc(check.name)}</strong><small>${esc(check.expected)}</small></td>${i===0?`<td rowspan="${r.checks.length}">${pill(r.label,r.tone)}<small>${esc(r.reason)}</small></td>`:''}<td>${esc(check.value)}<small>${esc(check.label)}</small></td></tr>`).join('')).join(''),'setup-case-check-table')}<p class="setup-help">按同一个模型版本、契约修订和当前环境核对；历史通过记录不会覆盖最新失败或失效记录。</p>`,`<button data-close-setup>关闭</button><a class="setup-button" href="${esc(caseContractTarget(s))}">${s.ready?'查看校验记录':readOnly()?'查看契约':'继续配置与校验'} ↗</a>${s.ready&&!readOnly()?`<button class="primary" data-execute-case="${id}">执行用例 →</button>`:''}`);
  }
  function render(){
    const focused=document.activeElement?.matches('[data-run-report]')?{run:document.activeElement.dataset.runReport,caseId:document.activeElement.dataset.reportCase}:null;
    const tableScroll=document.querySelector('.setup-case-table')?.closest('.setup-table-scroll')?.scrollLeft||0;
    try{
      P.selectGlobal('工作台');$('roleName').textContent={lead:'测试负责人 A',engineer:'测试工程师 B',viewer:'只读查看者 C'}[role];$('demoRole').value=role;
      if(!projectId){location.replace(P.hall(role));return;}
      const p=P.get(projectId);if(!p)throw Error('项目已删除或不存在，请从工作台重新选择。');
      $('main').innerHTML=P.nav(projectId,view==='cases'?'tasks':'config',role)+`<h1 class="sr-only">${view==='cases'?'项目用例':'项目信息'}</h1>`+(readOnly()?'<p class="flow-notice">只读查看者可查阅项目与运行记录，不能添加用例或发起执行。</p>':'')+(view==='cases'?casesView():setupView(p));
      const scroller=document.querySelector('.setup-case-table')?.closest('.setup-table-scroll');if(scroller)scroller.scrollLeft=tableScroll;
      if(focused)[...document.querySelectorAll('[data-run-report]')].find(b=>b.dataset.runReport===focused.run&&b.dataset.reportCase===focused.caseId)?.focus({preventScroll:true});
    }catch(e){fatal(e.message);}
  }
  function pickerRows(){
    const catalog=P.knowledgeLibraryCases(pickerRegulation),current=new Set(casesForProject()),rows=catalog.filter(c=>(pickerTemplate==='all'||c.template===pickerTemplate)&&[c.id,c.name].join(' ').toLowerCase().includes(pickerSearch.toLowerCase()));
    return rows.length?`<div class="setup-table-scroll setup-picker-scroll" tabindex="0"><table class="setup-table setup-picker-table"><thead><tr><th>选用</th><th>用例名称</th><th>参数模板</th><th>适用方式</th></tr></thead><tbody>${rows.map(c=>`<tr><td><input type="checkbox" data-pick-case="${c.id}" aria-label="添加 ${esc(c.name)}" ${current.has(c.id)||pendingCases.has(c.id)?'checked':''} ${current.has(c.id)?'disabled':''}></td><td><strong>${esc(c.name)}</strong><small>${c.id}${current.has(c.id)?' · 已在项目中':''}</small></td><td>${esc(c.template)}</td><td>${c.modes.map(m=>m==='dataset'?'数据集':'仿真').join(' / ')}</td></tr>`).join('')}</tbody></table></div>`:`<div class="setup-empty">${catalog.length?'没有匹配用例，请调整筛选。':esc(P.knowledgeLibraryName(pickerRegulation))+' 暂无可选用例，知识库内容待添加。'}</div>`;
  }
  function pickerSummary(){
    $('pickerCount').textContent='本次新增 '+pendingCases.size+' 条 · 合并后需 '+C.requirements([...casesForProject(),...pendingCases]).length+' 类契约校验';
    $('saveProjectCases').disabled=!pendingCases.size;
  }
  function pickerSourceChanged(){
    pendingCases.clear();pickerSearch='';pickerTemplate='all';
    const catalog=P.knowledgeLibraryCases(pickerRegulation);
    $('pickerSearch').value='';$('pickerTemplate').value='all';
    $('pickerSearch').disabled=$('pickerTemplate').disabled=!catalog.length;
    $('pickerSourceHint').textContent=catalog.length?'切换法规将清空本次勾选。':'该分类的用例待添加，请选择其他法规。';
    $('pickerSourceCount').textContent='共 '+catalog.length+' 条源用例';
    $('pickerError').textContent='';$('pickerRows').innerHTML=pickerRows();pickerSummary();
  }
  function addCases(){
    pendingCases=new Set();pickerSearch='';pickerTemplate='all';pickerRegulation='eu-ai-act';
    modal('从知识库添加测试用例',`<div class="case-source-selector">
      <label for="pickerRegulation"><span class="case-picker-step" aria-hidden="true">1</span>选择法规</label>
      <select id="pickerRegulation" aria-describedby="pickerSourceHint">${P.knowledgeLibraries.map(item=>`<option value="${esc(item.id)}" ${item.id===pickerRegulation?'selected':''}>${esc(item.name)}</option>`).join('')}</select>
      <p id="pickerSourceHint" class="case-source-hint" role="status" aria-live="polite">切换法规将清空本次勾选。</p>
    </div><h3 class="case-picker-heading"><span class="case-picker-step" aria-hidden="true">2</span>选择测试用例</h3>
    <p class="case-picker-help">选择用例后自动合并所需契约校验，执行时再设置数据集或仿真方式。</p>
    <div class="setup-picker-filters"><label><span class="sr-only">搜索知识库用例</span><input id="pickerSearch" type="search" placeholder="搜索用例编号或名称"></label><label><span class="sr-only">参数模板</span><select id="pickerTemplate"><option value="all">全部参数模板</option>${D.templates.map(t=>`<option>${esc(t.name)}</option>`).join('')}</select></label><span id="pickerSourceCount">共 ${P.knowledgeLibraryCases(pickerRegulation).length} 条源用例</span></div><div id="pickerRows">${pickerRows()}</div><p id="pickerError" class="form-error" role="alert"></p>`,`<span id="pickerCount" class="setup-help" role="status">本次新增 0 条</span><button data-close-setup>取消</button><button id="saveProjectCases" class="primary" disabled>确认用例并加载契约</button>`);
  }
  function requirements(id){
    const c=W.caseById(id);
    let executionLimits='';
    if(liveOodCase(id)){
      executionLimits=`两组共用同一个模型与推理协议，每组最多 ${esc(RegGaugeLive.generalization.maxImagesPerGroup)} 张图。冻结计划后分别运行两组样例，通过检查后启动。`;
    }else if(liveRobustnessCase(id)){
      const [min,max]=RegGaugeImageRobustness.profile(RegGaugeLive,id).severityRange;
      executionLimits=`${esc(RegGaugeImageRobustness.limits(RegGaugeLive,id))} 选择 L${esc(min)} 至 L${esc(max)} 扰动等级，填写 IoU 匹配阈值和随机种子。`;
    }
    modal(c.name+' · 参数要求',`<p class="setup-help">${id} · ${esc(c.template)}</p>${executionLimits?`<p class="setup-help">${executionLimits}</p>`:''}<h3>用例专用参数</h3><ul class="setup-requirements">${c.parameters.map(p=>`<li>${pill({fill:'用户填写',select:'受控选择',platform:'平台处理'}[p.owner])}<span>${esc(p.name)}</span></li>`).join('')}</ul><h3>原表说明与待确认项</h3><p class="setup-pre">${esc(c.notes)}</p><p class="setup-pre">${esc(c.pending)}</p>`);
  }
  function modelChoice(){return W.modelChoices(projectId).find(b=>b.modelVersion===execution.model&&b.adapter===execution.adapter);}
  function modeReason(mode){
    if(!W.applicableModes(execution.caseId).includes(mode))return '本用例不支持'+W.modeLabel(mode);
    const c=W.caseById(execution.caseId),b=modelChoice();
    if(!b?.ready)return '需要先选择已验证的模型契约';
    if(liveDetectionCase(c.id))return '';
    const missing=C.requirements([c.id]).map(r=>({r,s:C.assess(r,b)})).find(x=>!x.s.ready);
    return missing?'需完成'+missing.r.name+'：'+missing.s.label:W.compatibility(c,{executionMode:mode,model:b.modelVersion,adapter:b.adapter});
  }
  function editExecution(id){
    if(readOnly())return;const run=runsForCase(id)[0];if(!run)return;
    if(liveOodCase(id)){location.href=RegGaugeOODFlow.url(projectId,id,role);return;}
    if(liveRobustnessCase(id)){
      location.href=RegGaugeImageRobustness.configURL(projectId,id,role,run.server?.runId);
      return;
    }
    if(liveDetectionCase(id)&&run.server){void copyLiveExecution(run.server);return;}
    try{const draft=W.copyTask(run,role,id);location.href=W.url({task:draft.taskId,step:3,role});}catch(error){notice(error.message);}
  }
  function executeCase(id,control){
    if(launching||readOnly())return;const run=runsForCase(id)[0];
    if(liveOodCase(id)){
      if(run?.server&&!['SUCCEEDED','TERMINATED'].includes(run.runtime.run))navigate(W.url({project:projectId,run:run.server.runId,view:'run',role}),control);
      else if(caseState(id).ready)navigate(RegGaugeOODFlow.url(projectId,id,role),control);
      else caseContractDetails(id);
      return;
    }
    if(liveRobustnessCase(id)){
      if(run?.server&&!['SUCCEEDED','TERMINATED'].includes(run.runtime.run)){
        navigate(W.url({project:projectId,run:run.server.runId,view:'run',role}),control);
      }else if(caseState(id).ready){
        navigate(RegGaugeImageRobustness.configURL(projectId,id,role,
          run?.server?.runId,q.get('modelVersion')),control);
      }else caseContractDetails(id);
      return;
    }
    if(!run){if(window.RegGaugeLive)void openExecutionDraft(id,control);else executionDialog(id);return;}
    if(liveDetectionCase(id)&&run.server){
      if(!['SUCCEEDED','TERMINATED'].includes(run.runtime.run)){
        location.href=W.url({project:projectId,run:run.server.runId,view:'run',role});
      }else void copyLiveExecution(run.server);
      return;
    }
    launching=true;
    try{const next=W.rerun(run,role,id);location.href=W.url({run:next.snapshot.runId,view:'run',role});}
    catch(error){launching=false;modal('暂时无法再次执行',`<p role="alert">${esc(error.message)}</p><p class="setup-help">历史运行结果已保留。处理上述问题后可直接再次执行，或修改配置后启动。</p>`,`<button data-close-setup>关闭</button><button class="primary" data-edit-execution="${esc(id)}">修改配置</button>`);}
  }
  // Sensor-fault cases can only run the fixed-model CARLA demo, which uses neither the customer model nor its sensor declaration;
  // the wizard may open once every other contract requirement is ready.
  function sensorDemoReady(id,state){
    return !!window.RegGaugeLive&&id.startsWith('TC-SEN')&&!!state.binding&&
      state.states.every(item=>item.requirement.id==='sensor'||item.ready);
  }
  // Live executions open the configuration wizard at "执行方式与模型"; the mode is chosen there, not in a dialog.
  async function openExecutionDraft(id,control){
    if(launching)return;
    const state=caseState(id);if(!state.ready&&!sensorDemoReady(id,state)){caseContractDetails(id);return;}
    launching=true;
    const label=control?.textContent;
    if(control){control.disabled=true;control.textContent='正在创建执行配置…';}
    try{
      // Reuse an unsubmitted draft for this case instead of creating another one on every click.
      const existing=tasksForCase(id).find(task=>!task.runs?.length&&!task.draft?.submitted);
      let draftId=existing?.id;
      if(!draftId){
        const c=W.caseById(id),b=state.binding,mode=W.applicableModes(id).includes('dataset')?'dataset':'simulation';
        if(!b?.modelVersion||!b.adapter)throw Error('未找到已通过契约校验的模型版本，请先完成契约校验。');
        const saved=await RegGaugeLive.api.createDraft(projectId,{name:c.name+' · '+W.modeLabel(mode),workflow:'catalog-testing-v1',executionMode:mode,
          executionPurpose:'engineering-validation',model:b.modelVersion,adapter:b.adapter,selected:[c.id],repeat:1,step:1});
        draftId=saved.draftId;
      }
      try{const locked=JSON.parse(localStorage.getItem('guiheng.caseLockedDrafts')||'[]');localStorage.setItem('guiheng.caseLockedDrafts',JSON.stringify([...new Set([...locked,draftId])].slice(-200)));}catch{}
      location.href=W.url({project:projectId,task:draftId,step:1,role});
    }catch(error){
      launching=false;
      if(control){control.disabled=false;control.textContent=label;}
      modal('暂时无法打开执行配置',`<p role="alert">${esc(error?.message||String(error))}</p>`,'<button data-close-setup>关闭</button>');
    }
  }
  async function copyLiveExecution(run){
    if(launching)return;
    launching=true;
    try{
      const existing=await RegGaugeLive.api.draft(run.draftId);
      const next=await RegGaugeLive.api.copy(existing.draftId,existing.name.slice(0,74)+' · 复测',existing.revision);
      location.href=W.url({project:projectId,task:next.draftId,step:3,role});
    }catch(error){
      launching=false;
      notice(error.message);
    }
  }
  function executionDialog(id){
    const choices=W.modelChoices(projectId),state=caseState(id);if(!state.ready){caseContractDetails(id);return;}const preferred=choices.find(b=>b.ready&&b.modelVersion===q.get('modelVersion')&&(!q.get('adaptation')||b.adapter===q.get('adaptation'))&&(liveDetectionCase(id)||C.requirements([id]).every(r=>C.assess(r,b).ready)))||state.binding;
    execution={caseId:id,model:preferred?.modelVersion||'',adapter:preferred?.adapter||'',mode:''};
    renderExecutionDialog();
  }
  function renderExecutionDialog(){
    const c=W.caseById(execution.caseId),choices=W.modelChoices(projectId),available=choices.filter(b=>b.ready),b=modelChoice();
    const modelField=available.length?`<label class="setup-field"><span>本次执行的模型与契约</span><select id="executionModel">${choices.map((m,i)=>`<option value="${i}" ${m.modelVersion===execution.model&&m.adapter===execution.adapter?'selected':''} ${m.ready?'':'disabled'}>${esc(m.modelName)} ${esc(m.modelLabel)} · ${esc(m.adapter)}${m.ready?'':' · '+esc(m.reason)}</option>`).join('')}</select></label>`:`<div class="setup-prerequisite"><strong>项目还没有已验证的模型</strong><p>用例已经可以加入项目；执行前请登记模型并完成契约检查。</p><a class="setup-button" href="${esc(P.models(projectId,role))}">登记模型与契约 ↗</a></div>`;
    modal('执行用例 · 选择本次方式',`<div class="setup-execution-case"><span>${c.id}</span><h3>${esc(c.name)}</h3><p>${esc(P.name(projectId))} · ${esc(c.template)}</p></div>${modelField}<p class="setup-help"><a href="${esc(P.config(projectId,role))}">查看本项目所需契约校验 ↗</a></p><h3 class="setup-mode-title">本次用什么方式执行？</h3><div class="setup-mode-grid" role="group" aria-label="本次用例执行方式">${['dataset','simulation'].map(mode=>{const isCarla=!!window.RegGaugeLive&&mode==='simulation',reason=modeReason(mode);return `<button data-execution-mode="${mode}" aria-pressed="${execution.mode===mode}" class="setup-mode-card ${execution.mode===mode?'selected':''}" ${reason?'disabled':''}><span>${mode==='dataset'?'固定样本':isCarla?'固定路线':'场景采集'}</span><strong>${W.modeLabel(mode)}</strong><p>${mode==='dataset'?'选择数据集版本、样本范围和标注，建立干净基准。':isCarla?'CARLA 基线仿真 · 使用仿真端固定模型。':'选择仿真场景、传感器和运行条件，采集输入。'}</p><small>${esc(reason||(execution.mode===mode?'✓ 本次已选':'可选择 · 仅应用于本次执行'))}</small></button>`}).join('')}</div><p class="setup-help">首次执行需准备数据与参数；后续可直接再次执行，也可先修改配置。每次执行独立留存，项目用例默认展示最新运行。</p><p id="executionError" class="form-error" role="alert"></p>`,`<span id="executionHint" class="setup-help">${execution.mode?'下一步准备本次输入':'选择本次执行方式后继续'}</span><button data-close-setup>取消</button><button id="prepareCaseExecution" class="primary" ${!execution.mode||modeReason(execution.mode)?'disabled':''}>配置本次执行 →</button>`);
  }
  async function launchExecution(){
    if(launching||readOnly())return;
    const reason=execution.mode?modeReason(execution.mode):'请选择本次执行方式';
    if(reason){$('executionError').textContent=reason;return;}
    launching=true;$('prepareCaseExecution').disabled=true;
    const original=new Map([P.KEY,T.KEY].map(key=>[key,localStorage.getItem(key)]));
    try{
      if(liveDetectionCase(execution.caseId)){
        const selected=modelChoice(),c=W.caseById(execution.caseId);
        const saved=await RegGaugeLive.api.createDraft(projectId,{
          name:c.name+' · 数据集测试',workflow:'catalog-testing-v1',executionMode:'dataset',
          executionPurpose:'engineering-validation',model:selected.modelVersion,adapter:selected.adapter,
          selected:[c.id],repeat:1,step:3,
        });
        location.href=W.url({project:projectId,task:saved.draftId,step:3,role});
        return;
      }
      const c=W.caseById(execution.caseId),b=modelChoice(),d=W.fresh(projectId,execution.mode,c.id);
      Object.assign(d,{caseLocked:true,entry:'project-case-execution',model:b.modelVersion,adapter:b.adapter,name:c.name+' · '+W.modeLabel(execution.mode),owner:role==='engineer'?'测试工程师 B':'测试负责人 A'});
      if(window.RegGaugeLive) {
        const saved=await RegGaugeLive.api.createDraft(projectId,{name:d.name,executionMode:execution.mode,executionPurpose:'engineering-validation',model:d.model,adapter:d.adapter,selected:[c.id],step:3});
        location.href=W.url({project:projectId,task:saved.draftId,step:3,role});return;
      }
      P.setCaseIds(projectId,[...casesForProject(),c.id],role);
      W.save(d,3);location.href=W.url({task:d.taskId,step:3,role});
    }catch(e){
      if(!window.RegGaugeLive) for(const [key,value]of original)try{if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value);}catch{}
      launching=false;$('executionError').textContent='执行配置未创建：'+e.message;$('prepareCaseExecution').disabled=false;
    }
  }
  document.addEventListener('click',async e=>{
    const b=e.target.closest('button');if(!b||b.disabled)return;if(b.dataset.inspectContract){inspectContract(b.dataset.inspectContract,b.dataset.adapter);return;}
    if(b.dataset.nav){const nav={'首页':P.home,'工作台':P.hall,'知识库':P.knowledge,'结果与报告':P.center,'系统管理':P.system}[b.dataset.nav];if(nav)location.href=nav(role);return;}
    if(b.hasAttribute('data-close-setup')){$('setupDialog').close();return;}
    if(b.dataset.contractRequirement){requirementDetails(b.dataset.contractRequirement);return;}
    if(b.dataset.caseRequirements){requirements(b.dataset.caseRequirements);return;}
    if(b.dataset.caseContract){caseContractDetails(b.dataset.caseContract);return;}
    if(b.dataset.contractFilter){contractFilter=b.dataset.contractFilter;casePage=1;render();document.querySelector(`[data-contract-filter="${contractFilter}"]`)?.focus({preventScroll:true});return;}
    if(b.id==='resetCaseSearch'){search='';contractFilter='all';casePage=1;render();$('projectCaseSearch')?.focus();return;}
    if(b.dataset.casePage){casePage=Number(b.dataset.casePage);$('projectCaseRows').innerHTML=caseRows();document.querySelector('[data-case-page][aria-current="page"]')?.focus({preventScroll:true});return;}
    if(b.dataset.runReport){const action=caseReportAction(T.getRun(b.dataset.runReport),b.dataset.reportCase);if(action?.href&&!action.disabled)navigate(action.href,b);return;}
    if(readOnly())return;
    if(b.dataset.deleteCase){deleteCaseDialog(b.dataset.deleteCase);return;}
    if(b.id==='confirmDeleteCase'){
      b.disabled=true;
      try{await P.removeCase(projectId,deletingCase,role);deletingCase=null;storageDirty=false;$('setupDialog').close();render();$('projectCaseSearch')?.focus({preventScroll:true});notice('已删除用例，项目用例及所需契约已更新');}
      catch(error){$('deleteCaseError').textContent=error.message;b.disabled=false;}
      return;
    }
    if(b.dataset.bindContract){bindingDialog(b.dataset.bindContract);return;}
    if(b.id==='saveContractBinding'){try{const [modelVersion,adapter]=JSON.parse($('contractBindingChoice')?.value||'[]');C.bind(projectId,bindingRequirement.id,modelVersion,adapter,role);$('setupDialog').close();render();document.querySelector(`[data-bind-contract="${bindingRequirement.id}"]`)?.focus();notice('已保存关联，校验状态已更新');}catch(error){$('bindingError').textContent=error.message;}return;}
    if(b.hasAttribute('data-add-cases')){addCases();return;}
    if(b.dataset.executeCase){executeCase(b.dataset.executeCase,b);return;}
    if(b.dataset.editExecution){editExecution(b.dataset.editExecution);return;}
    if(b.dataset.executionMode){if(modeReason(b.dataset.executionMode))return;execution.mode=b.dataset.executionMode;renderExecutionDialog();$('setupDialogBody').querySelector(`[data-execution-mode="${execution.mode}"]`).focus({preventScroll:true});return;}
    if(b.id==='prepareCaseExecution'){launchExecution();return;}
    if(b.id==='saveProjectCases'){
      pendingCases=new Set(P.knowledgeLibraryCases(pickerRegulation).filter(c=>pendingCases.has(c.id)).map(c=>c.id));
      if(!pendingCases.size)return;b.disabled=true;
      try{await P.setCaseIds(projectId,[...casesForProject(),...pendingCases],role);const n=pendingCases.size;$('setupDialog').close();view='cases';search='';contractFilter='all';casePage=1;historyState();render();$('projectCasesTitle')?.focus({preventScroll:true});window.scrollTo({top:0,behavior:'instant'});notice(`已添加 ${n} 条用例，已加载 ${projectRequirements().length} 类契约校验`);}
      catch(error){$('pickerError').textContent='未能保存：'+error.message;b.disabled=false;}
    }
  });
  function historyState(){window.history.replaceState(null,'',url({project:projectId,view,role}));}
  function onInput(e){
    if(e.isComposing)return;
    if(e.target.id==='projectCaseSearch'){search=e.target.value;casePage=1;$('projectCaseRows').innerHTML=caseRows();}
    if(e.target.id==='pickerSearch'){pickerSearch=e.target.value;$('pickerRows').innerHTML=pickerRows();}
  }
  document.addEventListener('input',onInput);document.addEventListener('compositionend',onInput);
  document.addEventListener('change',e=>{
    const el=e.target;
    if(el.id==='demoRole'){role=el.value;$('setupDialog').close();if(projectId)historyState();render();return;}
    if(el.id==='projectCasePageSize'){casePageSize=[5,10,20,50].includes(Number(el.value))?Number(el.value):10;casePage=1;$('projectCaseRows').innerHTML=caseRows();$('projectCasePageSize')?.focus({preventScroll:true});return;}
    if(readOnly())return;
    if(el.dataset.pickCase){el.checked?pendingCases.add(el.dataset.pickCase):pendingCases.delete(el.dataset.pickCase);pickerSummary();}
    if(el.id==='pickerRegulation'){pickerRegulation=el.value;pickerSourceChanged();}
    if(el.id==='pickerTemplate'){pickerTemplate=el.value;$('pickerRows').innerHTML=pickerRows();}
    if(el.id==='executionModel'){const m=W.modelChoices(projectId)[Number(el.value)];execution.model=m.modelVersion;execution.adapter=m.adapter;if(execution.mode&&modeReason(execution.mode))execution.mode='';renderExecutionDialog();$('executionModel').focus({preventScroll:true});}
  });
  $('setupDialog').addEventListener('close',()=>{if(storageDirty){storageDirty=false;render();$('projectCasesTitle')?.focus({preventScroll:true});}if(opener?.isConnected)opener.focus({preventScroll:true});});
  window.addEventListener('pageshow',e=>{if(e.persisted)render();});
  window.addEventListener('storage',e=>{if(e.key===null||[P.KEY,M.KEY,T.KEY,RegGaugeReports.KEY].includes(e.key)){if($('setupDialog').open)storageDirty=true;else render();}});
  try{P.read();T.seed();render();if(projectId&&P.get(projectId)&&q.get('action')==='select-cases'&&!readOnly()){historyState();addCases();}if(projectId&&P.get(projectId)&&q.get('action')==='execute'&&W.caseById(q.get('case'))&&!readOnly())executeCase(q.get('case'));}
  catch(e){fatal(e.message);}
})();
