'use strict';
(() => {
  const live=window.RegGaugeLive;
  const D=live ? {...RegGaugeSystemData, nodes:[], users:[], storages:[], adapters:[], logs:[]} : RegGaugeSystemData;
  const P=RegGaugeProjects, $=id=>document.getElementById(id), esc=P.esc;
  const tabs=[['resources','运行资源','server'],['users','用户与角色','users'],['integrations','存储与适配器','layers'],['audit','操作日志','file']];
  const params=new URLSearchParams(location.search);
  let role=D.roles.some(r=>r.id===params.get('role'))?params.get('role'):'admin';
  let tab=tabs.some(t=>t[0]===params.get('tab'))?params.get('tab'):'resources';
  let scene='normal',timer=null,opener=null,fatal='',views={};
  const defaults=()=>({search:'',state:'all',kind:'all',userRole:'all',userView:'users',integrationView:'storage',actor:'all',action:'all',outcome:'all',dateFrom:'',dateTo:'',project:'all',page:1,sort:'desc'});
  const icons={
    server:'<rect x="4" y="3" width="16" height="7" rx="2"/><rect x="4" y="14" width="16" height="7" rx="2"/><path d="M8 6.5h.01M8 17.5h.01M12 6.5h5M12 17.5h5"/>',
    cpu:'<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4m6-4v4M9 18v4m6-4v4M2 9h4m-4 6h4m12-6h4m-4 6h4"/>',
    layers:'<path d="m12 3 10 5-10 5L2 8Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
    users:'<circle cx="9" cy="7" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M17 4a3 3 0 0 1 0 6m1 4a5 5 0 0 1 3 5v2"/>',
    file:'<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8zM14 3v5h5M8 12h8m-8 4h8"/>',
    lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
    alert:'<path d="m12 3 10 18H2Z M12 9v5m0 3h.01"/>',
    storage:'<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0"/>',
    search:'<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>',
    refresh:'<path d="M20 8a8 8 0 1 0 0 8M20 3v5h-5"/>'
  };
  const icon=name=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${icons[name]||icons.file}</svg>`;
  const badge=(text,color='neutral')=>`<span class="status-label ${color}">${esc(text)}</span>`;
  const nodeState=s=>badge(s==='online'?'在线':'离线',s==='online'?'green':'amber');
  const storageState=s=>badge(s==='online'?'连接正常':'连接异常',s==='online'?'green':'red');
  const adapterState=s=>badge({enabled:'已启用',pending:'待接入',disabled:'已停用'}[s],{enabled:'green',pending:'amber',disabled:'neutral'}[s]);
  const resultText={success:'成功',failure:'失败',unknown:'待确认',denied:'已拒绝'};
  const resultBadge=s=>badge(resultText[s],{success:'green',failure:'red',unknown:'amber',denied:'neutral'}[s]);
  const roleInfo=id=>D.roles.find(r=>r.id===id);
  const businessRole=()=>['lead','engineer','viewer'].includes(role)?role:'viewer';
  const view=()=>views[tab]||(views[tab]=defaults());
  const contains=(items,query)=>items.join(' ').toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  const projectName=id=>id==='all'?'全部项目':P.get(id)?.name||id;
  function readView(){
    views={};
    try{
      const saved=JSON.parse(sessionStorage.getItem('reggauge-system-view-v1-'+role)||'{}');
      for(const [key] of tabs){
        const base=defaults(),source=saved[key]||{};
        for(const field of Object.keys(base))if(typeof source[field]===typeof base[field])base[field]=source[field];
        base.page=Math.max(1,Math.floor(base.page));views[key]=base;
      }
    }catch{views={};}
  }
  function remember(){try{sessionStorage.setItem('reggauge-system-view-v1-'+role,JSON.stringify(views));}catch{/* View preferences are optional. */}}
  function syncUrl(){const url=new URL(location.href);url.searchParams.set('tab',tab);url.searchParams.set('role',role);history.replaceState(null,'',url);}
  function announce(text){$('systemAnnouncement').textContent=text;}
  function selection(field,label,options,value){return `<label><span class="sr-only">${label}</span><select id="sys-${field}" data-filter="${field}">${options.map(([id,name])=>`<option value="${esc(id)}" ${id===value?'selected':''}>${esc(name)}</option>`).join('')}</select></label>`;}
  const search=(placeholder)=>`<label class="sys-search"><span class="sr-only">${placeholder}</span><input type="search" id="sys-search" data-filter="search" value="${esc(view().search)}" placeholder="${placeholder}"></label>`;
  const resetButton='<button class="ghost" data-reset>重置</button>';
  const refreshButton=`<button data-refresh>${icon('refresh')}刷新</button>`;
  function empty(title,note,kind='search',action='reset',label='清空筛选'){
    return `<section class="panel sys-empty"><span class="sys-empty-icon">${icon(kind)}</span><h2>${title}</h2><p>${note}</p><div class="sys-actions"><button ${action==='reset'?'data-reset':action==='resources'?'data-system-tab="resources"':'data-refresh'}>${label}</button></div></section>`;
  }
  function unavailable(){return empty('当前访问权限已失效','内容已停止展示，请确认授权后重新加载。','lock','refresh','重新检查');}
  function render(){
    P.selectGlobal('系统管理');
    if(!live){$('roleName').textContent=roleInfo(role).user;$('roleAvatar').textContent=roleInfo(role).avatar;}
    $('demoRole').value=role;$('demoScene').value=scene;
    $('systemTabs').innerHTML=tabs.map(([id,title,glyph])=>`<button data-system-tab="${id}" ${tab===id?'aria-current="page"':''}>${icon(glyph)}${title}</button>`).join('');
    $('systemContent').setAttribute('aria-busy',String(scene==='loading'));
    try{
      P.read();
      if(scene==='denied')$('systemContent').innerHTML=unavailable();
      else if(scene==='loading')$('systemContent').innerHTML='<section class="panel sys-empty sys-loading" role="status"><span class="sys-empty-icon">'+icon('refresh')+'</span><h2>正在加载</h2><p>读取系统摘要与详情…</p><div class="sys-skeleton"></div><div class="sys-skeleton"></div><div class="sys-skeleton"></div></section>';
      else if(scene==='error'||fatal)$('systemContent').innerHTML=empty('系统摘要加载失败',esc(fatal||'暂时无法读取当前内容，请重新加载。已有项目和配置保持不变。'),'alert','refresh','重新加载');
      else if(scene==='empty')$('systemContent').innerHTML=empty('暂无'+tabs.find(t=>t[0]===tab)[1]+'记录','当前范围内尚未登记内容。可联系平台管理员确认后刷新。','file','refresh','刷新内容');
      else $('systemContent').innerHTML=({resources,users,integrations,audit})[tab]();
    }catch(e){fatal='项目记录无法读取，请检查本机演示数据后重试。';$('systemContent').innerHTML=empty('系统摘要加载失败',fatal,'alert','refresh','重新加载');}
    remember();syncUrl();
  }
  function stat(title,value,note,glyph,attention=false){return `<div class="sys-stat ${attention?'attention':''}"><div><label>${title}</label><strong>${value}</strong><small>${note}</small></div><span class="sys-stat-icon">${icon(glyph)}</span></div>`;}
  function meter(title,value,total,kind=''){
    return `<div class="sys-meter"><div><span>${title} <small>／ ${total}</small></span><strong>${value===null?'未知':value+'%'}</strong></div><div class="sys-meter-track ${value===null?'unknown':kind}" ${value===null?'aria-label="当前采集不可用"':`role="meter" aria-label="${title}使用率" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${value}"`}><span style="width:${value??0}%"></span></div></div>`;
  }
  function nodeCard(n){return `<article class="panel sys-node" data-node="${n.id}">
    <div class="sys-node-head"><span class="sys-node-icon">${icon(n.kind==='GPU'?'cpu':'server')}</span><div><h2>${esc(n.name)}</h2><small class="mono">${n.host}</small></div>${nodeState(n.state)}</div>
    <div class="sys-meters">${meter('CPU',n.cpu,n.cpuCores+' 核')}${meter('内存',n.memory,n.memoryTotal+' GB','memory')}</div>
    <dl class="sys-node-facts"><div><dt>GPU 占用</dt><dd>${n.gpuUsed===null?'未知':n.gpuTotal?n.gpuUsed+' <small>/ '+n.gpuTotal+' 张</small>':'无 GPU'}</dd></div><div><dt>执行槽位</dt><dd>${n.slotsUsed===null?'未知':n.slotsUsed+' <small>/ '+n.slotsTotal+' 个</small>'}</dd></div></dl>
    <div class="sys-tags">${n.capabilities.map(c=>`<span>${esc(c)}</span>`).join('')}</div>
    ${n.state==='offline'?'<div class="sys-offline-note">心跳中断 · 当前负载未知</div>':''}
    <div class="sys-node-foot"><span>最近心跳 · 样例<time>${n.heartbeat.slice(11)}</time></span><button class="ghost" data-detail="node:${n.id}">查看详情 ↗</button></div></article>`;}
  function unavailableList(title){
    return `<section class="panel sys-empty"><span class="sys-empty-icon">${icon('file')}</span><h2>${esc(title)}</h2><p>当前页面尚未接入此项数据。</p></section>`;
  }
  function resources(){
    const v=view(),online=D.nodes.filter(n=>n.state==='online'),slots=online.reduce((s,n)=>s+n.slotsTotal-n.slotsUsed,0),gpu=online.reduce((s,n)=>s+n.gpuTotal,0),available=online.reduce((s,n)=>s+n.gpuTotal-n.gpuUsed,0);
    const rows=D.nodes.filter(n=>(v.state==='all'||n.state===v.state)&&(v.kind==='all'||n.kind===v.kind)&&contains([n.name,n.id,n.host,...n.capabilities],v.search));
    return `<section class="sys-overview" aria-label="运行资源摘要">
      ${stat('在线节点',live?'—':online.length+'<em>/ '+D.nodes.length+'</em>',live?'节点状态':'节点状态样例','server')}
      ${stat('可用 GPU',live?'—':available+'<em>/ '+gpu+' 张</em>','仅统计在线节点','cpu')}
      ${stat('空闲执行槽位',live?'—':slots+'<em>个</em>','实际调度还需核验项目需求','layers')}
      ${stat('需要关注',live?'—':D.nodes.filter(n=>n.state!=='online').length+D.storages.filter(s=>s.state!=='online').length+'<em>项</em>','节点离线 / 存储连接异常','alert',true)}
    </section>
    <div class="sys-toolbar">${search('搜索节点名称、编号或能力')}${selection('state','节点状态',[['all','全部状态'],['online','在线'],['offline','离线']],v.state)}${selection('kind','节点类型',[['all','全部节点类型'],['GPU','GPU 节点'],['CPU','CPU 节点']],v.kind)}${resetButton}<span class="sys-count" role="status">${live?'暂无节点数据':rows.length+' 个匹配节点'}</span>${refreshButton}</div>
    ${live?unavailableList('暂无运行节点数据'):rows.length?`<div class="sys-node-grid">${rows.map(nodeCard).join('')}</div>`:empty('没有匹配的节点','调整名称、状态或节点类型后重试。')}
    ${live?`<div class="sys-bottom"><section class="panel"><h2>资源与执行能力</h2><p>暂无容量数据</p></section><section class="panel"><h2>关注项</h2><p>暂无监测数据</p></section></div>`:`    <div class="sys-bottom"><section class="panel"><div class="sys-section-title"><h2>资源与执行能力</h2><small>可用容量按在线节点统计</small></div><div class="sys-table-wrap" tabindex="0" aria-label="资源能力列表，可横向滚动"><table class="sys-table sys-capacity-table"><thead><tr><th scope="col">执行类型</th><th scope="col">资源状态</th><th scope="col">能力说明</th></tr></thead><tbody>
    <tr><td><strong>容器离线推理</strong><small>CPU / GPU</small></td><td>${badge('可用','green')}</td><td>图像输入与标准化输出<small>项目启动前重新检查资源与模型适配</small></td></tr>
    <tr><td><strong>指标与结果封存</strong><small>CPU</small></td><td>${badge('可用','green')}</td><td>指标计算、结果快照与报告材料</td></tr>
    <tr><td><strong>CARLA 开环仿真</strong><small>能力占位</small></td><td>${badge('待接入','amber')}</td><td>当前未登记可用仿真环境<small>不计入可调度容量</small></td></tr></tbody></table></div></section>
    <section class="panel"><div class="sys-section-title"><h2>关注项</h2>${badge('2 项','amber')}</div><div class="sys-alert-list">
      <div class="sys-alert"><div><strong>备用推理节点离线</strong>${badge('资源','amber')}</div><p>心跳中断，CPU、内存和 GPU 当前占用未知。</p><button class="ghost" data-detail="node:NODE-DEMO-03">查看节点详情 ↗</button></div>
      <div class="sys-alert"><div><strong>历史归档库连接异常</strong>${badge('存储','red')}</div><p>当前无法读取归档内容，建议核查连接与授权。</p><button class="ghost" data-detail="storage:STORAGE-DEMO-03">查看存储详情 ↗</button></div>
    </div></section></div>`}`;
  }
  function users(){
    const v=view(),matrix=v.userView==='roles';
    const rows=D.users.filter(u=>(v.userRole==='all'||u.role===v.userRole)&&contains([u.name,u.id,u.organization,roleInfo(u.role).name],v.search));
    return `<div class="sys-compact-summary"><p><strong>${live?'用户与角色':D.users.length+' 个用户 · '+D.roles.length+' 类角色'}</strong>${live?'':'　示例实验室'}</p><p>用户、角色与授权摘要</p></div>
    <section class="panel sys-panel"><nav class="sys-subtabs" aria-label="用户与权限视图"><button data-user-view="users" aria-pressed="${!matrix}">用户列表<span class="sys-inline-count">${D.users.length}</span></button><button data-user-view="roles" aria-pressed="${matrix}">角色权限矩阵</button></nav>
    ${matrix&&live?unavailableList('暂无角色权限矩阵数据'):matrix?`<div class="sys-roles-grid">${D.roles.map(r=>`<article class="sys-role"><h3>${r.name}</h3><p>${r.note}</p></article>`).join('')}</div><div class="sys-table-wrap" tabindex="0" aria-label="角色权限矩阵，可横向滚动"><table class="sys-table sys-permission-table"><thead><tr><th scope="col">操作</th>${D.roles.map(r=>`<th scope="col" ${r.id===role?'class="current-role"':''}>${r.name}</th>`).join('')}</tr></thead><tbody>${D.permissions.map(p=>`<tr><th scope="row">${p[0]}</th>${p.slice(1).map((x,i)=>`<td ${D.roles[i].id===role?'class="current-role"':''}>${x}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="sys-permission-note">用户与角色、操作日志对所有角色开放查询；账号、角色与项目授权仍只读。实际业务权限还需同时满足角色、项目范围与专项授权。</p>`:
    `<div class="sys-toolbar">${search('搜索姓名、用户编号或组织')}${selection('userRole','用户角色',[['all','全部角色'],...D.roles.map(r=>[r.id,r.name])],v.userRole)}${resetButton}<span class="sys-count" role="status">${rows.length} 个匹配用户</span>${refreshButton}</div>
    ${rows.length?`<div class="sys-table-wrap" tabindex="0" aria-label="用户列表，可横向滚动"><table class="sys-table sys-users-table"><thead><tr><th scope="col">用户</th><th scope="col">角色 / 组织</th><th scope="col">授权范围</th><th scope="col">账号状态</th><th scope="col">最近登录 · 示例</th><th scope="col">操作</th></tr></thead><tbody>${rows.map(u=>`<tr data-user="${u.id}"><td><div class="sys-person"><span class="avatar">${roleInfo(u.role).avatar}</span><div><strong>${esc(u.name)}</strong><small class="mono">${u.id}</small></div></div></td><td>${roleInfo(u.role).name}<small>${u.organization}</small></td><td>${u.role==='admin'?'全部项目 · 管理范围':u.projects.map(projectName).map(esc).join('、')}<small>${u.role==='admin'?'业务角色另行授权':'按所授业务权限查阅'}</small></td><td>${badge('正常','green')}</td><td>${u.login}</td><td><button class="ghost" data-detail="user:${u.id}">查看授权 ↗</button></td></tr>`).join('')}</tbody></table></div>`:live?unavailableList('暂无用户数据'):empty('没有匹配的用户','调整姓名、用户编号或角色筛选后重试。')}`}</section>`;
  }
  function integrations(){
    const v=view(),storage=v.integrationView==='storage';
    const rows=(storage?D.storages:D.adapters).filter(x=>(v.state==='all'||x.state===v.state)&&contains([x.name,x.id,x.alias||x.type,x.version||''],v.search));
    return `<section class="panel sys-panel"><nav class="sys-subtabs" aria-label="系统集成类别"><button data-integration-view="storage" aria-pressed="${storage}">受控存储<span class="sys-inline-count">${D.storages.length}</span></button><button data-integration-view="adapters" aria-pressed="${!storage}">平台适配器<span class="sys-inline-count">${D.adapters.length}</span></button></nav>
      <div class="sys-toolbar">${search(storage?'搜索存储名称、别名或编号':'搜索适配器名称、类别或版本')}${selection('state',storage?'连接状态':'适配器状态',storage?[['all','全部连接状态'],['online','连接正常'],['error','连接异常']]:[['all','全部状态'],['enabled','已启用'],['pending','待接入'],['disabled','已停用']],v.state)}${resetButton}<span class="sys-count" role="status">${rows.length} 项匹配记录</span>${refreshButton}</div>
      ${rows.length?`<div class="sys-table-wrap" tabindex="0" aria-label="${storage?'受控存储':'平台适配器'}列表，可横向滚动"><table class="sys-table"><thead><tr>${(storage?['存储源','类型 / 用途','可用性','容量使用 · 示例','项目范围','操作']:['平台适配器','类型','版本','状态','适用范围','操作']).map(t=>`<th scope="col">${t}</th>`).join('')}</tr></thead><tbody>${rows.map(x=>storage?`<tr data-storage="${x.id}"><td><strong>${x.name}</strong><small class="mono">${x.alias}</small></td><td>${x.kind}<small>${x.purpose}</small></td><td>${storageState(x.state)}<small>检查于 ${x.checked.slice(11)}</small></td><td>${x.used===null?'未知':x.used+' / '+x.total+' TB'}<small>${x.used===null?'当前连接不可用':'登记容量 '+x.total+' TB'}</small></td><td>${x.projects.map(projectName).map(esc).join('、')}</td><td><button class="ghost" data-detail="storage:${x.id}">查看详情 ↗</button></td></tr>`:`<tr data-adapter="${x.id}"><td><strong>${x.name}</strong><small>${x.capability}</small></td><td>${x.type}</td><td class="mono">${x.version}</td><td>${adapterState(x.state)}</td><td>${x.scope}</td><td><button class="ghost" data-detail="adapter:${x.id}">查看版本 ↗</button></td></tr>`).join('')}</tbody></table></div>`:live?unavailableList(storage?'暂无受控存储数据':'暂无平台适配器数据'):empty('没有匹配的记录','调整关键词或状态筛选后重试。')}
      <p class="sys-permission-note">${storage?'存储仅显示已登记别名与授权范围，不展示连接密钥或主机路径。':'平台适配器是执行插件；模型契约修订是某个模型版本的输入输出等配置，两者分别管理。'}</p></section>`;
  }
  function dateError(){return view().dateFrom&&view().dateTo&&view().dateFrom>view().dateTo?'开始日期不能晚于结束日期。':'';}
  function auditRows(){
    const v=view();if(dateError())return [];
    return D.logs.filter(l=>(v.actor==='all'||l.actor===v.actor)&&(v.action==='all'||l.action===v.action)&&(v.outcome==='all'||l.result===v.outcome)&&(v.project==='all'||l.project===v.project)&&(!v.dateFrom||l.at.slice(0,10)>=v.dateFrom)&&(!v.dateTo||l.at.slice(0,10)<=v.dateTo)&&contains([l.id,l.action,l.object,l.objectId,l.request,roleInfo(l.actor).user],v.search)).sort((a,b)=>v.sort==='asc'?a.at.localeCompare(b.at):b.at.localeCompare(a.at));
  }
  function audit(){
    const v=view(),rows=auditRows(),pages=Math.max(1,Math.ceil(rows.length/6));v.page=Math.min(pages,Math.max(1,v.page));
    const dateInput=(field,label)=>`<span class="sr-only">${label}</span><input aria-label="${label}" id="sys-${field}" type="date" data-filter="${field}" value="${esc(v[field])}" aria-describedby="sys-date-error" ${dateError()?'aria-invalid="true"':''}>`;
    return `<div class="sys-compact-summary"><p><strong>${live?'操作日志':'操作日志已向所有角色开放'}</strong>　支持筛选、查看记录与导出当前结果</p><p>${live?'当前页面尚未接入审计记录。':'演示记录只读留存'}</p></div><section class="panel sys-panel"><div class="sys-toolbar sys-log-filter">${search('搜索对象、日志或请求编号')}${selection('actor','操作人',[['all','全部操作人'],...(live?[]:D.roles.map(r=>[r.id,r.user]))],v.actor)}${selection('action','操作类型',[['all','全部操作类型'],...[...new Set(D.logs.map(l=>l.action))].map(x=>[x,x])],v.action)}${selection('outcome','操作结果',[['all','全部结果'],...Object.entries(resultText)],v.outcome)}${resetButton}<button id="exportAudit" ${dateError()||!rows.length?'disabled':''}>导出筛选结果</button>${refreshButton}</div>
      <div class="sys-toolbar sys-log-filter"><label class="sys-date-range">日期 ${dateInput('dateFrom','开始日期')}<span aria-hidden="true">—</span>${dateInput('dateTo','结束日期')}</label>${selection('project','日志项目范围',[['all','全部项目'],...[...new Set(D.logs.map(l=>l.project))].map(id=>[id,projectName(id)])],v.project)}${selection('sort','时间排序',[['desc','时间从新到旧'],['asc','时间从旧到新']],v.sort)}<span class="sys-count" role="status">${rows.length} 条匹配${live?'':' · 示例审计记录'}</span></div>
      <p class="sys-error-line" id="sys-date-error" role="alert">${dateError()}</p>
      ${rows.length?`<div class="sys-table-wrap" tabindex="0" aria-label="操作日志列表，可横向滚动"><table class="sys-table sys-log-table"><thead><tr>${['操作时间','操作人','操作类型','操作对象','结果','操作'].map(x=>`<th scope="col">${x}</th>`).join('')}</tr></thead><tbody>${rows.slice((v.page-1)*6,v.page*6).map(l=>`<tr data-log="${l.id}"><td><time>${l.at}</time><small class="mono">${l.id}</small></td><td>${roleInfo(l.actor).user}<small>${roleInfo(l.actor).name}</small></td><td>${l.action}</td><td class="sys-log-object"><strong>${l.object}</strong><small class="mono">${l.objectId}</small></td><td>${resultBadge(l.result)}</td><td><button class="ghost" data-detail="log:${l.id}">查看记录 ↗</button></td></tr>`).join('')}</tbody></table></div>`:live&&!dateError()?unavailableList('暂无操作日志数据'):empty(dateError()?'请调整查询日期':'没有匹配的日志',dateError()||'试试扩大日期范围，或清除操作人和结果筛选。')}
      <div class="sys-pagination"><span>每页 6 条 · 日志只读留存</span><div><button id="auditPrev" aria-label="上一页" ${v.page===1?'disabled':''}>‹</button><span>${v.page} / ${pages}</span><button id="auditNext" aria-label="下一页" ${v.page===pages?'disabled':''}>›</button></div></div></section>`;
  }
  function facts(title,entries){return `<section class="sys-detail-block"><h3>${title}</h3><dl class="sys-detail-list">${entries.map(([name,value])=>`<dt>${esc(name)}</dt><dd>${esc(value)}</dd>`).join('')}</dl></section>`;}
  function detail(key){
    if(scene!=='normal'||fatal)return;
    const [type,id]=key.split(':');
    const item=({node:D.nodes,user:D.users,storage:D.storages,adapter:D.adapters,log:D.logs}[type]||[]).find(x=>x.id===id);if(!item)return;
    opener=document.activeElement;let body='',title=item.name||item.object,hint='';
    if(type==='node'){
      hint='运行资源 / '+item.id;body=`<div class="sys-detail-status">${nodeState(item.state)}<p>${item.reason}</p></div>`+facts('资源配置',[['节点标识',item.host],['CPU',item.cpuCores+' 核'],['内存',item.memoryTotal+' GB'],['GPU',item.gpuModel],['执行槽位',item.slotsUsed===null?'当前未知 / 登记 '+item.slotsTotal+' 个':item.slotsUsed+' / '+item.slotsTotal+' 个占用']])+facts('执行环境',[['执行代理',item.agent],['运行环境',item.runtime],['支持能力',item.capabilities.join('、')],['项目范围',item.projects.map(projectName).join('、')]])+facts('最近采集',[['样例心跳时间',item.heartbeat],['CPU 使用率',item.cpu===null?'未知':item.cpu+'%'],['内存使用率',item.memory===null?'未知':item.memory+'%'],['检查结果',item.check]])+'<p class="sys-detail-note">资源状态为采集样例。节点在线与检查通过不代表模型指标达标；实际调度前仍需校验资源需求。</p>';
    }else if(type==='user'){
      const r=roleInfo(item.role);hint='用户授权 / '+item.id;body=`<div class="sys-detail-status">${badge('账号正常','green')}<p>${r.note}</p></div>`+facts('账号信息',[['姓名',item.name],['组织',item.organization],['认证方式',item.auth],['最近登录',item.login+'（示例）']])+facts('角色与范围',[['已分配角色',r.name],['项目范围',item.role==='admin'?'全部项目（管理范围）':item.projects.map(projectName).join('、')],['业务执行',D.permissions[1][D.roles.findIndex(x=>x.id===item.role)+1]],['最终复核',D.permissions[3][D.roles.findIndex(x=>x.id===item.role)+1]],['下载权限','需分别授予报告与原始证据下载权限']])+'<p class="sys-detail-note">此处展示账号与授权摘要。变更角色、停用账号及项目授权操作在后续管理原型中制作。</p>';
    }else if(type==='storage'){
      hint='受控存储 / '+item.id;body=`<div class="sys-detail-status">${storageState(item.state)}<p>${item.detail}</p></div>`+facts('存储摘要',[['登记名称',item.name],['存储别名',item.alias],['存储类型',item.kind],['用途',item.purpose],['登记容量',item.total+' TB'],['已用容量',item.used===null?'未知':item.used+' TB（示例）']])+facts('访问与检查',[['访问方式',item.access],['项目范围',item.projects.map(projectName).join('、')],['最近检查',item.checked+'（示例）'],['连接凭据','不展示'],['保留期限','待数据策略确认']])+'<p class="sys-detail-note">查看存储摘要不授予原始对象访问权限，项目仅能引用已授权的输入版本。</p>';
    }else if(type==='adapter'){
      hint='平台适配器 / '+item.id;body=`<div class="sys-detail-status">${adapterState(item.state)}<p>${item.note}</p></div>`+facts('版本与能力',[['适配器名称',item.name],['类别',item.type],['登记版本',item.version],['能力',item.capability],['适用范围',item.scope],['新项目引用',item.state==='enabled'?'按项目兼容性与授权检查':item.state==='disabled'?'禁止新引用，保留历史查看':'尚不可用']])+'<p class="sys-detail-note">平台插件与模型适配配置分别留存版本。启用状态表示登记能力，不代表实际服务已在此原型中运行。</p>';
    }else if(type==='log'){
      title='操作记录';hint='审计日志 / '+item.id;body=`<div class="sys-detail-status">${resultBadge(item.result)}<p>${item.reason}</p></div>`+facts('操作信息',[['日志编号',item.id],['时间',item.at],['操作人',roleInfo(item.actor).user],['角色',roleInfo(item.actor).name],['操作类型',item.action],['关联项目',projectName(item.project)]])+facts('对象与请求',[['操作对象',item.object],['对象编号',item.objectId],['请求编号',item.request]])+`<section class="sys-detail-block"><h3>状态记录</h3><div class="sys-detail-beforeafter"><div><small>操作前</small><strong>${esc(item.before)}</strong></div><div><small>操作后 / 回执状态</small><strong>${esc(item.after)}</strong></div></div></section><p class="sys-detail-note">这是独立的审计演示样例，用于展示字段与追溯方式，不是当前项目的实际审计记录。记录不可在此修改或删除。</p>`;
    }
    $('systemDrawerTitle').textContent=title;$('systemDrawerHint').textContent=hint;$('systemDrawerBody').innerHTML=body;$('systemDrawer').showModal();$('systemDrawerTitle').focus({preventScroll:true});
  }
  function closeDrawer(){if($('systemDrawer').open)$('systemDrawer').close();}
  function navigate(next){
    closeDrawer();clearTimeout(timer);scene='normal';fatal='';tab=next;render();document.querySelector(`[data-system-tab="${tab}"]`)?.focus({preventScroll:true});announce('已切换到'+tabs.find(t=>t[0]===tab)[1]);
  }
  function refresh(){
    closeDrawer();clearTimeout(timer);fatal='';
    if(live){render();announce('当前页面尚未接入此项数据。');return;}
    scene='loading';render();announce('正在重新加载');
    timer=setTimeout(()=>{scene='normal';render();announce('已重新加载演示数据，采集时间保持原样。');document.querySelector('[data-refresh]')?.focus({preventScroll:true});},700);
  }
  function exportAudit(){
    if(tab!=='audit'||scene!=='normal'||fatal||dateError())return;
    const rows=auditRows();if(!rows.length)return;
    const cell=v=>'"'+String(v).replace(/^[=+@-]/,"'$&").replace(/"/g,'""')+'"';
    const values=[['日志编号','操作时间','操作人','角色','操作类型','操作对象','对象编号','结果','项目','请求编号','说明','数据来源'],...rows.map(l=>[l.id,l.at,roleInfo(l.actor).user,roleInfo(l.actor).name,l.action,l.object,l.objectId,resultText[l.result],projectName(l.project),l.request,l.reason,'独立演示样例'])];
    const blob=new Blob(['\uFEFF'+values.map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='系统操作日志-筛选结果-演示.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);announce('已导出 '+rows.length+' 条筛选后的演示日志。');
  }
  document.addEventListener('click',event=>{
    const b=event.target.closest('button,a');if(!b||b.disabled)return;
    if(b.hasAttribute('data-drawer-close')){closeDrawer();return;}
    if(b.dataset.nav){
      if(b.dataset.nav==='系统管理'){navigate('resources');return;}
      const routes={'首页':P.cards,'工作台':P.hall,'知识库':P.knowledge,'结果与报告':P.center};if(routes[b.dataset.nav])location.href=routes[b.dataset.nav](businessRole());return;
    }
    if(b.dataset.systemTab){navigate(b.dataset.systemTab);return;}
    if(b.dataset.detail){detail(b.dataset.detail);return;}
    if(b.hasAttribute('data-refresh')){refresh();return;}
    if(b.hasAttribute('data-reset')){const v=view(),sub={userView:v.userView,integrationView:v.integrationView};views[tab]={...defaults(),...sub};render();document.querySelector('#sys-search')?.focus({preventScroll:true});announce('筛选已重置');return;}
    if(b.dataset.userView){view().userView=b.dataset.userView;render();document.querySelector(`[data-user-view="${view().userView}"]`)?.focus({preventScroll:true});return;}
    if(b.dataset.integrationView){view().integrationView=b.dataset.integrationView;view().search='';view().state='all';render();document.querySelector(`[data-integration-view="${view().integrationView}"]`)?.focus({preventScroll:true});return;}
    if(b.id==='auditPrev'||b.id==='auditNext'){view().page+=b.id==='auditPrev'?-1:1;render();$('systemContent').scrollIntoView({block:'start',behavior:'instant'});document.querySelector('[data-log] button')?.focus({preventScroll:true});}
    if(b.id==='exportAudit')exportAudit();
  });
  function filter(event){
    const el=event.target,key=el.dataset.filter;if(!key||event.isComposing)return;
    if(!(key in defaults()))return;const caret=el.type==='search'?el.selectionStart:null;
    view()[key]=el.value;view().page=1;render();const next=$('sys-'+key);next?.focus({preventScroll:true});if(caret!==null)next?.setSelectionRange(caret,caret);
  }
  document.addEventListener('input',event=>{if(event.target.type==='search')filter(event);});
  document.addEventListener('compositionend',filter);
  document.addEventListener('change',event=>{
    if(event.target.dataset.filter&&event.target.type!=='search'){filter(event);return;}
    if(event.target.id==='demoRole'){closeDrawer();clearTimeout(timer);role=event.target.value;scene='normal';fatal='';readView();render();announce('当前演示角色：'+roleInfo(role).user);}
    if(event.target.id==='demoScene'){closeDrawer();clearTimeout(timer);scene=event.target.value;fatal='';render();if(scene==='loading')timer=setTimeout(()=>{scene='normal';render();announce('演示内容已加载');},900);}
  });
  $('systemDrawer').addEventListener('close',()=>{if(opener?.isConnected)opener.focus({preventScroll:true});});
  document.addEventListener('click',event=>{if($('demoTools').open&&!$('demoTools').contains(event.target))$('demoTools').open=false;});
  window.addEventListener('pageshow',event=>{if(event.persisted){closeDrawer();render();}});
  readView();render();
})();
