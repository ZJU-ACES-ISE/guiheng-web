'use strict';
window.RegGaugeRunHistory=(()=>{
  const T=RegGaugeTasks,W=RegGaugeTesting,P=RegGaugeProjects,O=RegGaugeProjectOverview;
  const stable=v=>JSON.stringify(v===undefined?null:v);
  function runs(project,caseId=''){
   const records=T.read().tasks.flatMap(t=>t.runs);
   if(T.localDemo)for(let i=0;i<records.length;i++){
     const r=records[i];
     if(r.runtime.run==='RUNNING'&&W.progress(r.runtime)>=1){
       records[i]=window.RegGaugeLive.role==='viewer'?{...r,runtime:{...r.runtime,run:'SUCCEEDED',elapsed:r.runtime.duration}}:W.updateRun(r,'tick');
     }
   }
   return records.filter(r=>r.snapshot.projectId===project&&r.snapshot.workflow===W.FLOW&&(!caseId||r.snapshot.cases.some(c=>c.id===caseId))).sort((a,b)=>b.snapshot.createdAt.localeCompare(a.snapshot.createdAt)||b.snapshot.runId.localeCompare(a.snapshot.runId));}
  function facts(r){const s=r.snapshot,d=s.workflowDraft;return {'执行方式':s.execution,'模型版本 / 契约':[s.modelVersion,s.adapter,s.modelBinding?.identity,s.modelBinding?.taskType,s.modelBinding?.config],'数据 / 场景版本':s.execution==='dataset'?[s.data.id,s.data.version,s.data.fingerprint]:s.data.scene,'样本范围':s.execution==='dataset'?[s.data.split,s.data.samples?.map(x=>x.id),s.data.ood]:null,'类别映射 / 策略':[s.data.mapping,s.data.specialHandling,s.data.categoryDictionaryVersion],'用例 / 模板版本':s.cases.map(c=>[c.id,c.version,c.templateVersion]),'参数与指标':s.cases.map(c=>[c.id,c.configuration]),'重复次数 / 主种子':[d.repeat,d.seed]};}
  function compare(a,b,caseId=''){
    if(a.snapshot.projectId!==b.snapshot.projectId)throw Error('只能比较同一项目的运行');
    const af=facts(a),bf=facts(b),diffs=Object.keys(af).filter(k=>stable(af[k])!==stable(bf[k])).map(name=>({name,a:af[name],b:bf[name]}));
    const scopeKeys=['执行方式','数据 / 场景版本','样本范围','类别映射 / 策略'],scopeSame=scopeKeys.every(k=>stable(af[k])===stable(bf[k]))&&a.snapshot.modelBinding?.taskType===b.snapshot.modelBinding?.taskType;
    const doneA=new Set(W.completedUnits(a).map(u=>u.id)),doneB=new Set(W.completedUnits(b).map(u=>u.id)),key=u=>[u.caseId,u.level,u.repeat].join('|'),left=a.snapshot.units.filter(u=>!caseId||u.caseId===caseId),right=b.snapshot.units.filter(u=>!caseId||u.caseId===caseId),keys=[...new Set([...left,...right].map(key))];
    const rows=keys.flatMap(k=>{const x=left.find(u=>key(u)===k),y=right.find(u=>key(u)===k),mx=x?W.resultFor(a,x).metricResults:[],my=y?W.resultFor(b,y).metricResults:[],ids=[...new Set([...mx,...my].map(m=>m.id||m.name))];return ids.map(id=>{const m=mx.find(m=>(m.id||m.name)===id),n=my.find(m=>(m.id||m.name)===id),completed=!!x&&!!y&&doneA.has(x.id)&&doneB.has(y.id),same=scopeSame&&completed&&!!m&&!!n&&m.unit===n.unit&&m.direction===n.direction&&x.n===y.n&&!!x.metricVersion&&x.metricVersion===y.metricVersion&&a.snapshot.cases.find(c=>c.id===x.caseId)?.version===b.snapshot.cases.find(c=>c.id===y.caseId)?.version;return {key:k,label:`${(x||y).caseName} / ${(x||y).level?'L'+(x||y).level:'基准'} / 第 ${(x||y).repeat} 轮`,name:m?.name||n?.name,unit:m?.unit||n?.unit,a:x&&doneA.has(x.id)?m?.value:null,b:y&&doneB.has(y.id)?n?.value:null,gateA:m?.threshold==null?null:`${m.direction==='min'?'≥':'≤'} ${m.threshold}`,gateB:n?.threshold==null?null:`${n.direction==='min'?'≥':'≤'} ${n.threshold}`,delta:same?+(n.value-m.value).toFixed(6):null,reason:!completed?'未完成或缺少配对单元':!scopeSame?'输入范围 / 类别口径不同':!same?'指标 / 用例版本或单位不同':'B − A'};});});
    return {diffs,rows,scopeSame};
  }
  return {runs,compare};
})();
(()=>{
 const route=new URLSearchParams(location.search);
 if(window.RegGaugeLive&&route.get('case')==='TC-SEN-01'&&route.get('mode')==='simulation'){
  RegGaugeCaseSimulation.history(RegGaugeLive);
  return;
 }
 const H=RegGaugeRunHistory,P=RegGaugeProjects,T=RegGaugeTasks,W=RegGaugeTesting,O=RegGaugeProjectOverview,R=RegGaugeReports,esc=P.esc,q=new URLSearchParams(location.search),project=q.get('project')||P.DEFAULT,caseId=q.get('case')||'';
 let role=['lead','engineer','viewer'].includes(q.get('role'))?q.get('role'):'lead',page=1,selected=q.get(T.localDemo?'demoRun':'run')?[q.get(T.localDemo?'demoRun':'run')]:[],filter='all';
 const $=id=>document.getElementById(id),date=v=>new Date(v).toLocaleString('zh-CN'),version=r=>r.snapshot.configuration?`${r.snapshot.configuration.id} / V${r.snapshot.configuration.version}`:'历史配置（版本未登记）';
 const href=r=>W.url({run:r.snapshot.runId,role,view:['SUCCEEDED','TERMINATED'].includes(r.runtime.run)?'results':'run'});
 const grid=(headers,rows)=>`<div class="flow-table-scroll" tabindex="0"><table class="flow-table"><thead><tr>${headers.map(v=>`<th>${esc(v)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
 function unavailable(message){
  $('main').innerHTML=`<section class="panel flow-main-panel history-panel" role="alert"><h1>历史运行暂不可用</h1><p>${esc(message)}</p><p>原有运行与报告不会因此被清除，请返回工作台重新选择项目。</p><a href="${esc(P.hall(role))}">返回工作台</a></section>`;
 }
 function render(){try{renderContent();}catch(error){unavailable(error.message||'记录暂时无法读取');}}
 function renderContent(){
  if(!P.get(project))throw Error('项目不存在');
  const all=H.runs(project,caseId),filtered=all.filter(r=>filter==='all'||r.runtime.run===filter),pages=Math.max(1,Math.ceil(filtered.length/10));page=Math.min(page,pages);selected=selected.filter(id=>all.some(r=>r.snapshot.runId===id));
  if(!window.RegGaugeLive)$('roleName').textContent={lead:'测试负责人 A',engineer:'测试工程师 B',viewer:'只读查看者 C'}[role]||'只读查看者';$('demoRole').value=role;P.selectGlobal('工作台');
  $('main').innerHTML=P.nav(project,'tasks',role)+`<section class="panel flow-main-panel history-panel"><a href="${esc(P.cases(project,role))}">← 返回项目用例</a><h1>${T.localDemo?'本地演示历史与结果对比':'历史运行与结果对比'}</h1><p>${esc(caseId?W.caseById(caseId)?.name||caseId:'本项目全部用例')} · ${all.length} 次运行。每次执行独立留存，报告固定关联原运行。</p><div class="flow-toolbar"><label>运行状态 <select id="historyState">${[['all','全部状态'],['SUCCEEDED','已完成'],['RUNNING','执行中'],['QUEUED','排队中'],['PAUSED','已暂停'],['TERMINATED','已终止']].map(([id,label])=>`<option value="${id}" ${id===filter?'selected':''}>${label}</option>`).join('')}</select></label><span id="comparisonSelection">已选 ${selected.length} / 2 次${selected.length?` · ${selected.map(esc).join(' / ')}`:''}</span><button id="compareRuns" class="primary" ${selected.length!==2?'disabled':''}>结果对比</button><button id="clearSelection">清除选择</button></div>${filtered.length?grid(['选择','运行 / 来源','配置版本','状态 / 复核','时间','报告','操作'],filtered.slice((page-1)*10,page*10).map(r=>{const s=r.snapshot,result=O.caseResult(r,caseId||s.cases[0]?.id),reports=R.read().reports.filter(x=>x.source.config.runId===s.runId);return `<tr><td><input type="checkbox" data-history-select="${esc(s.runId)}" aria-label="选择运行 ${esc(s.runId)}" ${selected.includes(s.runId)?'checked':''} ${selected.length===2&&!selected.includes(s.runId)?'disabled':''}></td><td><strong>${esc(s.runId)}</strong><small>${esc(s.taskName)}</small><small>来源运行：${esc(s.sourceRunId||'首次执行 / 未登记')}</small></td><td>${esc(version(r))}<small>${esc(s.modelName)} ${esc(s.modelLabel)}</small></td><td>${esc(result.execution)}<small>${esc(result.technical)} · ${esc(result.review)}</small></td><td>${esc(date(s.createdAt))}</td><td>${T.localDemo?'演示记录':`<a href="${esc(R.url({project,run:s.runId,role}))}">${reports.length} 份报告 ↗</a>`}</td><td><a href="${esc(href(r))}">查看运行 ↗</a><br><a href="${esc(W.url({run:s.runId,role,view:'config',step:5}))}">配置快照 ↗</a></td></tr>`;})):'<p>暂无符合条件的运行。首次执行后会出现在这里。</p>'}<div class="flow-toolbar"><span>${filtered.length} 条 · 第 ${page} / ${pages} 页 · 每页 10 条</span><button data-history-page="${page-1}" ${page===1?'disabled':''}>上一页</button><button data-history-page="${page+1}" ${page===pages?'disabled':''}>下一页</button></div><div id="historyComparison"></div><p class="flow-help">${T.localDemo?'此处展示当前账号在本机保存的仿真演示运行。':'配置与结果按服务器记录的版本追溯。'}</p></section>`;
 }
 async function showComparison(){
  const records=selected.map(T.getRun);if(records.length!==2||records.some(r=>!r))return;
  const [a,b]=records,result=window.RegGaugeLive&&!T.localDemo ? await RegGaugeLive.api.compareRuns(a.snapshot.runId,b.snapshot.runId) : H.compare(a,b,caseId),pretty=v=>typeof v==='string'?v:JSON.stringify(v??'未记录');
  $('historyComparison').innerHTML=`<h2>结果对比</h2><p>A：${esc(a.snapshot.runId)} · ${esc(version(a))}<br>B：${esc(b.snapshot.runId)} · ${esc(version(b))}</p><p class="flow-inline-info">${result.scopeSame?'输入范围与类别口径一致；逐项核对指标、用例版本和单位后显示 B − A。':'评价口径不同：以下保留两侧原值，差值不可直接比较。'}门槛分别展示，不依据门槛变化推断模型退化。</p><h3>配置差异（${result.diffs.length}）</h3>${result.diffs.length?grid(['配置项','A','B'],result.diffs.map(d=>`<tr><td>${esc(d.name)}</td><td><details><summary>查看 A</summary><pre>${esc(pretty(d.a))}</pre></details></td><td><details><summary>查看 B</summary><pre>${esc(pretty(d.b))}</pre></details></td></tr>`)):'<p>冻结配置一致。</p>'}<h3>配对单元指标</h3>${grid(['用例 / 等级 / 轮次','指标 / 单位','A 结果 / 门槛','B 结果 / 门槛','差值 / 可比性'],result.rows.map(row=>`<tr><td>${esc(row.label)}</td><td>${esc(row.name)}<small>${esc(row.unit)}</small></td><td>${esc(row.a) || '未完成 / 缺失'}<small>门槛：${row.gateA??'仅结果'}</small></td><td>${esc(row.b) || '未完成 / 缺失'}<small>门槛：${row.gateB??'仅结果'}</small></td><td>${row.delta===null?'不可直接比较':row.delta>0?'+'+row.delta:row.delta}<small>${esc(row.reason)}</small></td></tr>`))}`;
  $('historyComparison').scrollIntoView({block:'start',behavior:'smooth'});
 }
 document.addEventListener('change',e=>{const el=e.target;if(el.dataset.historySelect){selected=el.checked?[...selected,el.dataset.historySelect]:selected.filter(id=>id!==el.dataset.historySelect);render();}if(el.id==='historyState'){filter=el.value;page=1;render();}if(el.id==='demoRole'){role=el.value;render();}});
 document.addEventListener('click',e=>{const el=e.target.closest('button');if(!el)return;if(el.id==='compareRuns')showComparison().catch(error=>{$('historyComparison').textContent=error.message;});if(el.id==='clearSelection'){selected=[];render();}if(el.dataset.historyPage){page=Number(el.dataset.historyPage);render();}if(el.dataset.nav){const nav={'首页':P.home,'工作台':P.hall,'知识库':P.knowledge,'结果与报告':P.center,'系统管理':P.system}[el.dataset.nav];if(nav)location.href=nav(role);}});
 window.addEventListener('storage',()=>render());
 try{T.seed();render();}catch(e){unavailable(e.message);}
})();
