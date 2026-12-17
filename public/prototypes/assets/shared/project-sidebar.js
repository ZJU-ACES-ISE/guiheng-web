'use strict';
/* Shared project navigation. Preferences never modify project or run records. */
window.RegGaugeProjectSidebar = (() => {
  const KEY='reggauge-project-sidebar-collapsed-v1';
  let preference;
  const readPreference=()=>{try{const value=localStorage.getItem(KEY);return value==='1'?true:value==='0'?false:undefined;}catch{return preference;}};
  const collapsed=()=>preference??readPreference()??matchMedia('(max-width:900px)').matches;
  const paths={
    project:'<path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><path d="M8 13h8m-8 4h5"/>',
    config:'<path d="M4 6h6m4 0h6M4 12h10m4 0h2M4 18h2m4 0h10"/><circle cx="12" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>',
    tasks:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="m7 8 1 1 2-2m3 1h4m-10 6 1 1 2-2m3 1h4"/>',
    reports:'<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z"/><path d="M14 3v6h6M8 17v-3m4 3v-5m4 5v-2"/>',
    back:'<path d="m10 6-6 6 6 6m-6-6h16"/>',
    collapse:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16m7-11-3 3 3 3"/>'
  };
  const icon=key=>`<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${paths[key]}</svg>`;
  function render(id,section,role='lead'){
    const P=window.RegGaugeProjects,esc=P.esc,closed=collapsed(),file=decodeURIComponent(location.pathname.split('/').pop()||'');
    const active=file === 'configuration.html'||section==='models'?'config':section;
    const items=[['config','项目信息',P.config(id,role)],['tasks','项目用例',P.cases(id,role)],['reports','项目报告',P.reports(id,role)]];
    return `<aside class="project-sidebar ${closed?'is-collapsed':''}" aria-label="${esc(P.name(id))} · 项目导航" data-project-sidebar="${esc(id)}"><div class="project-sidebar-top"><span class="project-sidebar-label">项目导航</span><button type="button" data-project-sidebar-toggle aria-expanded="${!closed}" aria-controls="projectSidebarBody" aria-label="${closed?'展开':'收起'}项目侧边栏" title="${closed?'展开':'收起'}项目侧边栏">${icon('collapse')}</button></div><div class="project-sidebar-body" id="projectSidebarBody"><div class="project-sidebar-identity"><div class="project-sidebar-project" title="当前项目：${esc(P.name(id))}">${icon('project')}<span class="project-sidebar-label">当前项目</span></div><strong class="project-sidebar-name" title="${esc(P.name(id))}">${esc(P.name(id))}</strong><small class="project-sidebar-id">${esc(id)}</small></div><nav class="project-sidebar-links" aria-label="项目内导航">${items.map(([key,label,href])=>`<a data-project-go data-project-section="${key}" href="${esc(href)}" title="${label}" aria-label="${label}" ${key===active?'aria-current="page"':''}>${icon(key)}<span class="project-sidebar-label">${label}</span></a>`).join('')}</nav></div><div class="project-sidebar-footer"><a data-project-go class="project-sidebar-back" href="${esc(P.hall(role))}" title="返回工作台" aria-label="返回工作台">${icon('back')}<span class="project-sidebar-label">返回工作台</span></a></div></aside>`;
  }
  function sync(){
    const body=document.body;if(!body)return;
    const sidebar=document.querySelector('.project-sidebar');
    body.classList.toggle('has-project-sidebar',!!sidebar);
    if(!sidebar){body.classList.remove('project-sidebar-collapsed');return;}
    const closed=collapsed();body.classList.toggle('project-sidebar-collapsed',closed);sidebar.classList.toggle('is-collapsed',closed);
    const button=sidebar.querySelector('[data-project-sidebar-toggle]');
    if(button){button.setAttribute('aria-expanded',String(!closed));button.setAttribute('aria-label',`${closed?'展开':'收起'}项目侧边栏`);button.title=`${closed?'展开':'收起'}项目侧边栏`;}
  }
  function toggle(force){
    preference=typeof force==='boolean'?force:!collapsed();
    try{localStorage.setItem(KEY,preference?'1':'0');}catch{/* Keep working if preference storage is unavailable. */}
    sync();
  }
  function mount(){
    sync();new MutationObserver(sync).observe(document.body,{childList:true,subtree:true});
    const header=document.querySelector('.app-header');
    if(header)new ResizeObserver(()=>{document.body.style.setProperty('--project-sidebar-top',(Math.ceil(header.getBoundingClientRect().height)+10)+'px');}).observe(header);
    document.addEventListener('click',e=>{if(e.target.closest('[data-project-sidebar-toggle]')){e.preventDefault();toggle();}});
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&matchMedia('(max-width:720px)').matches&&!collapsed()&&document.querySelector('.project-sidebar:focus-within')){toggle(true);document.querySelector('[data-project-sidebar-toggle]')?.focus();}});
    window.addEventListener('storage',e=>{if(e.key===KEY||e.key===null){preference=undefined;sync();}});
    matchMedia('(max-width:900px)').addEventListener('change',sync);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
  return {KEY,render};
})();
