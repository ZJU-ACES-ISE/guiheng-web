'use strict';
(() => {
  const query = new URLSearchParams(location.search);
  if (query.has('case') || query.get('view') === 'cases') return;
  const P = RegGaugeProjects, D = window.RegGaugeRegulations, esc = P.esc;
  const $ = id => document.getElementById(id);
  const categories = [
    {id:'eu-ai-act', name:'EU AI Act', mark:'EU', description:'欧盟人工智能法案', kind:'法规', tone:'blue'},
    {id:'iso', name:'ISO', mark:'ISO', description:'国际标准', kind:'标准', tone:'slate'},
    {id:'ccc', name:'3C认证', mark:'CCC', description:'中国强制性产品认证', kind:'认证', tone:'slate'},
    {id:'tuv', name:'TUV', mark:'TÜV', description:'检测与认证资料', kind:'认证', tone:'slate'},
    {id:'gdpr', name:'GDPR', mark:'GDPR', description:'通用数据保护条例', kind:'法规', tone:'slate'},
    {id:'custom', name:'自定义', mark:'＋', description:'企业要求与自定义测试资料', kind:'自定义', tone:'slate'}
  ];
  let role = ['lead','engineer','viewer'].includes(query.get('role')) ? query.get('role') : 'lead';
  let category = query.get('regulation') || '', sheetIndex = Number(query.get('sheet')) === 1 ? 1 : 0;
  let search = '', filter = 'all', page = 1, expanded = false, scene = 'normal', epoch = 0;
  let opener = null;
  const tag = (text, tone='neutral') => `<span class="status-label ${tone}">${esc(text)}</span>`;
  const isEmpty = value => value === null || value === undefined || value === '';
  const value = cell => isEmpty(cell) ? '<span class="reg-blank">原表未填写</span>' : esc(String(cell));
  const sheet = () => D.sheets[sheetIndex];
  const filtered = () => sheet().rows.filter(row =>
    (!search || row.cells.some(cell => String(cell ?? '').toLocaleLowerCase().includes(search.toLocaleLowerCase()))) &&
    (filter === 'all' || row.cells[2] === filter));

  function syncUrl() {
    const params = new URLSearchParams();
    if (role !== 'lead') params.set('role', role);
    if (category) params.set('regulation', category);
    if (category === 'eu-ai-act' && sheetIndex) params.set('sheet', String(sheetIndex));
    history.pushState(null, '', location.pathname + (params.size ? '?' + params : ''));
  }
  function go(next, focus=true) {
    category = next; sheetIndex = 0; search = ''; filter = 'all'; page = 1; expanded = false;
    window.RegGaugeCaseCatalog?.reset();
    syncUrl(); render();
    if (focus) { $('main').focus({preventScroll:true}); window.scrollTo(0,0); }
  }
  function cards() {
    return `<h1 class="sr-only">知识库</h1>
      <section class="reg-grid" aria-label="法规与标准分类">${categories.map(c => `<button class="reg-card reg-${c.tone}" data-regulation="${c.id}">
        <span class="reg-card-top"><span class="reg-mark" aria-hidden="true">${c.mark}</span>${tag(c.id === 'eu-ai-act' ? '参数可查' : '待添加', c.id === 'eu-ai-act' ? 'blue' : 'neutral')}</span>
        <span class="reg-card-name">${c.name}</span><span class="reg-card-description">${c.description}</span>
        <span class="reg-card-bottom"><span>${c.id === 'eu-ai-act' && D ? `${D.sheets[0].rows.length} 条用例 · ${D.sheets[1].rows.length} 项覆盖汇总` : c.kind + '资料待添加'}</span><span class="reg-card-action">${c.id === 'eu-ai-act' ? '查看表格' : '查看分类'} <span aria-hidden="true">↗</span></span></span>
      </button>`).join('')}</section>`;
  }
  function pending() {
    const c = categories.find(c => c.id === category);
    return `<div class="reg-breadcrumb"><button class="ghost" data-reg-back>知识库</button><span>/</span><span>${esc(c?.name || '分类不存在')}</span></div>
      <section class="panel reg-pending"><span class="reg-mark" aria-hidden="true">${c?.mark || '?'}</span><h1>${esc(c?.name || '分类不存在')}</h1>${tag(c ? '待添加资料' : '未找到分类')}
      <p>${c ? '此分类暂未添加表格或测试资料。' : '当前分类链接无效，请返回知识库选择。'}</p><button data-reg-back>返回知识库</button></section>`;
  }
  function tableContent() {
    if (sheetIndex === 0 && window.RegGaugeCaseCatalog) return window.RegGaugeCaseCatalog.render();
    const s = sheet(), rows = filtered(), pages = Math.max(1, Math.ceil(rows.length / 10));
    page = Math.min(Math.max(1, page), pages);
    const filters = [...new Set(s.rows.map(row => row.cells[2]))];
    return `<section class="panel reg-sheet-panel">
      ${window.RegGaugeCaseCatalog.heading('summary')}
      <div class="reg-table-tools"><label class="reg-search-label"><span class="sr-only">搜索当前工作表</span><input type="search" id="regSearch" value="${esc(search)}" placeholder="${sheetIndex ? '搜索任务书要求、覆盖情况或待补充内容' : '搜索用例编号、名称或表格内容'}"></label>
      <label class="reg-domain-label"><span class="sr-only">${sheetIndex ? '原表结论' : '测试领域'}</span><select id="regFilter"><option value="all">${sheetIndex ? '全部结论（原表）' : '全部测试领域'}</option>${filters.map(f => `<option value="${esc(f)}" ${f === filter ? 'selected' : ''}>${esc(f)}</option>`).join('')}</select></label>
      <button id="regReset" class="ghost">重置</button><label class="reg-expand"><input type="checkbox" id="regExpand" ${expanded ? 'checked' : ''}>展开全部内容</label></div>
      <div class="reg-table-meta"><span role="status">${rows.length === s.rows.length ? `共 ${rows.length} 条` : `匹配 ${rows.length} / ${s.rows.length} 条`} · ${s.headers.length} 个原表字段</span><span>表格可左右滚动 · 查看全文可阅读完整记录</span></div>
      ${rows.length ? `<div class="reg-table-scroll" tabindex="0" role="region" aria-label="${esc(s.name)}，可横向滚动"><table class="reg-table ${sheetIndex ? 'reg-summary-table' : ''} ${expanded ? 'reg-expanded' : ''}"><caption class="sr-only">${esc(s.name)}，内容来自待完善的原表</caption><colgroup>${s.headers.map((h,i) => `<col class="reg-col-${i}">`).join('')}<col class="reg-col-action"></colgroup><thead><tr>${s.headers.map(h => `<th scope="col">${esc(h)}</th>`).join('')}<th scope="col">操作</th></tr></thead><tbody>${rows.slice((page-1)*10,page*10).map(row => `<tr data-reg-row="${row.sourceRow}">${row.cells.map((cell,i) => `<td><div class="reg-cell ${!sheetIndex && i === 0 ? 'reg-code' : ''} ${(!sheetIndex && i === 1) || (sheetIndex && i === 0) ? 'reg-cell-title' : ''}">${value(cell)}</div></td>`).join('')}<td><button class="ghost" data-reg-detail="${row.sourceRow}" aria-label="查看全文：${esc(row.cells[sheetIndex ? 0 : 1])}">查看全文</button></td></tr>`).join('')}</tbody></table></div>
      <div class="reg-pagination"><span>每页 10 条 · 按原表顺序展示</span><div><button id="regPrev" aria-label="上一页" ${page === 1 ? 'disabled' : ''}>‹</button><span>${page} / ${pages}</span><button id="regNext" aria-label="下一页" ${page === pages ? 'disabled' : ''}>›</button></div></div>` : '<div class="kb-empty"><h2>没有匹配的记录</h2><p>请调整关键词或筛选条件。</p><button data-reg-reset>清除筛选</button></div>'}
    </section>`;
  }
  function workbook() {
    if (!D?.sheets?.length) return '<section class="panel kb-empty" role="alert"><h1>表格加载失败</h1><p>未能读取表格数据，请重新加载。</p><button id="regReload">重新加载</button></section>';
    return `<h1 class="sr-only">EU AI Act 测试资料</h1>
      ${tableContent()}<p class="reg-source">来源：${esc(D.sourceName)} · 参数为执行前规划，示例值需按实际系统确认。</p>`;
  }
  function render() {
    P.selectGlobal('知识库');
    $('roleName').textContent = {lead:'测试负责人 A', engineer:'测试工程师 B', viewer:'只读查看者 C'}[role];
    $('roleAvatar').textContent = {lead:'A',engineer:'B',viewer:'C'}[role]; $('demoRole').value = role;
    $('main').setAttribute('aria-busy', String(scene === 'loading'));
    if (scene === 'loading') $('main').innerHTML = '<section class="panel kb-loading" role="status"><h1>正在加载知识库…</h1><div></div><div></div></section>';
    else if (scene === 'error') $('main').innerHTML = '<section class="panel kb-empty" role="alert"><h1>知识库加载失败</h1><p>暂时无法读取内容，请重试。</p><button id="regReload">重新加载</button></section>';
    else if (scene === 'empty') $('main').innerHTML = '<section class="panel kb-empty"><h1>暂无知识内容</h1><p>当前没有可展示的分类资料。</p><button id="regReload">刷新内容</button></section>';
    else $('main').innerHTML = !category ? cards() : category === 'eu-ai-act' ? workbook() : pending();
  }
  function mountDrawer() {
    document.body.insertAdjacentHTML('beforeend', `<dialog id="regRowDrawer" class="kb-drawer reg-row-drawer" aria-labelledby="regRowTitle"><header><div><p class="kb-eyebrow" id="regRowEyebrow"></p><h2 id="regRowTitle"></h2></div><button id="regRowClose" aria-label="关闭记录详情">×</button></header><div id="regRowBody" class="kb-drawer-body"></div><footer><span>待完善 · 原表内容只读</span><div><button id="regRowDone">关闭</button></div></footer></dialog>`);
    $('regRowDrawer').addEventListener('close', () => { if (opener?.isConnected) opener.focus({preventScroll:true}); });
  }
  function showRow(index, button) {
    const s = sheet(), row = s.rows.find(row => row.sourceRow === index);
    if (!row) return;
    opener = button;
    $('regRowEyebrow').textContent = `${s.name} · 原表第 ${row.sourceRow} 行`;
    $('regRowTitle').textContent = row.cells[sheetIndex ? 0 : 1];
    $('regRowBody').innerHTML = `<div class="reg-row-note">${tag('待完善','amber')}<span>以下内容与原表一致</span></div><dl class="reg-row-fields">${s.headers.map((h,i) => `<div><dt>${esc(h)}<small>${String.fromCharCode(65+i)}${row.sourceRow}</small></dt><dd>${value(row.cells[i])}</dd></div>`).join('')}</dl>`;
    $('regRowDrawer').showModal(); $('regRowBody').scrollTop = 0;
  }
  document.addEventListener('click', event => {
    const b = event.target.closest('button,a'); if (!b || b.disabled) return;
    if (b.dataset.regulation) { go(b.dataset.regulation); return; }
    if (b.hasAttribute('data-reg-back')) { go(''); return; }
    if (b.hasAttribute('data-reg-sheet')) {
      sheetIndex = Number(b.dataset.regSheet); search = ''; filter = 'all'; page = 1; expanded = false;
      syncUrl(); render(); document.querySelector(`[data-reg-sheet="${sheetIndex}"]`)?.focus({preventScroll:true}); return;
    }
    if (b.dataset.regDetail) { showRow(Number(b.dataset.regDetail), b); return; }
    if (b.id === 'regReset' || b.hasAttribute('data-reg-reset')) { search = ''; filter = 'all'; page = 1; render(); $('regSearch').focus({preventScroll:true}); return; }
    if (b.id === 'regPrev' || b.id === 'regNext') { page += b.id === 'regNext' ? 1 : -1; render(); $('regSearch').focus({preventScroll:true}); return; }
    if (b.id === 'regRowClose' || b.id === 'regRowDone') { $('regRowDrawer').close(); return; }
    if (b.id === 'regReload') { if (!D) location.reload(); else {scene = 'normal'; $('demoScene').value = 'normal'; render();} return; }
    if (b.hasAttribute('data-kb-info-close')) { $('kbInfoDialog').close(); return; }
    if (b.dataset.nav) {
      if (b.dataset.nav === '知识库') go('');
      else if (b.dataset.nav === '首页') location.href = P.cards(role);
      else if (b.dataset.nav === '工作台') location.href = P.hall(role);
      else if (b.dataset.nav === '结果与报告') location.href = P.center(role);
      else if (b.dataset.nav === '系统管理') location.href = P.system(role);
    }
  });
  function updateSearch(event) {
    if (event.target.id !== 'regSearch' || event.isComposing) return;
    const cursor = event.target.selectionStart;
    search = event.target.value; page = 1; render(); $('regSearch').focus({preventScroll:true});
    if (cursor !== null) $('regSearch').setSelectionRange(cursor, cursor);
  }
  document.addEventListener('input', updateSearch);
  document.addEventListener('compositionend', updateSearch);
  document.addEventListener('change', event => {
    const id = event.target.id;
    if (id === 'regFilter') { filter = event.target.value; page = 1; render(); $(id).focus({preventScroll:true}); }
    if (id === 'regExpand') { expanded = event.target.checked; render(); $(id).focus({preventScroll:true}); }
    if (id === 'demoRole') { role = event.target.value; syncUrl(); render(); }
    if (id === 'demoScene') { scene = event.target.value; const token = ++epoch; render(); if (scene === 'loading') setTimeout(() => {if (epoch === token) {scene = 'normal'; $('demoScene').value = 'normal'; render();}},900); }
  });
  window.addEventListener('popstate', () => {
    if ($('regRowDrawer').open) $('regRowDrawer').close();
    if ($('catDetail')?.open) $('catDetail').close();
    const params = new URLSearchParams(location.search); category = params.get('regulation') || ''; sheetIndex = params.get('sheet') === '1' ? 1 : 0;
    role = ['lead','engineer','viewer'].includes(params.get('role')) ? params.get('role') : 'lead';
    search = ''; filter = 'all'; page = 1; expanded = false; render();
  });
  document.addEventListener('catalog-render', () => { if (sheetIndex !== 0) { sheetIndex = 0; syncUrl(); } render(); });
  document.addEventListener('click', e => { if ($('demoTools').open && !$('demoTools').contains(e.target)) $('demoTools').open = false; });
  // Demo execution cases remain available for existing task and report references.
  $('kbRetireDemo').hidden = true; $('kbRestoreDemo').hidden = true;
  $('demoTools').querySelector('.prototype-bar p').innerHTML = `表格为只读资料，编辑和发布功能待制作。<br><a href="${esc(P.knowledge(role))}&amp;view=cases">查看项目流程演示用例 ↗</a>`;
  mountDrawer(); render();
})();
