'use strict';
// A single display model for the workbench and the three project tabs.
window.RegGaugeProjectSummary=(()=>{
 const P=RegGaugeProjects,T=RegGaugeTasks,M=RegGaugeModels,O=RegGaugeProjectOverview,C=RegGaugeProjectContracts;
 const esc=P.esc,date=value=>value?new Date(value).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}):'—';
 function present(item){
  if(item.serverSummary){
   const s=item.serverSummary,o=item.overview,r=s.latestRun;
   return {item,modelCount:s.modelCount,readyContracts:s.validatedContractCount,readyCases:s.readyCaseCount,
    caseCount:s.caseCount,runCount:s.runCount,
    status:{label:o.label,tone:{draft:'amber',active:'blue',review:'purple',done:'green'}[o.bucket],detail:o.statusDetail},
    technical:{label:o.technical,tone:'neutral',detail:o.technicalDetail},
    review:{label:{none:'—',pending:'待复核',partial:'部分复核',reviewed:'已复核'}[o.review],tone:o.review==='reviewed'?'green':o.review==='none'?'neutral':'purple',detail:o.reviewDetail},
    latest:{label:date(r?.requestedAt),detail:r?.runId||'未运行',run:r}};
  }
  const o=item.overview,models=M.read().models.filter(m=>m.project===item.id),bindings=M.bindingChoices(item.id);
  const modelCount=models.reduce((sum,m)=>sum+m.versions.length,0),readyContracts=bindings.filter(b=>b.ready).length;
  const knownCases=item.cases.filter(c=>RegGaugeRegulations.catalog.some(x=>x.id===c.id)),readyCases=knownCases.filter(c=>C.caseReadiness(item.projectRecord,c.id).ready).length;
  const readyDrafts=item.configs.filter(c=>!c.runs.length&&c.step>=5&&c.draft.inputCheck==='ready'&&(c.draft.workflow!=='catalog-testing-v1'||c.draft.preflight)).length;
  const preparation=o.bucket==='draft'?(!modelCount?'尚未登记模型':!readyContracts?'模型契约待校验':readyCases<knownCases.length?'部分用例契约待校验':readyDrafts?`${readyDrafts} 条配置已就绪，待执行`:'进入项目继续配置用例'):'';
  const latest=item.runs[0];
  return {item,modelCount,readyContracts,readyCases,caseCount:o.caseCount,runCount:item.runs.length,
   status:{label:o.bucket==='active'?({RUNNING:'执行中',QUEUED:'排队中',PAUSED:'已暂停',PAUSING:'暂停请求中',RESUMING:'继续请求中',STOPPING:'终止请求中'}[o.state]||o.label):o.state==='TERMINATED'?'已终止':o.bucket==='draft'&&readyDrafts&&!item.runs.length?'待启动':o.label,tone:o.state==='TERMINATED'?'amber':{draft:'amber',active:'blue',review:'purple',done:'green'}[o.bucket],detail:[o.statusDetail,preparation,o.draftDetail].filter(Boolean).join(' · ')},
   technical:{label:o.technical,tone:o.technical==='通过'?'green':o.technical==='未通过'?'red':'neutral',detail:o.technicalDetail},
   review:{label:{none:'—',pending:'待复核',partial:'部分复核',reviewed:'已复核'}[o.review],tone:o.review==='reviewed'?'green':o.review==='none'?'neutral':'purple',detail:o.reviewDetail},
   latest:{label:date(latest?.snapshot.createdAt),detail:latest?.snapshot.runId||'未运行',run:latest},
  };
 }
 const get=id=>{const p=P.get(id);return p?present(O.summarize(p,T.read().tasks)):null;};
 const badge=field=>field.label==='—'?'<span class="project-sync-empty">—</span>':`<span class="project-sync-pill ${field.tone}">${esc(field.label)}</span>`;
 function cell(data,key){const field=data[key],o=data.item.overview;const progress=key==='status'&&o.caseCount?`<div class="project-execution-progress"><span>执行 ${o.executionPercent}% · 完成 ${o.completeCount}/${o.caseCount}</span><progress max="100" value="${o.executionPercent}" aria-label="${esc(data.item.draft.name)}执行进度 ${o.executionPercent}%"></progress></div>`:'';return `<div class="project-sync-value" data-project-field="${key}">${key==='latest'?`<span>${esc(field.label)}</span>`:badge(field)}${progress}<small>${esc(field.detail)}</small></div>`;}
 function panel(id){
  const s=get(id);if(!s)return '';
  return `<section class="project-sync-summary" data-project-summary="${esc(id)}" aria-label="项目当前状态，与工作台一致"><div class="project-sync-heading"><span>项目当前汇总</span><span>${s.caseCount} 条用例 · ${s.runCount} 次运行 · ${s.modelCount} 个模型版本 · ${s.readyContracts} 个已验证契约</span></div><div class="project-sync-scroll" role="region" aria-label="项目状态、技术判定、复核状态与最近运行" tabindex="0"><table><caption class="sr-only">与工作台一致，按各用例最新已提交运行汇总</caption><thead><tr><th scope="col">项目状态</th><th scope="col">技术判定</th><th scope="col">复核状态</th><th scope="col">最近运行</th></tr></thead><tbody><tr>${['status','technical','review','latest'].map(key=>`<td>${cell(s,key)}</td>`).join('')}</tr></tbody></table></div></section>`;
 }
 return {present,get,cell,panel};
})();
