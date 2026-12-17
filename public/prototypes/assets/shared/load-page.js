'use strict';
(async () => {
  const page = location.pathname.split('/').pop().replace(/\.html$/, '');
  const params = new URLSearchParams(location.search);
  const projectTasks = page === 'workspace' && params.has('project') && params.get('view') !== 'hall';
  const appRoute = '/' + (projectTasks ? 'tasks' : page);
  if (parent===window || !parent.regGaugeService) { location.replace(appRoute+location.search+location.hash); return; }
  const main=document.querySelector('main');
  const service=parent.regGaugeService;
  const prepared = service.nextDocument;
  delete service.nextDocument;
  // The previous document handed off its in-flight read. Leaving this document cancels it.
  window.addEventListener('pagehide',()=>prepared?.controller?.abort(),{once:true});
  const scripts = [...document.querySelectorAll('script[data-page-src]')]
    .map(ref => ref.dataset.pageSrc)
    .filter(path => !/shared\/(demo-projects|project-gallery-data)\.js/.test(path));
  const workbookPath = scripts.find(path => new URL(path, document.baseURI).pathname.endsWith('/09-knowledge/regulations-data.js'));
  const workbookURL = workbookPath && new URL(workbookPath, document.baseURI).href;

  function loadScript(source) {
    return new Promise((resolve,reject) => {
      const script = document.createElement('script');
      script.onload = resolve;
      script.onerror = () => reject(Error('页面资源加载失败。'));
      script.async = false;
      script.src = source;
      document.head.append(script);
    });
  }

  function readWorkbook() {
    const load = parent.loadRegulationsWorkbook || window.loadRegulationsWorkbook;
    return load ? load(workbookURL) : loadScript(workbookPath).then(() => window.RegGaugeRegulations);
  }

  // Fetch in parallel. The controllers below execute in dependency order.
  for (const path of scripts) {
    if (path === workbookPath) continue;
    const preload = document.createElement('link');
    preload.rel = 'preload';
    preload.as = 'script';
    preload.href = path;
    document.head.append(preload);
  }

  const accountLabel = document.getElementById('roleName');
  if (accountLabel) {
    const name = service.session.user.name;
    accountLabel.textContent = name;
    accountLabel.dataset.accountReady = 'true';
    new MutationObserver(() => {
      if (accountLabel.textContent !== name) accountLabel.textContent = name;
    }).observe(accountLabel, { childList:true });
  }

  const businessPages=new Set(['home','workspace','knowledge','reports','system','projects','history','models','testing','configuration','execution']);
  const unscoped=new Set(['home','workspace','knowledge','reports','system']);
  function documentType(target){
    return /^\/prototypes\/([^/]+)\.html$/.exec(target.pathname)?.[1];
  }
  function key(target,stripHash=false){
    const normalized=new URL(target);
    normalized.searchParams.delete('ui');
    normalized.searchParams.delete('role');
    if(documentType(normalized)==='workspace'&&!normalized.searchParams.has('project')&&normalized.searchParams.get('view')==='hall')normalized.searchParams.delete('view');
    if(documentType(normalized)==='home'&&normalized.searchParams.get('view')==='home')normalized.searchParams.delete('view');
    if(documentType(normalized)==='system'&&normalized.searchParams.get('tab')==='resources')normalized.searchParams.delete('tab');
    if(stripHash)normalized.hash='';
    normalized.searchParams.sort();
    return normalized.href;
  }
  let pending;
  function cancel(){
    if(!pending)return;
    pending.controller.abort();
    pending.control?.removeAttribute('aria-busy');
    pending=undefined;
    delete document.documentElement.dataset.navigationPending;
  }
  function canPrepare(target){
    const type=documentType(target),project=target.searchParams.get('project');
    return target.origin===location.origin&&businessPages.has(type)&&
      (project?project===window.RegGaugeLive?.projectId:unscoped.has(type));
  }
  async function navigate(href,control,beforeCommit){
    const target=new URL(href,location.href);
    const current=new URL(location.href);
    if(key(target)===key(current)){cancel();return;}
    if(pending?.target===key(target))return;
    cancel();
    service.nextDocument?.controller?.abort();
    delete service.nextDocument;
    const read=parent.loadBusinessData;
    if(!read||!parent.prepareBusinessData||!canPrepare(target)||key(target,true)===key(current,true)){
      beforeCommit?.();
      location.assign(target);
      return;
    }
    const request={target:key(target),control,controller:new AbortController()};
    pending=request;
    control?.setAttribute('aria-busy','true');
    document.documentElement.dataset.navigationPending='true';
    // Start data and document transfer together. Keep rejection handled during navigation.
    const promise=parent.prepareBusinessData(service,target.href,request.controller.signal);
    if(parent.regGaugeService!==service){cancel();return;}
    service.nextDocument={href:target.href,preparedAt:Date.now(),promise,controller:request.controller};
    // pagehide must not cancel a read that now belongs to the destination document.
    pending=undefined;
    control?.removeAttribute('aria-busy');
    delete document.documentElement.dataset.navigationPending;
    beforeCommit?.();
    location.assign(target);
  }
  window.RegGaugeNavigate=navigate;
  window.addEventListener('pagehide',cancel);
  window.addEventListener('popstate',cancel);
  document.addEventListener('input',cancel,true);
  document.addEventListener('change',cancel,true);

  const destinations=new Map([
    ['首页','home.html?view=home'],['工作台','workspace.html?view=hall'],['知识库','knowledge.html'],
    ['结果与报告','reports.html'],['系统管理','system.html?tab=resources'],
  ]);
  // Editors run their own leave guards before calling the shared navigation.
  const directHeader=['home','workspace','knowledge','reports','system','projects','history'].includes(page)||
    page==='models'&&params.get('view')==='list'&&!params.has('version');
  document.addEventListener('click',event=>{
    const button=event.target.closest?.('.global-nav button[data-nav]');
    const destination=directHeader&&destinations.get(button?.dataset.nav);
    if(!destination){if(!event.target.closest?.('a[href]'))cancel();return;}
    event.preventDefault();
    event.stopImmediatePropagation();
    const target=new URL(destination,location.href);
    target.searchParams.set('role',window.RegGaugeLive?.role||params.get('role')||'lead');
    void navigate(target,button);
  },true);
  const progress=document.createElement('div');
  progress.className='business-nav-progress';
  progress.setAttribute('role','status');
  progress.setAttribute('aria-label','正在打开页面');
  document.body.append(progress);

  function prepareLinks(){
    document.addEventListener('click',event=>{
      if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
      const link=event.target.closest?.('main a[href]');
      if(!link||link.target||link.hasAttribute('download')||link.onclick||link.getAttribute('href').startsWith('#'))return;
      const target=new URL(link.href);
      if(!canPrepare(target)||key(target,true)===key(new URL(location.href),true))return;
      event.preventDefault();
      void navigate(target,link);
    });
  }

  const accountToggle=document.querySelector('.header-user .title-user-toggle');
  if (accountToggle) {
    const menu=document.createElement('div');
    menu.id='accountToolsPanel';
    menu.className='account-menu';
    const logoutButton=document.createElement('button');
    logoutButton.type='button';
    logoutButton.className='account-menu__logout';
    const logoutIcon=document.createElement('span');
    logoutIcon.className='account-menu__icon';
    logoutIcon.setAttribute('aria-hidden','true');
    const logoutLabel=document.createElement('span');
    logoutLabel.textContent='退出登录';
    logoutButton.append(logoutIcon,logoutLabel);
    const logoutError=document.createElement('p');
    logoutError.className='account-menu__error';
    logoutError.setAttribute('role','alert');
    logoutError.hidden=true;
    menu.append(logoutButton,logoutError);
    accountToggle.setAttribute('aria-label','账号菜单');
    accountToggle.setAttribute('aria-controls',menu.id);
    function setAccountMenu(open) {
      menu.hidden=!open;
      accountToggle.setAttribute('aria-expanded',String(open));
    }
    setAccountMenu(false);
    accountToggle.after(menu);
    accountToggle.addEventListener('click',event=>{
      event.stopPropagation();
      setAccountMenu(menu.hidden);
      if(!menu.hidden)logoutButton.focus({preventScroll:true});
    });
    function closeAccountMenuFromOutside(event) {
      if(!menu.hidden&&!menu.contains(event.target)&&!accountToggle.contains(event.target))setAccountMenu(false);
    }
    document.addEventListener('click',closeAccountMenuFromOutside);
    document.addEventListener('focusin',closeAccountMenuFromOutside);
    document.addEventListener('keydown',event=>{
      if(menu.hidden||event.key!=='Escape')return;
      event.preventDefault();
      setAccountMenu(false);
      accountToggle.focus({preventScroll:true});
    });
    logoutButton.addEventListener('click', async event=>{
      event.stopPropagation();
      logoutButton.disabled=true;
      logoutError.hidden=true;
      logoutLabel.textContent='正在退出…';
      try {
        await service.logoutAccount();
        parent.location.replace('/login');
      } catch {
        logoutButton.disabled=false;
        logoutLabel.textContent='退出登录';
        logoutError.textContent='退出登录失败，请重试。';
        logoutError.hidden=false;
        if(!menu.hidden)logoutButton.focus({preventScroll:true});
      }
    });
  }
  main.setAttribute('aria-busy','true');
  const placeholder=document.createElement('section');
  placeholder.className='business-page-placeholder';
  placeholder.setAttribute('data-page-skeleton','');
  placeholder.setAttribute('aria-label','正在打开页面');
  placeholder.innerHTML='<div aria-hidden="true" class="business-skeleton-title"></div><div aria-hidden="true" class="business-skeleton-card"><i></i><i></i><i></i></div>';
  main.before(placeholder);
  function showMessage(title,text){
    placeholder.removeAttribute('data-page-skeleton');
    placeholder.className='business-page-placeholder business-page-message';
    placeholder.setAttribute('role','alert');
    placeholder.removeAttribute('aria-label');
    const heading=document.createElement('h2');
    const detail=document.createElement('p');
    heading.textContent=title;detail.textContent=text;
    placeholder.replaceChildren(heading,detail);
  }
  try {
    const handoff=prepared?.href===location.href&&(!prepared.preparedAt||Date.now()-prepared.preparedAt<8000)?prepared:null;
    if(prepared&&!handoff)prepared.controller?.abort();
    const snapshot=handoff?.promise?await handoff.promise:handoff;
    if(snapshot?.error)throw snapshot.error;
    // An already-open older host can load the current document after deployment.
    if(!parent.loadBusinessData&&!window.loadBusinessData)await import('./business-data.js?v=nav-speed-20261124-1');
    const readData=parent.loadBusinessData||window.loadBusinessData;
    const [data,workbook]=await Promise.all([
      snapshot?snapshot.data:readData(service,location.href),
      workbookURL?readWorkbook():null,
    ]);
    if (page === 'workspace' && !projectTasks) {
      // Activate the personal workspace after navigation commits.
      let currentSession = await service.request('/api/v1/auth/session');
      if (currentSession.activeProjectId && !currentSession.permissions.includes('project:create')) {
        await service.api.setProjectContext(null);
        currentSession = await service.request('/api/v1/auth/session');
      }
      if (!currentSession.authenticated || !currentSession.user) {
        parent.location.replace('/login');
        return;
      }
      data.session = currentSession;
      data.role = currentSession.permissions.includes('project:create') ? 'lead' : 'viewer';
    }
    if(data.scopedPage&&!data.projectId){
      showMessage('暂无项目','请从工作台选择或建立项目。');
      const workspace=document.createElement('a');
      workspace.href='/workspace';workspace.target='_parent';workspace.textContent='返回工作台';
      placeholder.append(workspace);
      return;
    }
    window.RegGaugeLive=data;
    const target=new URL(location.href);
    target.searchParams.set('role',data.role);
    if(target.href!==location.href)history.replaceState(null,'',target);
    document.querySelectorAll('.demo-tools,#demoTools,.demo-label').forEach(item=>item.hidden=true);
    if(workbook){
      const {catalog,...metadata}=workbook;
      const templates=new Map(catalog.map(item=>[item.id,item]));
      window.RegGaugeRegulations=structuredClone({...metadata,catalog:data.catalog.map(c=>{
        const details=templates.get(c.case_no);
        return {...details,id:c.case_no,name:c.name,template:details?.template||c.domain,
          modes:details?.modes||['dataset'],implementationStatus:c.implementation_status};
      })});
    }
    // Async=false preserves controller order while allowing the browser to fetch all scripts together.
    await Promise.all(scripts.filter(path=>path!==workbookPath).map(loadScript));
    prepareLinks();
    document.documentElement.dataset.businessReady='true';
    placeholder.remove();
  }catch(error){
    showMessage('页面暂时无法打开',error.message||String(error));
    const retry=document.createElement('button');
    retry.type='button';retry.textContent='重试';retry.onclick=()=>location.reload();
    placeholder.append(retry);
    if(error.status===401)parent.location.replace('/login');
  }finally{
    main.setAttribute('aria-busy','false');
  }
})();
