'use strict';

window.RegGaugeConfigurationContext = (() => {
  function mount(kind) {
    const live = window.RegGaugeLive;
    if (!live) return false;
    const { projectId, role, draft, run } = live;
    const P = window.RegGaugeProjects;
    const esc = P.esc;
    const main = document.getElementById('main');
    const project = live.projects.find(item => item.id === projectId);
    const params = new URLSearchParams(location.search);
    const url = (page, values = {}) => P.withUIVersion(page + '.html?' + new URLSearchParams({project:projectId, role, ...values}));
    P.selectGlobal('工作台');
    if (!project || (run && run.projectId !== projectId) || (draft && draft.project !== projectId)) {
      main.innerHTML = '<section class="panel"><div class="panel-body"><h1>无法读取当前项目记录</h1><a href="workspace.html">返回工作台</a></div></section>';
      return true;
    }
    const config = run?.snapshot?.configuration || draft;
    const selected = config?.selected || run?.caseIds || [];
    const isDetection = config?.executionMode === 'dataset' && selected.length === 1 && selected[0] === 'TC-ACC-02' &&
      (run?.executionPurpose || config.executionPurpose) === 'engineering-validation';
    const isSuite = ['image-robustness','sensor-blackout-dataset','ood-generalization'].includes(run?.snapshot?.caseSuite?.kind) ||
      ['image-robustness','sensor-blackout-dataset'].includes(run?.resultSummary?.evaluationDomain);
    if ((kind === 'execution' && run && (isDetection || isSuite)) || (kind === 'configuration' && draft && isDetection)) {
      const keys = kind === 'execution' ? {run:run.runId, view:params.get('view') || 'run'} : {task:draft.draftId, step:params.get('step') || String(draft.step || 1)};
      location.replace(url('testing',keys));
      return true;
    }
    const tasks = live.tasks.filter(item => item.draft?.project === projectId);
    const records = tasks.flatMap(task => task.runs || []).filter(record => record.snapshot?.projectId === projectId &&
      (!draft || record.snapshot.taskId === draft.draftId));
    const link = (label, href, primary = false) => `<a class="button-link${primary?' primary':''}" href="${esc(href)}">${esc(label)}</a>`;
    const table = (columns, rows, empty) => rows.length ? `<div class="table-wrap"><table class="case-table"><thead><tr>${columns.map(col=>`<th scope="col">${esc(col)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>` : `<p class="config-callout">${esc(empty)}</p>`;
    const field = (label, value) => `<div class="form-field"><span>${esc(label)}</span><strong>${esc(value ?? '未登记')}</strong></div>`;
    const casesLink = link('项目用例',P.cases(projectId,role));
    const caseRows = live.plans.get(projectId)?.items || [];
    const codes = draft ? (draft.selected || []) : caseRows.map(item=>item.test_case.case_no);
    const modelChoices = live.options.filter(item => !draft || item.modelVersionId === draft.model);
    const selectedModels = new Set(modelChoices.filter(item => item.modelVersionId === (draft?.model || params.get('modelVersion'))).map(item=>item.modelVersionId));
    const draftRows = tasks.filter(task => task.draft.draftId).map(task=>`<tr><td>${esc(task.draft.name)}</td><td class="mono">${esc(task.id)}</td><td>${link('查看配置', url('configuration',{task:task.id}))}</td></tr>`);
    const runRows = records.map(record=>`<tr><td>${esc(record.snapshot.taskName)}</td><td class="mono">${esc(record.snapshot.runId)}</td><td>${esc(record.runtime.run)}</td><td>${link('查看运行',url('execution',{run:record.snapshot.runId}))}</td></tr>`);
    const nav = {'首页':P.home,'工作台':P.hall,'知识库':P.knowledge,'结果与报告':P.center,'系统管理':P.system};
    document.addEventListener('click',event=>{
      const control=event.target.closest('button[data-nav]');
      if (control && nav[control.dataset.nav]) window.RegGaugeNavigate(nav[control.dataset.nav](role),control);
    });
    if (kind === 'execution') {
      main.innerHTML = P.nav(projectId,'tasks',role) + `<section class="panel"><header class="panel-header"><div><h1>${run?'运行详情':'选择运行'}</h1><p>${esc(project.name)}</p></div>${casesLink}</header><div class="panel-body">${run ?
        `<div class="form-grid">${field('运行编号',run.runId)}${field('任务名称',run.configurationName)}${field('执行状态',run.status)}${field('运行快照',run.snapshotSha256)}</div>
           ${table(['指标','结果','单位'],(run.metrics || []).map(m=>`<tr><td>${esc(m.id)}</td><td>${esc(m.value ?? '暂无')}</td><td>${esc(m.unit ?? '')}</td></tr>`),'暂无运行指标。')}` :
        table(['任务名称','运行编号','执行状态','操作'],runRows,'当前项目还没有运行记录。')}</div></section>`;
      return true;
    }

    const steps = ['选择被测模型','契约校验','选择测试用例','配置用例条件','确认执行计划'];
    const hints = ['本项目的模型与已登记版本','核对模型和契约的可执行状态','查看已纳入项目的用例','查看配置草稿中的用例条件','核对已有配置与运行记录'];
    let step = Math.max(1,Math.min(5,Number.parseInt(params.get('step'),10) || 1));
    function choices(details) {
      const options = details ? modelChoices.filter(item=>selectedModels.has(item.modelVersionId)) : modelChoices;
      return table(details ? ['模型版本','契约修订','状态'] : ['选用','被测模型','版本','操作'], options.map(model=>
        details ? `<tr><td>${esc(model.name)} · ${esc(model.versionLabel)}</td><td class="mono">${esc(model.adapterVersionId || '待校验')}</td><td>${esc(model.modelStatus || '未登记')}</td></tr>` :
        `<tr><td><input type="checkbox" data-context-model="${esc(model.modelVersionId)}" aria-label="选择 ${esc(model.name)} ${esc(model.versionLabel)}" ${selectedModels.has(model.modelVersionId)?'checked':''} ${draft?'disabled':''}></td><td>${esc(model.name)}</td><td>${esc(model.versionLabel)}</td><td>${link('查看模型与契约',url('models',{version:model.modelVersionId}))}</td></tr>`),
        details ? '请在第一步选择要查看的被测模型。' : '当前配置范围内暂无已登记版本。');
    }
    const caseTable = () => table(['用例编号','用例名称','项目操作'], codes.map(code=>{
      const item=caseRows.find(row=>row.test_case.case_no===code)?.test_case || live.catalog.find(c=>c.case_no===code);
      return `<tr><td class="mono">${esc(code)}</td><td>${esc(item?.name || '未登记')}</td><td>${casesLink}</td></tr>`;
    }), '当前配置范围内暂无用例。');
    const drafts = () => table(['配置名称','草稿编号','操作'],draftRows,'当前项目暂无已保存配置。');
    function body(){
      if (step === 1) return `<div class="form-grid">${field('所属项目',project.name)}${field('配置名称',draft?.name || project.name)}</div><h3>项目模型版本</h3>${choices(false)}`;
      if (step === 2) return choices(true) + link('管理模型与契约',P.models(projectId,role));
      if (step === 3) return caseTable();
      if (step === 4 && draft) return table(['用例','条件'],codes.map(code=>
        `<tr><td>${esc(code)}</td><td><pre>${esc(JSON.stringify(draft.caseConfigs?.[code] || {},null,2))}</pre></td></tr>`),'此草稿暂无用例条件。');
      if (step === 4) return drafts();
      return `<div class="form-grid">${field('所属项目',project.name)}${field('关联用例',codes.length)}${field('历史运行',records.length)}</div><h3>已保存配置</h3>${drafts()}<h3>运行记录</h3>${table(['任务名称','运行编号','状态','操作'],runRows,'当前配置范围内暂无运行。')}`;
    }
    function render(){
      main.innerHTML = P.nav(projectId,'config',role) + `<div class="heading config-heading"><div><h1>项目配置</h1><span>${esc(project.name)}</span></div></div>
        <nav class="wizard-steps" aria-label="项目配置步骤">${steps.map((name,i)=>`<button class="wizard-step" data-context-step="${i+1}" ${step===i+1?'aria-current="step"':''}><span class="step-num">${String(i+1).padStart(2,'0')}</span><span><strong>${name}</strong><small>${hints[i]}</small></span></button>`).join('')}</nav>
        <div class="wizard-layout"><div class="wizard-primary"><section class="panel config-panel"><header class="panel-header"><div><div class="step-kicker">STEP ${String(step).padStart(2,'0')} / 05</div><h2 id="stepTitle" tabindex="-1">${steps[step-1]}</h2><p>${hints[step-1]}</p></div></header>
        <div class="panel-body">${body()}</div></section><div class="wizard-footer">${casesLink}<div class="actions"><button data-context-step="${step-1}" ${step===1?'disabled':''}>上一步</button>${step===5?link('前往项目用例',P.cases(projectId,role),true):`<button class="primary" data-context-step="${step+1}">下一步 →</button>`}</div></div></div>
        <aside class="wizard-aside"><section class="panel plan-aside"><header class="panel-header"><h2>本次执行计划</h2></header><div class="panel-body"><div class="plan-counts"><div><label>被测模型</label><strong id="contextModelCount">${selectedModels.size}<em>个</em></strong></div><div><label>关联用例</label><strong>${codes.length}<em>项</em></strong></div></div><p>配置保存、检查与执行请从对应项目用例进入。</p></div></section></aside></div>`;
    }
    main.addEventListener('change',event=>{
      const id=event.target.dataset.contextModel;
      if (!id || draft || !modelChoices.some(item=>item.modelVersionId===id)) return;
      if (event.target.checked) selectedModels.add(id); else selectedModels.delete(id);
      document.getElementById('contextModelCount').firstChild.nodeValue=String(selectedModels.size);
    });
    main.addEventListener('click',event=>{
      const control=event.target.closest('button[data-context-step]');
      if (!control || control.disabled) return;
      step=Number(control.dataset.contextStep);
      render();
      document.getElementById('stepTitle').focus();
    });
    render();
    return true;
  }
  return {mount};
})();
