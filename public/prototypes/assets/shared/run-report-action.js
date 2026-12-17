'use strict';
// Every entry uses the exact submitted run, never a project's latest report.
window.RegGaugeRunReportAction = (() => {
  const P=RegGaugeProjects,R=RegGaugeReports;
  function resolve(run,role='lead',caseId='',allowDiagnostic=false){
    if(!run)return null;
    const config=run.snapshot,project=config.projectId||config.workflowDraft?.project;
    const params={project,run:config.runId,role};
    let reports;
    try{reports=R.read().reports.filter(r=>r.source.config.projectId===project&&r.source.config.runId===config.runId&&(!caseId||r.range.includes(caseId))).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)||b.version-a.version);}
    catch{return {label:'报告不可用',disabled:true,title:'报告记录无法读取，请前往项目报告检查。'};}
    if(reports.length)return {label:'查看报告',href:R.url({...params,report:reports[0].id}),disabled:false,title:'查看本次运行的报告及生成状态'};
    if(run.runtime.reports?.length)return {label:'查看报告',href:R.url(params),disabled:false,title:'查看本次运行已保存的报告'};
    if(run.runtime.run!=='SUCCEEDED'&&!allowDiagnostic)return null;
    const partial=caseId&&config.cases.length>1,source=R.source(config.runId),kind=partial?'diagnostic':R.recommendedKind(source),range=partial?[caseId]:config.cases.map(c=>c.id),issues=R.gate(source,kind,range);
    return {label:'生成'+R.kindName(kind),kind,href:R.url({...params,create:'1',kind,...(partial?{scope:caseId}:{})}),disabled:role==='viewer'||!!issues.length,title:role==='viewer'?'当前角色只有查阅权限':issues.length?issues.join('；'):kind==='result'?'可生成测试结果报告，本次不包含合格结论':'使用本次运行的固定配置、结果与复核记录生成报告'};
  }
  function button(run,role,caseId='',className='',allowDiagnostic=false){
    const action=resolve(run,role,caseId,allowDiagnostic);
    return action?`<button type="button" data-run-report="${P.esc(run.snapshot.runId)}" data-report-case="${P.esc(caseId)}" ${allowDiagnostic?'data-report-diagnostic':''} class="${P.esc(className)}" title="${P.esc(action.title)}" ${action.disabled?'disabled':''}>${action.label}</button>`:'';
  }
  return {resolve,button};
})();
