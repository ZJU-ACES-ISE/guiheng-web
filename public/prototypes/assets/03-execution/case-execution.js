'use strict';
// A run's frozen case references are the source for this list and its stage drill-down.
window.RegGaugeCaseExecution = (() => {
 const esc=v=>String(v??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const valid=v=>typeof v==='number'&&Number.isFinite(v);
 const badge=(text,tone='neutral')=>`<span class="ce-badge ${tone}">${esc(text)}</span>`;
 const initial=new URLSearchParams(location.search);
 let provider,actions,ctx,mode=['run','stages','results','review'].includes(initial.get('view'))?'stages':'cases';
 let caseId=initial.get('case'),lastRun=null,query='',listScroll=0,addedCases=[],addQuery='',addOpener=null;
 const allCases=()=>[...ctx.cases,...addedCases];
 const units=id=>ctx.units.filter(u=>u.caseId===id);
 const ready=u=>u.done&&valid(u.value);
 function decay(u){if(u.method==='baseline')return null;const b=ctx.units.find(b=>b.caseId===u.caseId&&b.method==='baseline'&&b.repeat===u.repeat);return ready(u)&&b&&ready(b)&&b.value>0?Math.round((b.value-u.value)/b.value*1000)/10:null;}
 function verdict(u){if(!u.done)return '待判定';if(!ready(u)||!valid(u.mapThreshold))return '无法判定';if(u.method!=='baseline'&&valid(u.decayLimit)&&!valid(decay(u)))return '无法判定';return u.value<u.mapThreshold||valid(u.decayLimit)&&u.method!=='baseline'&&decay(u)>u.decayLimit?'未通过':'通过';}
 const color=v=>v==='未通过'?'red':v==='通过'?'green':v==='无法判定'?'amber':'neutral';
 function overall(id){const a=units(id),c=allCases().find(item=>item.id===id);return !a.length&&c?.addedFromKnowledge?'待配置':!a.length?'无执行单元':a.some(u=>!u.done)?'待完整判定':a.some(u=>verdict(u)==='无法判定')?'无法判定':a.some(u=>verdict(u)==='未通过')?'未通过':'通过';}
 const active=()=>ctx.units.filter(u=>!u.done&&u.processed>0);
 const executing=()=>!ctx.terminal&&ctx.runState!=='QUEUED'&&ctx.runState!=='SEALING';
 const activeLabel=()=>ctx.runState==='PAUSED'?'已暂停':ctx.runState==='PAUSING'?'暂停请求中':ctx.runState==='RESUMING'?'继续请求中':ctx.runState==='STOPPING'?'终止请求中':'正在执行';
 function caseState(c){const a=units(c.id);if(!a.length)return c.addedFromKnowledge?'待配置':'无执行单元';if(a.every(u=>u.done))return '执行完成';if(ctx.terminal)return '部分执行 · 已终止';if(executing()&&active().some(u=>u.caseId===c.id))return activeLabel();return ctx.runState==='QUEUED'?'排队中':'未开始';}
 function reference(c){
  const K=window.RegGaugeKnowledge;
  const frozen=c.procedure?.schema==='reggauge-case-procedure-v1'&&c.procedure.caseId===c.id?c.procedure:null;
  const recorded=c.knowledgeRef||frozen?.ref||(c.version?K?.refFor(c.id,c.version):null);
  // Legacy v1 references are labelled as references, never upgraded to the latest catalog version.
  const ref=recorded||(!c.version?K?.refFor(c.id,'v1'):null);
  let entry=null;try{entry=ref?K?.get(ref):null;}catch{/* Keep the run readable when catalog storage is unavailable. */}
  if(entry&&(!c.knowledgeRef&&entry.caseId!==c.id||c.version&&entry.version!==c.version))entry=null;
  const version=c.version||frozen?.version||(recorded?entry?.version:null);
  return {entry,ref,version,recorded:Boolean(recorded),code:c.code||entry?.code||c.id};
 }
 function procedure(c){const r=reference(c),resolved=RegGaugeCaseProcedure.resolve(c);return {steps:resolved.procedure.steps.map(s=>s.description),expected:r.entry?.expected||resolved.procedure.steps.map(s=>s.expected).join('；')||'预期结果未记录'};}
 function listed(entry){return allCases().some(c=>c.id===entry.caseId||c.knowledgeRef===entry.id);}
 function catalog(){const K=window.RegGaugeKnowledge;return K?K.current().filter(entry=>entry.task==='目标检测'&&entry.state==='PUBLISHED').sort((a,b)=>a.name.localeCompare(b.name,'zh-CN')):[];}
 function selectable(entry){return !listed(entry)&&(entry.executable||entry.demoSample);}
 function renderAddDialog(){
  const dialog=document.querySelector('#ceAddCaseDialog'),q=addQuery.trim().toLowerCase(),rows=catalog().filter(entry=>!q||`${entry.code} ${entry.name} ${entry.type}`.toLowerCase().includes(q));
  dialog.querySelector('#ceAddCaseBody').innerHTML=`<label class="ce-add-search"><span class="sr-only">搜索知识库用例</span><input id="ceAddCaseSearch" type="search" value="${esc(addQuery)}" placeholder="搜索用例名称或编号"></label><p id="ceAddCaseHint" class="ce-add-hint">仅显示当前目标检测项目可引用的已发布用例；添加后需在项目配置中生成新的运行。</p><div class="ce-add-list" role="group" aria-describedby="ceAddCaseHint">${rows.map(entry=>{const unavailable=!selectable(entry),checked=addSelections.has(entry.id),reason=listed(entry)?'已在当前列表':entry.executable?'可添加':'运行回放用例 · 添加后待配置';return `<label class="ce-add-row ${unavailable?'is-disabled':''}"><input type="checkbox" data-ce-add-ref="${esc(entry.id)}" ${checked?'checked':''} ${unavailable?'disabled':''}><span><strong>${esc(entry.name)}</strong><small class="mono">${esc(entry.code)} · ${esc(entry.version)}</small><small>${entry.type==='accuracy'?'准确性':'鲁棒性'} · ${esc(reason)}</small></span></label>`;}).join('')||'<p class="ce-add-empty">没有匹配的知识库用例。</p>'}</div>`;
  const count=[...addSelections].filter(ref=>catalog().some(entry=>entry.id===ref&&selectable(entry))).length;
  dialog.querySelector('#ceConfirmAdd').disabled=!count;
  dialog.querySelector('#ceConfirmAdd').textContent=count?`添加 ${count} 个用例`:'添加所选用例';
 }
 const addSelections=new Set();
 function ensureAddDialog(){
  if(document.querySelector('#ceAddCaseDialog'))return;
  document.body.insertAdjacentHTML('beforeend','<dialog class="dialog ce-add-dialog" id="ceAddCaseDialog" aria-labelledby="ceAddCaseTitle"><header><div><p class="ce-add-kicker">知识库 / 已发布用例</p><h2 id="ceAddCaseTitle">添加用例</h2></div><button type="button" class="icon-button" data-ce-add-close aria-label="关闭添加用例窗口">×</button></header><div class="dialog-body" id="ceAddCaseBody"></div><footer><span id="ceAddCaseStatus" role="status">选择后会加入当前项目用例列表，不会修改已有运行。</span><div><button type="button" data-ce-add-close>取消</button><button type="button" class="primary" id="ceConfirmAdd" disabled>添加所选用例</button></div></footer></dialog>');
  document.querySelector('#ceAddCaseDialog').addEventListener('close',()=>addOpener?.isConnected&&addOpener.focus({preventScroll:true}));
 }
 function openAddDialog(){ensureAddDialog();addOpener=document.activeElement;addQuery='';addSelections.clear();renderAddDialog();const dialog=document.querySelector('#ceAddCaseDialog');dialog.showModal();dialog.querySelector('#ceAddCaseSearch').focus({preventScroll:true});}
 function addSelectedCases(){const entries=catalog().filter(entry=>addSelections.has(entry.id)&&selectable(entry));if(!entries.length)return;entries.forEach(entry=>addedCases.push({id:`project-${entry.caseId}-${entry.version}`,name:entry.name,code:entry.code,version:entry.version,knowledgeRef:entry.id,type:entry.type,addedFromKnowledge:true}));document.querySelector('#ceAddCaseDialog').close();renderList();toast(`已从知识库添加 ${entries.length} 个用例，需在项目配置中生成新的运行。`);}
 function renderContext(){
  let project=document.querySelector('.project-context');const sidebar=document.querySelector('.project-sidebar');if(!project&&sidebar){project=document.createElement('div');project.className='project-context ce-local-context';sidebar.after(project);}if(!project)return;
  const role=document.querySelector('#demoRole')?.value||'viewer',c=ctx.cases.find(c=>c.id===caseId),inStage=mode==='stages';
  const nav=project.querySelector('nav')?.outerHTML||'';
  const returnLink=inStage
   ? `<a id="returnTaskList" href="${esc(RegGaugeProjects.cases(ctx.projectId,role))}">← 返回项目用例</a>`
   : `<a id="returnTaskList" href="${esc(RegGaugeProjects.hall(role))}">← 返回工作台</a>`;
  project.innerHTML=`<div class="ce-context-info">${returnLink}<span>${inStage?'当前用例':'当前项目配置'}</span><strong id="ceCurrentName" tabindex="-1" title="${esc(inStage?c?.name:ctx.taskName)}">${esc(inStage?c?.name:ctx.taskName)}</strong><div class="ce-switch"><button class="ghost" id="ceSwitchTrigger" aria-expanded="false" aria-controls="ceSwitchMenu">${inStage?'切换用例':'切换项目配置'} <span aria-hidden="true">⌄</span></button><div id="ceSwitchMenu" class="ce-switch-menu" hidden></div></div></div>${nav}`;
 }
 function openSwitch(){
  const trigger=document.querySelector('#ceSwitchTrigger'),menu=document.querySelector('#ceSwitchMenu');
  if(trigger.getAttribute('aria-expanded')==='true'){closeSwitch();return;}
  let items=[];
  if(mode==='stages')items=ctx.cases.map(c=>`<li><button data-ce-switch-case="${esc(c.id)}" ${c.id===caseId?'aria-current="true"':''}><strong>${esc(c.name)}</strong><small>${esc(reference(c).code)} · ${esc(caseState(c))}</small></button></li>`);
  else{try{items=RegGaugeTasks.seed().tasks.map(t=>`<li><button data-ce-switch-task="${esc(t.id)}" ${t.id===ctx.taskId?'aria-current="true"':''}><strong>${esc(t.draft.name)}</strong><small>${esc(t.id)} · ${t.runs.length?'查看用例':'待配置'}</small></button></li>`);}catch{items=['<li class="ce-switch-empty">项目配置列表暂不可用，请返回工作台重试。</li>'];}}
  menu.innerHTML=`<p>${mode==='stages'?'选择用例':'选择项目配置'}</p><ul>${items.join('')||'<li class="ce-switch-empty">暂无可切换的项目配置</li>'}</ul>`;menu.hidden=false;trigger.setAttribute('aria-expanded','true');
 }
 function closeSwitch(focus=false){const trigger=document.querySelector('#ceSwitchTrigger'),menu=document.querySelector('#ceSwitchMenu');if(menu)menu.hidden=true;trigger?.setAttribute('aria-expanded','false');if(focus)trigger?.focus();}
 function caseType(c){const r=reference(c);return {accuracy:'准确性',robustness:'鲁棒性'}[c.type||r.entry?.type]||'未记录';}
 function defaultStage(id){const a=units(id);return ctx.runState==='QUEUED'?0:a.length&&a.every(u=>u.done)?4:2;}
 function writeRoute(next,push=false){
  const url=new URL(location.href);url.searchParams.set('view',next);if(next==='stages')url.searchParams.set('case',caseId);else url.searchParams.delete('case');
  const state={...history.state,reggaugeCaseList:next==='stages'&&(push||history.state?.reggaugeCaseList)};
  history[push?'pushState':'replaceState'](state,'',url);
 }
 function focusStage(){const target=document.querySelector('#ceCurrentName');target?.focus({preventScroll:true});target?.scrollIntoView({block:'nearest',behavior:'instant'});}
 function enterCase(id,push=true){
  if(!ctx.cases.some(c=>c.id===id)||!units(id).length)return;
  if(mode==='cases')listScroll=document.querySelector('.ce-list-scroll')?.scrollLeft||0;
  caseId=id;mode='stages';if(push)writeRoute('stages',true);
  const stage=defaultStage(id),current=active().find(u=>u.caseId===id)||units(id)[0];
  if(stage===2&&current)actions.unit(id,current.id);else actions.stage(id,stage);
  render();focusStage();
 }
 function showList(){mode='cases';ctx=provider();render();document.querySelector('.ce-list-scroll').scrollLeft=listScroll;const button=[...document.querySelectorAll('[data-ce-case]')].find(b=>b.dataset.ceCase===caseId);(button||document.querySelector('#ceListTitle'))?.focus({preventScroll:true});}
 function mount(getContext,callbacks){
  provider=getContext;actions=callbacks;ctx=provider();document.body.classList.add('ce-execution-page');
  if(lastRun!==ctx.runId){if(lastRun!==null){caseId=null;query='';listScroll=0;}lastRun=ctx.runId;}
  if(!ctx.cases.some(c=>c.id===caseId))caseId=ctx.cases.find(c=>c.id===ctx.scope)?.id||ctx.cases.find(c=>active().some(u=>u.caseId===c.id))?.id||ctx.cases[0]?.id;
  // The toolbar owns pause, resume and terminate controls for the entire run.
  // Keep it visible when entering a specific case's execution detail.
  const row=document.querySelector('.stage-row');
  if(!document.querySelector('#caseExecution'))row.insertAdjacentHTML('beforebegin','<div id="caseExecutionNav" class="ce-case-navigation"></div><section id="caseExecution" aria-labelledby="ceListTitle"></section>');
  if(mode==='stages'&&caseId&&ctx.scope!==caseId){
   if(new URLSearchParams(location.search).get('view')==='results')actions.results(caseId);else actions.stage(caseId,defaultStage(caseId));
   return;
  }
  render();window.RegGaugeSimulationMedia?.mount(provider);
 }
 function render(){
  ctx=provider();const list=document.querySelector('#caseExecution'),nav=document.querySelector('#caseExecutionNav');
  renderContext();nav.hidden=true;nav.innerHTML='';
  document.querySelector('.stage-row').hidden=mode!=='stages';list.hidden=mode!=='cases';
  if(mode==='cases'){document.querySelector('#executionMonitor').hidden=true;document.querySelector('#stageDetailPanel').hidden=true;renderList();}
 }
 function renderList(){
  const root=document.querySelector('#caseExecution'),q=query.trim().toLowerCase();
  const list=allCases().filter(c=>!q||`${reference(c).code} ${c.name}`.toLowerCase().includes(q));
  root.innerHTML=`<div class="ce-list-panel"><header class="ce-list-heading"><h1 id="ceListTitle" class="sr-only" tabindex="-1">测试用例列表</h1><div class="ce-list-tools"><label class="ce-list-search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 5 5"/></svg><span class="sr-only">搜索用例编号或名称</span><input id="ceSearch" type="search" value="${esc(query)}" placeholder="搜索用例编号或名称"></label><button type="button" class="primary ce-add-case" id="ceAddCase">＋ 添加用例</button></div></header><div class="ce-list-scroll" role="region" aria-label="当前项目用例列表，可横向滚动" tabindex="0"><table class="ce-list-table"><caption class="sr-only">当前项目引用的知识库用例，点击用例名称可查看对应运行阶段</caption><colgroup><col style="width:20%"><col style="width:21%"><col style="width:19%"><col style="width:7%"><col style="width:9%"><col style="width:10%"><col style="width:7%"><col style="width:7%"></colgroup><thead><tr>${['用例名称 / 编号','测试步骤','预期结果','测试类型','执行状态','执行进度','自动判定','操作'].map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${list.map(c=>{
   const r=reference(c),content=procedure(c),a=units(c.id),n=a.length,d=a.filter(u=>u.done).length,state=caseState(c),v=overall(c.id);
   return `<tr data-ce-case-row="${esc(c.id)}"><td><button class="ce-case-name" data-ce-case="${esc(c.id)}" ${n?'':'disabled'}>${esc(c.name)}</button><small class="mono">${esc(r.code)}${c.exampleOnly?' · 演示':''}</small>${r.entry?`<small>${esc(r.entry.task)} · ${esc(r.entry.execution)}</small>`:''}</td><td><ol class="ce-step-preview">${content.steps.slice(0,2).map(step=>`<li>${esc(step)}</li>`).join('')||'<li>测试步骤未记录</li>'}</ol>${content.steps.length>2?`<small>共 ${content.steps.length} 步 · 全文查看完整内容</small>`:''}</td><td><p class="ce-expected-preview">${esc(content.expected)}</p></td><td>${esc(caseType(c))}</td><td>${badge(state,state==='正在执行'?'blue':state==='执行完成'?'green':'neutral')}</td><td>${n?`<span class="ce-progress" role="progressbar" aria-label="${esc(c.name)}执行进度" aria-valuemin="0" aria-valuemax="${n}" aria-valuenow="${d}" aria-valuetext="${d} / ${n} 执行单元完成"><i style="width:${d/n*100}%"></i></span><small>${d} / ${n} 执行单元完成</small>`:'<small class="ce-awaiting-run">需在项目配置中生成运行</small>'}</td><td>${badge(v,color(v))}</td><td><button class="ce-open-stage" data-ce-case="${esc(c.id)}" aria-label="查看${esc(c.name)}的运行阶段" ${n?'':'disabled title="当前用例尚未生成运行"'}>运行阶段 →</button><button class="ce-open-full" data-ce-full="${esc(c.id)}" aria-label="查看${esc(c.name)}全文">用例全文</button></td></tr>`;
  }).join('')||`<tr><td colspan="8" class="ce-empty">${allCases().length?'没有匹配的用例。<button class="ghost" data-ce-reset>清除搜索</button>':'当前项目还没有用例。'}</td></tr>`}</tbody></table></div><footer class="ce-list-footer"><span role="status">共 ${list.length} 条用例</span><span>点击用例名称或“运行阶段”，查看对应执行详情</span></footer></div>`;
 }
 document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b||b.disabled||!ctx)return;
  if(b.id==='ceAddCase')openAddDialog();
  else if(b.hasAttribute('data-ce-add-close'))document.querySelector('#ceAddCaseDialog')?.close();
  else if(b.id==='ceConfirmAdd')addSelectedCases();
  else if(b.dataset.ceCase)enterCase(b.dataset.ceCase);
  else if(b.id==='ceSwitchTrigger')openSwitch();
  else if(b.dataset.ceSwitchCase){const id=b.dataset.ceSwitchCase;closeSwitch();enterCase(id,false);writeRoute('stages');}
  else if(b.dataset.ceSwitchTask){const task=RegGaugeTasks.getTask(b.dataset.ceSwitchTask),role=document.querySelector('#demoRole')?.value||'viewer';if(task){const target=new URL(task.runs.length?RegGaugeTasks.runURL(task.runs[0],role):RegGaugeTasks.configURL(task.id,role),location.href);target.searchParams.set('task',task.id);closeSwitch();location.href=target.href;}}
  else if(b.dataset.ceFull){const c=allCases().find(c=>c.id===b.dataset.ceFull),r=reference(c);RegGaugeKnowledgeView.open(r.ref||'UNAVAILABLE',{lockVersion:true,sourceNote:r.recorded?'本次用例引用的知识库版本；仅查阅。':'旧运行未保存知识库版本，以下为 '+(r.entry?.version||'未知版本')+' 参考全文。'});}
  else if(b.hasAttribute('data-ce-back')){if(history.state?.reggaugeCaseList)history.back();else{writeRoute('cases');showList();}}
  else if(b.hasAttribute('data-ce-reset')){query='';renderList();document.querySelector('#ceSearch').focus();}
 });
 document.addEventListener('click',e=>{if(!e.target.closest('.ce-switch'))closeSwitch();});
 document.addEventListener('keydown',e=>{
  const menu=document.querySelector('#ceSwitchMenu'),trigger=document.querySelector('#ceSwitchTrigger');if(!menu||!trigger)return;
  if(e.key==='Escape'&&!menu.hidden){e.preventDefault();closeSwitch(true);return;}
  if(!e.target.closest('.ce-switch'))return;
  if(e.key==='ArrowDown'&&menu.hidden){e.preventDefault();openSwitch();menu.querySelector('button')?.focus();return;}
  const buttons=[...menu.querySelectorAll('button')],index=buttons.indexOf(document.activeElement);
  if(!menu.hidden&&['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();buttons[e.key==='Home'?0:e.key==='End'?buttons.length-1:(index+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus();}
 });
 document.addEventListener('input',e=>{if(e.target.id==='ceAddCaseSearch'){const pos=e.target.selectionStart;addQuery=e.target.value;renderAddDialog();const input=document.querySelector('#ceAddCaseSearch');input.focus({preventScroll:true});input.setSelectionRange(pos,pos);return;}if(e.target.id!=='ceSearch')return;const pos=e.target.selectionStart;query=e.target.value;renderList();const input=document.querySelector('#ceSearch');input.focus({preventScroll:true});input.setSelectionRange(pos,pos);});
 document.addEventListener('change',e=>{if(!e.target.matches('[data-ce-add-ref]'))return;const ref=e.target.dataset.ceAddRef;e.target.checked?addSelections.add(ref):addSelections.delete(ref);renderAddDialog();});
 window.addEventListener('popstate',()=>{
  if(!ctx)return;const params=new URLSearchParams(location.search);
  if(['stages','results'].includes(params.get('view'))&&params.get('case'))enterCase(params.get('case'),false);else showList();
 });
 return {mount};
})();
