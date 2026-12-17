'use strict';
window.RegGaugeProjects = (() => {
  const KEY='reggauge-projects-v1', DEFAULT=window.RegGaugeLive?.projectId || window.RegGaugeDemoProjects?.DEFAULT || 'PRJ-DEMO-001', DEMO_SEED='six-projects-v1';
  const PAGE='home.html';
  const knowledgeLibraries=[{id:'eu-ai-act',name:'EU AI Act'},{id:'iso',name:'ISO'},{id:'ccc',name:'3C认证'},{id:'tuv',name:'TUV'},{id:'gdpr',name:'GDPR'},{id:'custom',name:'自定义'}];
  const knowledgeLibraryName=id=>knowledgeLibraries.find(item=>item.id===id)?.name||'未关联';
  // The current workbook belongs to EU AI Act; pending libraries have no source cases.
  const knowledgeLibraryCases=id=>id==='eu-ai-act'?(window.RegGaugeRegulations?.catalog||[]):[];
  const TASKS='workspace.html', MODELS='models.html', CASES='execution.html';
  function stabilizeProjectNavigation(){
    if(!document.head||!document.createElement||document.getElementById('projectNavigationStyle'))return;
    const workbench=document.querySelector('.global-nav [data-nav="工作台"]');
    if(workbench){
      const label=[...workbench.childNodes].find(node=>node.nodeType===3);
      if(label)label.nodeValue='工作台';
      else if (!workbench.querySelector('.title-nav-label')) workbench.append('工作台');
      workbench.setAttribute('aria-label','工作台');
    }
    const style=document.createElement('style');style.id='projectNavigationStyle';
    style.textContent=`
      .project-context,.execution-workspace .project-context{--project-nav-width:500px;box-sizing:border-box;min-height:54px;padding:8px 18px;gap:10px;grid-template-columns:minmax(0,1fr) var(--project-nav-width) minmax(0,1fr)}
      .workspace .project-context,.execution-workspace .project-context{margin:0 0 14px}
      .project-context nav,.execution-workspace .project-context>nav{inline-size:var(--project-nav-width);display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
      .project-context nav a,.execution-workspace .project-context nav a{box-sizing:border-box;min-width:0;height:36px;min-height:36px;padding:0 12px;line-height:1;white-space:nowrap;font-weight:500}
      .project-context nav a[aria-current=page]{font-weight:650}
      .configuration-scope{display:flex;align-items:center;justify-content:space-between;gap:20px;margin:-4px 0 20px;padding:14px 18px;border:1px solid #d8e4f3;border-left:3px solid #3478dc;border-radius:11px;background:#f7fbff}.configuration-scope-copy{min-width:0}.configuration-scope-label{display:block;color:#3773c8;font-size:11px;font-weight:650;margin-bottom:5px}.configuration-scope h2{font-size:14px;line-height:1.45}.configuration-scope p{margin-top:5px;color:#63758c;font-size:11px;line-height:1.7}.project-adaptation-scope{background:#f6faff}
      .models-page .workspace,.reports-page .workspace,.config-workspace{padding-top:4px}
      @media(min-width:821px){.app-header{position:sticky;top:0;z-index:50}.app-header .global-nav{position:absolute;left:50%;transform:translateX(-50%);margin:0;z-index:1}}
      @media(max-width:720px){.project-context,.execution-workspace .project-context{grid-template-columns:1fr}.project-context nav,.execution-workspace .project-context>nav{inline-size:100%;width:100%;grid-column:1/-1;grid-template-columns:repeat(3,minmax(0,1fr))}.project-context nav a{padding:0 8px}.configuration-scope{align-items:flex-start;flex-direction:column;gap:8px;margin-bottom:14px}}
    `;
    document.head.append(style);
  }
  stabilizeProjectNavigation();
  function clarifyConfigurationLayers(){
    if(!document.body?.classList.contains('models-page'))return;
    const adaptationStatus=document.querySelector('.model-status-strip');
    if(adaptationStatus){
      adaptationStatus.querySelectorAll('label').forEach(label=>{
        const text=label.textContent.trim();
        if(text==='适配状态')label.textContent='契约修订';
        if(text==='当前就绪性')label.textContent='契约验证状态';
      });
      const contextNote=document.querySelector('.model-context .context-note');
      if(contextNote&&contextNote.textContent!=='同一模型版本可保留多个契约修订')contextNote.textContent='同一模型版本可保留多个契约修订';
      if(!adaptationStatus.parentElement.querySelector('.project-adaptation-scope')){
        adaptationStatus.insertAdjacentHTML('afterend','<section class="configuration-scope project-adaptation-scope" role="note"><div class="configuration-scope-copy"><span class="configuration-scope-label">契约校验</span><h2>在这里完成模型契约校验</h2><p>登记模型调用、输入输出和运行资源；必要检查与样例预运行通过后，生成可用于项目配置的已验证契约修订。</p></div></section>');
      }
    }
    const casePage=document.querySelector('.case-config-page');
    if(!casePage)return;
    /* 用例页的保存提示由 models.js 根据入口来源生成，不能在这里重写。 */
  }
  function normalizeProjectTerminology(){
    /* Terms are declared by each screen. Do not mutate page text globally:
       “项目、项目配置、用例、运行” are different objects. */
    clarifyConfigurationLayers();
    new MutationObserver(()=>clarifyConfigurationLayers()).observe(document.documentElement,{subtree:true,childList:true});
  }
  normalizeProjectTerminology();
  clarifyConfigurationLayers();
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const demoProjects=()=>[
    {id:'PRJ-DEMO-001',name:'道路感知模型验证',owner:'测试负责人 A',organization:'示例实验室',description:'目标检测模型的准确性与鲁棒性离线验证。',members:['测试负责人 A','测试工程师 B'],createdAt:'2026-09-08T02:00:00.000Z'},
    {id:'PRJ-DEMO-002',name:'道路图像鲁棒性验证',owner:'测试工程师 B',organization:'示例实验室',description:'道路图像在噪声与亮度扰动下的鲁棒性验证。',members:['测试负责人 A','测试工程师 B'],createdAt:'2026-09-08T03:00:00.000Z'},
    {id:'PRJ-DEMO-003',name:'原始图像精度回归',owner:'测试负责人 A',organization:'模型评测组',description:'固定数据版本上的目标检测精度回归检查。',members:['测试负责人 A'],createdAt:'2026-09-08T04:00:00.000Z'},
    {id:'PRJ-DEMO-004',name:'补标数据联合验证',owner:'测试工程师 B',organization:'数据运营组',description:'补标后数据的输入就绪性与联合项目配置。',members:['测试负责人 A','测试工程师 B'],createdAt:'2026-09-08T05:00:00.000Z'},
    {id:'PRJ-DEMO-005',name:'夜间场景准确性验证',owner:'测试负责人 A',organization:'示例实验室',description:'夜间道路图像批次的定时准确性验证。',members:['测试负责人 A','测试工程师 B'],createdAt:'2026-09-08T06:00:00.000Z'},
    {id:'PRJ-DEMO-006',name:'噪声亮度重复性检查',owner:'测试工程师 B',organization:'模型评测组',description:'噪声与亮度扰动测试的暂停与恢复演示。',members:['测试负责人 A','测试工程师 B'],createdAt:'2026-09-08T07:00:00.000Z'}
  ];
  function upgradeDemoProjects(s){
    if(s.demoSeed===DEMO_SEED)return false;
    if(s.projects.length===1&&s.projects[0]?.id===DEFAULT){s.projects=demoProjects();s.demoSeed=DEMO_SEED;return true;}
    return false;
  }
  function read(){
    if(window.RegGaugeLive) return {schema:1,projects:RegGaugeLive.projects};
    const raw=localStorage.getItem(KEY);
    if(raw){const s=JSON.parse(raw);if(s.schema!==1||!Array.isArray(s.projects))throw Error('项目记录无法读取');if(upgradeDemoProjects(s))localStorage.setItem(KEY,JSON.stringify(s));return s;}
    const s=window.RegGaugeDemoProjects?.initial(KEY)||{schema:1,demoSeed:DEMO_SEED,projects:demoProjects()};
    localStorage.setItem(KEY,JSON.stringify(s));return s;
  }
  const get=id=>read().projects.find(p=>p.id===id), name=id=>get(id)?.name||'项目不可用';
  function save(fields,id){
    if(window.RegGaugeLive) { if(id) throw Error("服务器尚未开放编辑项目资料。"); return RegGaugeLive.createProject(fields); }
    const s=read();for(const k of ['name','owner','organization'])if(!fields[k]?.trim())throw Error('请填写名称、责任单位和负责人。');
    if(s.projects.some(p=>p.id!==id&&p.name===fields.name.trim()))throw Error('已有同名项目，请使用便于区分的名称。');
    let p=id?s.projects.find(p=>p.id===id):null;if(id&&!p)throw Error('项目不存在。');
    const knowledgeLibrary=fields.knowledgeLibrary??p?.knowledgeLibrary??'eu-ai-act';
    if(!knowledgeLibraries.some(item=>item.id===knowledgeLibrary))throw Error('请选择有效的关联知识库。');
    fields={...fields,knowledgeLibrary};
    if(!p){p={id:'PRJ-CFG-'+Date.now().toString(36).toUpperCase()+'-'+Math.random().toString(36).slice(2,6).toUpperCase(),createdAt:new Date().toISOString()};s.projects.unshift(p);}
    Object.assign(p,fields,{name:fields.name.trim(),organization:fields.organization.trim(),updatedAt:new Date().toISOString()});
    localStorage.setItem(KEY,JSON.stringify(s));return p;
  }
  function setCaseIds(id,ids,role='lead'){
    if(window.RegGaugeLive) return RegGaugeLive.savePlan(id,ids);
    if(role==='viewer')throw Error('当前角色只有查阅权限。');
    const project=get(id),catalog=window.RegGaugeRegulations?.catalog;
    if(!project||!Array.isArray(ids)||!catalog)throw Error('项目或用例目录不可用。');
    const unique=[...new Set(ids)];if(unique.some(id=>!catalog.some(c=>c.id===id)))throw Error('包含未知用例，请刷新用例目录后重试。');
    const removedCaseIds=(project.removedCaseIds||[]).filter(caseId=>!unique.includes(caseId));
    if(JSON.stringify(project.caseIds||[])===JSON.stringify(unique)&&JSON.stringify(project.removedCaseIds||[])===JSON.stringify(removedCaseIds)&&project.catalogVersion===window.RegGaugeRegulations.snapshotVersion)return project;
    return save({...project,caseIds:unique,removedCaseIds,catalogVersion:window.RegGaugeRegulations.snapshotVersion},id);
  }
  function removeCase(id,caseId,role='lead'){
    if(window.RegGaugeLive) return RegGaugeLive.savePlan(id,get(id).caseIds.filter(code=>code!==caseId));
    if(!['lead','engineer'].includes(role))throw Error('当前角色只有查阅权限。');
    const project=get(id),T=window.RegGaugeTasks,O=window.RegGaugeProjectOverview;
    if(!project||!T||!O)throw Error('项目或执行记录不可用，请刷新后重试。');
    const scope=O.scope(project,T.read().tasks);
    if(!scope.cases.some(c=>c.id===caseId))throw Error('该用例已不在当前项目中，请刷新列表。');
    if(scope.runs.some(r=>r.snapshot.cases.some(c=>c.id===caseId)&&!['SUCCEEDED','TERMINATED'].includes(r.runtime.run)))throw Error('该用例仍有运行未结束，请先结束运行后再删除。');
    return save({...project,caseIds:scope.cases.map(c=>c.id).filter(id=>id!==caseId),removedCaseIds:[...new Set([...(project.removedCaseIds||[]),caseId])]},id);
  }
  function remove(id){
    const s=read(),index=s.projects.findIndex(p=>p.id===id);
    if(index<0)throw Error('项目不存在。');
    const [project]=s.projects.splice(index,1);
    localStorage.setItem(KEY,JSON.stringify(s));
    return project;
  }
  function removeCascade(id){
    if(window.RegGaugeLive) throw Error('服务器尚未开放删除项目。');
    if(!get(id))throw Error('项目不存在。');
    const T=window.RegGaugeTasks,M=window.RegGaugeModels;
    const keys=[KEY,T.KEY,M.KEY,'reggauge-report-center-v1','reggauge-config-v1'];
    const original=new Map(keys.map(key=>[key,localStorage.getItem(key)]));
    const tasks=T.read(),models=M.read(),reports=JSON.parse(original.get('reggauge-report-center-v1')||'{"schema":1,"reports":[]}');
    const taskCount=tasks.tasks.filter(item=>item.draft.project===id).length;
    const modelCount=models.models.filter(item=>item.project===id).length;
    const projects=read();projects.projects=projects.projects.filter(item=>item.id!==id);
    tasks.tasks=tasks.tasks.filter(item=>item.draft.project!==id);
    models.models=models.models.filter(item=>item.project!==id);
    reports.reports=reports.reports.filter(item=>item.source?.config?.projectId!==id);
    const legacy=JSON.parse(original.get('reggauge-config-v1')||'null');
    try{
      localStorage.setItem(T.KEY,JSON.stringify(tasks));localStorage.setItem(M.KEY,JSON.stringify(models));
      if(original.get('reggauge-report-center-v1')!==null)localStorage.setItem('reggauge-report-center-v1',JSON.stringify(reports));
      if(legacy?.draft?.project===id)localStorage.removeItem('reggauge-config-v1');
      localStorage.setItem(KEY,JSON.stringify(projects));
    }catch(error){
      for(const [key,value] of original){try{if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value);}catch{}}
      throw Error('项目未能删除，请检查本机存储后重试。');
    }
    return {taskCount,modelCount};
  }
  // A single UI revision prevents cached documents from restoring the old title bar.
  // Keep the original path and snapshot fragment intact, including file:// links.
  function withUIVersion(target){
    const hashAt=target.indexOf('#'),hash=hashAt<0?'':target.slice(hashAt),page=hashAt<0?target:target.slice(0,hashAt);
    const queryAt=page.indexOf('?'),path=queryAt<0?page:page.slice(0,queryAt),query=new URLSearchParams(queryAt<0?'':page.slice(queryAt+1));
    query.set('ui',document.documentElement.dataset.uiVersion||'project-20261008-3');
    return path+'?'+query.toString()+hash;
  }
  const url=(file,params)=>withUIVersion(file+'?'+new URLSearchParams(params));
  const home=(role='lead')=>url(PAGE,{view:'home',role});
  const cards=(role='lead')=>hall(role);
  const tasks=(id=DEFAULT,role='lead')=>url(TASKS,{project:id,role});
  /* “项目用例” is a project-level list. A run is an immutable, explicitly
     selected snapshot and must never be guessed from browser storage. */
  const cases=(id=DEFAULT,role='lead')=>url('projects.html',{project:id,role,view:'cases'});
  const config=(id=DEFAULT,role='lead',taskId)=>{
    const currentTask=taskId;
    return currentTask
      ? url(window.RegGaugeTasks?.getTask(currentTask)?.draft.workflow==='catalog-testing-v1'?'testing.html':'configuration.html',{from:'tasks',task:currentTask,role})
      : url('projects.html',{project:id,role,view:'setup'});
  };
  const hall=(role='lead')=>url(TASKS,{view:'hall',role});
  const models=(id=DEFAULT,role='lead')=>url(MODELS,{view:'list',project:id,role});
  const center=(role='lead')=>url('reports.html',{role});
  const reports=(id=DEFAULT,role='lead')=>url('reports.html',{project:id,role});
  const knowledge=(role='lead')=>url('knowledge.html',{role});
  const system=(role='lead',tab='resources')=>url('system.html',{role,tab});
  function nav(id,section,role='lead',taskId){
    if(window.RegGaugeProjectSidebar)return RegGaugeProjectSidebar.render(id,section,role);
    const currentFile=decodeURIComponent(location.pathname.split('/').pop()||'');
    const contextualTask=taskId||new URLSearchParams(location.search).get('task');
    const activeSection=currentFile === 'configuration.html'||section==='models'?'config':section;
    const items=[
      ['config','项目信息',()=>config(id,role)],
      ['tasks','项目用例',()=>cases(id,role)],
      ['reports','项目报告',()=>reports(id,role)]
    ];
    return `<div class="project-context"><div><a class="project-back" data-project-go href="${esc(hall(role))}" aria-label="返回工作台" title="返回工作台"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 6l-6 6 6 6"/></svg></a><span>当前项目</span><strong>${esc(name(id))}</strong><a data-project-go href="${esc(cards(role,id))}">切换项目 ↗</a></div><nav aria-label="项目内导航">${items.map(([key,label,href])=>`<a data-project-go href="${esc(href())}" ${key===activeSection?'aria-current="page"':''}>${label}</a>`).join('')}</nav></div>`;
  }
  function selectGlobal(label){
    /* The caller defines whether a page is global or project-scoped. A project
       report passes “工作台”; the global report center passes “结果与报告”. */
    const activeLabel=label||'工作台';
    document.querySelectorAll('.global-nav [data-nav]').forEach(b=>{const yes=b.dataset.nav===activeLabel;b.classList.toggle('selected',yes);if(yes)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
  }
  document.addEventListener('click',event=>{
    const link=event.target.closest?.('a[href]');
    if(link&&!link.hasAttribute('download')&&!link.getAttribute('href').startsWith('#')){
      const target=new URL(link.href),root=new URL('.',document.baseURI);
      if(target.origin===root.origin&&target.pathname.startsWith(root.pathname)&&target.pathname.endsWith('.html'))link.href=withUIVersion(link.href);
    }
    const button=event.target.closest?.('.global-nav [data-nav]');
    if(!button||!['首页','工作台'].includes(button.dataset.nav))return;
    if(window.RegGaugeLive&&window.RegGaugeNavigate&&/\/(models|testing)\.html$/.test(location.pathname))return;
    const role=new URLSearchParams(location.search).get('role')||'lead';
    event.preventDefault();
    event.stopImmediatePropagation();
    location.href=button.dataset.nav==='首页'?home(role):hall(role);
  },true);
  return {KEY,DEFAULT,PAGE,knowledgeLibraries,knowledgeLibraryName,knowledgeLibraryCases,read,get,name,save,setCaseIds,removeCase,remove,removeCascade,esc,home,cards,tasks,cases,config,hall,models,reports,center,knowledge,system,nav,selectGlobal,withUIVersion};
})();
