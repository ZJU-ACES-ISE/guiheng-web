'use strict';

window.RegGaugeCaseSimulation = (() => {
  const statuses = {
    submission_pending: '正在提交',
    submission_uncertain: '正在确认提交结果',
    queued: '等待执行',
    running: '仿真执行中',
    cancelling: '正在取消并清理资源',
    succeeded: '仿真执行完成',
    failed: '仿真执行失败',
    cancelled: '已取消',
  };
  const collections = {
    pending: '等待结果',
    retry_pending: '正在收集指标与视频',
    ready: '指标与视频已收齐',
    no_video: '结果已保存，暂无视频',
  };
  const modeNames = { baseline: '基线', perturb: '扰动', compare: '对比' };
  const modeOptions = { baseline: '无扰动基线', perturb: '相机黑屏扰动', compare: '基线与黑屏对比（依次执行）' };
  // Metrics shared by every run; the delta column only shows what the simulation side summarised (perturb − baseline).
  const runMetrics = [
    ['路线完成率', 'route_completion_percent', '%', ' 个百分点'], ['驾驶分数', 'driving_score', '', ''],
    ['惩罚系数', 'infraction_penalty', '', ''], ['碰撞次数', 'collisions', '', ''],
    ['仿真时长', 'simulation_duration_seconds', ' 秒', ' 秒'], ['脚本运行时长', 'wall_clock_duration_seconds', ' 秒', ' 秒'],
  ];
  const metricValue = (metrics, key) => key === 'collisions' && typeof metrics?.collisions === 'object' ? metrics.collisions?.total : metrics?.[key];
  // Saved baseline jobs from before compare support may only carry result.metrics.
  const runsOf = record => {
    const runs = record?.result?.runs;
    if (runs && typeof runs === 'object' && Object.keys(runs).length) return runs;
    const metrics = record?.result?.metrics;
    return metrics && (record.mode === 'baseline' || record.mode === 'perturb') ? { [record.mode]: metrics } : {};
  };
  const dateFormat = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short', timeStyle: 'medium' });
  const date = value => value && Number.isFinite(Date.parse(value)) ? dateFormat.format(new Date(value)) : '—';
  const previewStates = {
    waiting: '等待仿真画面', vehicle: '车辆就位中', live: '实时', stale: '画面暂停更新',
    offline: '预览服务离线', disabled: '未开启实时预览', ended: '实时画面已结束', unavailable: '暂无实时画面',
  };
  const phaseNames = { baseline: '基线轮', perturb: '扰动轮' };
  const unitNames = { baseline: '干净基准', perturb: '相机黑屏扰动' };
  const stages = ['场景与输入准备', '基准与扰动生成', '模型推理', '指标计算', '判定与结果标记', '结果封存'];
  const channelNames = { composite: '合成画面', observer: '外部视角', front: '模型前视输入' };
  const statusLabel = job => statuses[job.status] || job.status;
  const collectionLabel = job => collections[job.collectionStatus] || job.collectionStatus;


  const caseCode='TC-SEN-01', sceneId='brake_camera_blackout';
  const url=(project,simulationJob,view='run')=>RegGaugeProjects.withUIVersion('testing.html?'+
    new URLSearchParams({project,case:caseCode,simulationJob,view}));
  const historyUrl=project=>RegGaugeProjects.withUIVersion('history.html?'+
    new URLSearchParams({project,case:caseCode,mode:'simulation'}));
  const snapshotKey=(live,id)=>'guiheng.simulation.snapshot.'+JSON.stringify([live.session.user.id,live.projectId,id]);
  function saveSnapshot(live,job,d){
    // Browser-local context only. The service receives the scenario and mode.
    const scene=d.simulation;
    try{
      localStorage.setItem(snapshotKey(live,job.jobId),JSON.stringify({
        name:d.name,model:d.modelName,map:scene.map,weather:scene.weather,duration:scene.duration,
        sensorHz:scene.sensorHz,seed:d.seed,repeat:d.repeat,metrics:d.caseConfigs?.[caseCode]?.selectedMetrics
      }));
    }catch{ /* The server job remains available without the local draft. */ }
  }
  const text=(node,value)=>{if(node.textContent!==value)node.textContent=value;};
  const number=(value,unit='')=>Number.isFinite(value)?String(value)+unit:null;
  function historyPage(live){
    const {api,projectId,role}=live,P=RegGaugeProjects,esc=P.esc,main=document.getElementById('main');
    const compared=new Map();
    let history,historyRead,comparisonRead;
    P.selectGlobal('工作台');
    main.innerHTML=P.nav(projectId,'tasks',role)+`<section class="panel flow-main-panel history-panel">
      <a href="${esc(P.cases(projectId,role))}">← 返回项目用例</a>
      <h1>相机黑屏故障测试 · 仿真历史</h1>
          <p id="carlaHistoryState" role="status">正在读取仿真历史…</p>
          <div class="flow-toolbar">
            <label>本页运行状态 <select id="carlaHistoryFilter"><option value="">全部状态</option>
              ${Object.entries(statuses).map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}
            </select></label>
            <span id="carlaSelection">已选 0 / 2 次</span>
            <button type="button" id="carlaCompare" class="primary" disabled>结果对比</button>
            <button type="button" id="carlaClear" disabled>清除选择</button>
            <button type="button" id="carlaRefresh">刷新历史</button>
          </div>
          <div id="carlaHistoryTable" class="flow-table-scroll" role="region" aria-label="仿真历史记录" tabindex="0" hidden>
            <table class="flow-table"><thead><tr><th scope="col">选择</th><th scope="col">运行 / 来源</th><th scope="col">状态</th><th scope="col">证据收集</th><th scope="col">提交时间</th><th scope="col">操作</th></tr></thead><tbody id="carlaHistoryRows"></tbody></table>
          </div><p id="carlaFilterEmpty" hidden>本页暂无符合条件的运行。</p>
          <div id="carlaPagination" class="flow-toolbar" hidden><span id="carlaPage"></span>
            <button type="button" id="carlaPrev">上一页</button><button type="button" id="carlaNext">下一页</button>
          </div><div id="carlaComparison" aria-live="polite"></div>
    </section>`;
    const $=id=>main.querySelector('#carla'+id);
    function clearComparison() {
      comparisonRead?.abort();
      $('Comparison').replaceChildren();
    }

    async function showComparison() {
      clearComparison();
      const controller = new AbortController();
      comparisonRead = controller;
      const ids = [...compared.keys()];
      if (ids.length !== 2) return;
      text($('Comparison'), '正在读取两次运行的结果…');
      try {
        const [a, b] = await Promise.all(ids.map(id => api.carlaResult(id, controller.signal)));
        if (controller.signal.aborted) return;
        if ([a, b].some((item, index) => item.projectId !== projectId || item.jobId !== ids[index])) throw Error('运行与当前选择不一致。');
        const same = a.caseId === b.caseId && a.mode === b.mode;
        const [left, right] = [runsOf(a), runsOf(b)];
        // A compare job contributes one row group per run; runs are only subtracted against the same run of the other job.
        const groups = ['baseline', 'perturb'].filter(run => left[run] || right[run]);
        const rows = [['路线完成率', 'route_completion_percent', '%', ' 个百分点'], ['驾驶分数', 'driving_score', '', ''], ['碰撞次数', 'collisions', '', ''], ['仿真时长', 'simulation_duration_seconds', ' 秒', ' 秒']];
        $('Comparison').innerHTML = `<h2>结果对比</h2><p>A：${esc(a.jobId)}（${esc(modeOptions[a.mode] || a.mode)}）<br>B：${esc(b.jobId)}（${esc(modeOptions[b.mode] || b.mode)}）</p>
          <div class="flow-table-scroll"><table class="flow-table"><thead><tr><th>指标</th><th>A 结果</th><th>B 结果</th><th>差值（B − A）</th></tr></thead>
          <tbody>${groups.flatMap(run => rows.map(([label, key, unit, deltaUnit]) => {
            const x = metricValue(left[run], key), y = metricValue(right[run], key);
            const delta = same && Number.isFinite(x) && Number.isFinite(y) ? Number((y-x).toFixed(4)) + deltaUnit : '—';
            return `<tr><th scope="row">${label}${groups.length > 1 ? ' · ' + modeNames[run] : ''}</th><td>${esc(number(x, unit) ?? '暂无')}</td><td>${esc(number(y, unit) ?? '暂无')}</td><td>${esc(delta)}</td></tr>`;
          })).join('') || '<tr><td colspan="4">两次运行均未保存指标。</td></tr>'}</tbody></table></div>`;
        $('Comparison').scrollIntoView({block:'nearest'});
      } catch (error) {
        if (!controller.signal.aborted) text($('Comparison'), error.message || '运行结果暂不可用。');
      }
    }

    function renderHistory() {
      if (!history) return;
      const { items, page, pageSize, total } = history;
      const filtered = items.filter(item => !$('HistoryFilter').value || item.status === $('HistoryFilter').value);
      $('HistoryTable').hidden = !filtered.length;
      $('FilterEmpty').hidden = !items.length || !!filtered.length;
      text($('Selection'), `已选 ${compared.size} / 2 次`);
      $('Compare').disabled = compared.size !== 2;
      $('Clear').disabled = !compared.size;
      $('Pagination').hidden = total <= pageSize;
      $('HistoryRows').innerHTML = filtered.map(item => `
        <tr data-carla-row="${esc(item.jobId)}">
          <td><input type="checkbox" data-carla-compare="${esc(item.jobId)}" aria-label="选择运行 ${esc(item.jobId)}" ${compared.has(item.jobId) ? 'checked' : ''} ${item.status !== 'succeeded' || (compared.size >= 2 && !compared.has(item.jobId)) ? 'disabled' : ''}></td>
          <td><strong>${esc(item.jobId)}</strong><small>CARLA · ${esc(modeOptions[item.mode] || item.mode)}</small></td>
          <td data-carla-status>${esc(statusLabel(item))}</td>
          <td data-carla-collection>${esc(collectionLabel(item))}</td>
          <td>${esc(date(item.createdAt))}</td><td><button type="button" class="flow-link" data-carla-job="${esc(item.jobId)}">
            查看任务
          </button>${Object.keys(RegGaugeCarlaArchivePreview.clipsForJob(item,projectId)).length ? `<button type="button" class="flow-link" data-carla-replay="${esc(item.jobId)}">查看回放</button>` : ''}</td>
        </tr>`).join('');
      text($('HistoryState'), total ? `本页有 ${items.length} 次相机黑屏仿真` : '暂无仿真历史');
      text($('Page'), `第 ${page} 页`);
      $('Prev').disabled = page === 1;
      $('Next').disabled = page * pageSize >= total;
    }

    async function readHistory(page = 1) {
      historyRead?.abort();
      const controller = new AbortController();
      historyRead = controller;
      $('Refresh').disabled=true;
      try {
        const response = await api.carlaJobs(projectId, page, controller.signal);
        if (controller.signal.aborted) return;
        history={...response,items:response.items.filter(item=>item.caseId===sceneId&&item.projectId===projectId)};
        renderHistory();
      }catch(error){
        if(!controller.signal.aborted)text($('HistoryState'),error.message||'无法读取运行记录');
      }finally{if(historyRead===controller)$('Refresh').disabled=false;}
    }
    main.addEventListener('change', event => {
      if (event.target.id === 'carlaHistoryFilter') renderHistory();
      const id = event.target.dataset.carlaCompare;
      if (!id) return;
      clearComparison();
      if (event.target.checked) compared.set(id, true);
      else compared.delete(id);
      renderHistory();
      main.querySelector('[data-carla-compare="' + CSS.escape(id) + '"]')?.focus({preventScroll:true});
    });

    main.addEventListener('click',event=>{
      const button=event.target.closest('button');
      if(!button||button.disabled)return;
      if(button.id==='carlaRefresh')void readHistory(history?.page||1);
      if(button.id==='carlaCompare')void showComparison();
      if(button.id==='carlaClear'){compared.clear();clearComparison();renderHistory();}
      if(button.id==='carlaPrev')void readHistory(history.page-1);
      if(button.id==='carlaNext')void readHistory(history.page+1);
      const id=button.dataset.carlaReplay||button.dataset.carlaJob;
      if(id)location.assign(url(projectId,id,button.dataset.carlaReplay?'diagnosis':'run'));
    });
    window.addEventListener('pagehide',()=>{historyRead?.abort();comparisonRead?.abort();});
    window.addEventListener('pageshow',event=>{if(event.persisted)void readHistory(history?.page||1);});
    void readHistory();
  }

  function show(live,selectedId,initialView){
    const {api,projectId,role,request}=live,P=RegGaugeProjects,esc=P.esc;
    const main=document.getElementById('main'),canEdit=role!=='viewer';
    let job=null,result=null,action='',jobRead,poll,suspended=false,replayMode='',paused=false;
    let requestedView=initialView==='diagnosis'?'replay':initialView==='results'?'results':'process';
    const label='相机黑屏故障测试 · 仿真测试';
    const viewLabels={replay:'场景回放',process:'执行过程',results:'结果概览'};
    document.title=label;
    P.selectGlobal('工作台');
    document.body.classList.add('execution-detail-page','execution-workspace-page','simulation-monitor-page');
    const setup=P.withUIVersion('testing.html?'+new URLSearchParams({project:projectId,case:caseCode,view:'robustness',mode:'simulation'}));
    main.innerHTML=`<div class="flow-execution-toolbar" role="group" aria-label="执行页面导航与操作">
      <div class="execution-heading"><a class="flow-back-button" href="${esc(P.cases(projectId,role))}">← 返回项目用例</a>
        <div class="execution-title"><div class="execution-title-line"><h1>${label}</h1><span class="flow-pill blue" id="carlaStatus" role="status">正在读取运行记录</span></div>
        <div class="execution-meta"><span>${esc(P.name(projectId))}</span><span>TC-SEN-01</span><span>${esc(selectedId)}</span><span id="carlaModeLabel"></span></div></div></div>
      <div class="flow-header-actions"><a class="button-link" href="${esc(historyUrl(projectId))}">历史运行 / 结果对比</a>
      <button id="caseConfig">查看配置快照</button>${canEdit?`<a class="button-link" href="${esc(setup)}">修改配置</a>`:''}</div></div>
      <dialog id="caseSnapshot" class="dialog flow-dialog"><header><h2>配置快照</h2><button type="button" aria-label="关闭" id="caseClose">×</button></header>
        <div class="dialog-body"><h3>仿真任务</h3><dl class="flow-confirm-facts" id="carlaJobFacts"></dl><div id="carlaDraft"></div></div></dialog>
      <dialog id="carlaStageDialog" class="dialog flow-dialog" aria-labelledby="carlaStageTitle">
        <header><h2 id="carlaStageTitle"></h2><button type="button" aria-label="关闭" id="carlaStageClose">×</button></header>
        <div class="dialog-body"><dl class="flow-confirm-facts" id="carlaStageFacts"></dl></div>
      </dialog>
      <div class="case-simulation">
      <p id="carlaNotice" class="carla-notice" role="alert" hidden></p>
      <p id="carlaReadError" class="carla-notice" role="alert" hidden></p>
      <nav class="flow-run-tabs workspace-tabs" role="tablist" aria-label="测试详情视图">
        ${Object.entries(viewLabels).map(([id,title])=>`<button type="button" role="tab" id="carlaTab-${id}" data-carla-view="${id}" aria-controls="executionPanel">${title}${id==='process'?'<span class="workspace-tab-dot" id="carlaDot" aria-label="运行未结束"></span>':''}</button>`).join('')}
      </nav>
      <section id="executionPanel" role="tabpanel" tabindex="-1">
        <section class="panel workspace-process" id="carlaProcess">
          <div class="workspace-process-heading"><div><h2 id="carlaHeading">正在读取测试</h2><p id="carlaLiveMeta" role="status"></p></div>
          <div class="workspace-controls"><button id="carlaRefresh">刷新状态</button>${canEdit?'<button id="carlaCancel" hidden>终止运行</button>':''}
            <button type="button" id="carlaOverview" data-carla-view-action="results" hidden>查看结果概览 →</button>
          </div></div>
          <section class="execution-preview" id="carlaLivePanel" aria-label="场景预览">
            <div class="ep-heading"><div><h3>场景预览</h3><span class="ep-demo-badge" id="carlaLiveState">等待实时画面</span></div>
              <div class="ep-tools"><button id="carlaPause" disabled>暂停画面</button></div></div>
            <div class="ep-grid"><div class="ep-preview-column"><div class="case-cameras">
              <div id="carlaCamera-composite"><div class="ep-stage">
                <img id="carlaLive-composite" alt="俯视与前视合成画面" hidden>
                <div class="ep-empty" id="carlaLiveNote-composite">正在连接画面…</div></div>
                <div class="ep-caption"><strong>俯视与前视合成画面</strong>
                <span id="carlaFlag-composite" class="flow-pill" hidden></span>
                ${canEdit?'<button type="button" id="carlaCapture" data-carla-shot="composite" disabled>截取当前画面</button>':''}</div></div>
            </div><p class="ep-note" id="carlaShotStatus" role="status"></p></div>
            <aside class="ep-observer"><div class="ep-unit-heading"><strong id="carlaPhase">跟随当前执行</strong></div>
              <p class="ep-note">相机黑屏故障测试</p>
              <div class="ep-count"><span>当前仿真帧</span><strong id="carlaFrame">—</strong></div>
              <dl id="carlaTelemetry" class="ep-stats"></dl>
              <p class="ep-view-help">暂停画面仅停止预览。黑屏注入期间，外部视角仍可观察车辆。</p>
            </aside></div>
          </section>
          <div class="workspace-process-grid" id="carlaProgress" hidden>
            <aside class="workspace-phase-list"><h3>执行阶段</h3>
              <ol class="workspace-phases">${stages.map((name, i) => `<li id="carlaStage-${i}">
                <button type="button" data-carla-stage="${i}" aria-haspopup="dialog" aria-controls="carlaStageDialog">
                  <span class="workspace-phase-icon" aria-hidden="true"></span>
                  <span><strong>${name}</strong><small></small></span><span class="workspace-phase-arrow" aria-hidden="true">›</span>
                </button></li>`).join('')}</ol>
            </aside>
            <section class="workspace-unit-list">
              <div class="workspace-section-heading"><h3>执行单元</h3><span id="carlaCompleted" role="status"></span></div>
              <div class="flow-table-scroll" tabindex="0" role="region" aria-label="执行单元进度">
                <table class="flow-table workspace-progress-table">
                  <thead><tr><th scope="col">执行条件 / 用例</th><th scope="col">执行进度 / 帧数</th><th scope="col">状态</th><th scope="col">分析</th></tr></thead>
                  <tbody id="carlaUnits"></tbody>
                </table>
              </div>
              <details class="workspace-records"><summary>查看运行记录 <span id="carlaRecordCount"></span></summary>
                <div class="flow-log" id="carlaTimeline"></div>
                <dl class="flow-confirm-facts" id="carlaIdentifiers"></dl>
              </details>
            </section>
          </div>
          <section id="carlaShots" class="carla-shots" hidden><h3>实时截图</h3><ul id="carlaShotList"></ul></section>
        </section>
            <section id="carlaResult" hidden>
              <section id="carlaResultSummary" class="panel workspace-verdict amber" hidden><div class="workspace-verdict-main"><span class="workspace-verdict-icon" aria-hidden="true">?</span><div><h2>结果概览</h2><p id="carlaEvidence"></p></div></div><button type="button" id="carlaOpenReplay" data-carla-view-action="replay" hidden>查看场景回放 →</button></section>
              <section id="carlaRunCompare" class="panel carla-run-compare" hidden><h2>基线与黑屏对比</h2>
                <p id="carlaPairs"></p><p id="carlaPairWarning" class="carla-notice" hidden></p>
                <div class="flow-table-scroll"><table class="flow-table"><thead><tr><th scope="col">指标</th><th scope="col">无扰动基线</th><th scope="col">相机黑屏扰动</th><th scope="col">差值（扰动 − 基线）</th></tr></thead><tbody id="carlaRunRows"></tbody></table></div>
                <p class="carla-hint">差值为仿真侧返回的摘要，单位为绝对差（如路线完成率为百分点），不是相对变化；未返回的差值显示“暂无”。</p>
              </section>
              <div id="carlaAnalysis" class="svm-workspace">
                <section id="carlaReplay" class="panel svm-media-panel">
                  <div class="svm-panel-title"><div><h2>场景回放与诊断</h2><p>相机黑屏故障测试 · 本次运行录像</p></div></div>
                  <div id="carlaPlayback"><label id="carlaRoundGroup" hidden>播放录像 <select id="carlaRound" aria-label="回放模式"></select></label><div class="svm-video-wrap" id="carlaVideoFrame" hidden><video id="carlaVideo" aria-label="CARLA 仿真视频" controls preload="metadata" playsinline hidden></video></div>
                    <p id="carlaVideoStatus" role="status"></p><button id="carlaRetry" hidden>重试加载</button>
                    <div id="carlaMarkers" class="svm-markers" hidden><span>片段定位</span><button type="button" data-carla-seek="0">起点</button><button type="button" data-carla-seek="0.5">中点</button><button type="button" data-carla-seek="1">结束前</button></div>
                  </div>
                </section>
                <aside class="panel svm-metrics"><div class="svm-panel-title"><h2 id="carlaMetricsHeading">当前分析单元</h2></div>
                  <div class="svm-unit-title"><strong id="carlaMetricMode"></strong></div><dl id="carlaMetrics" class="svm-metric-grid carla-metrics" hidden></dl>
                  <p class="svm-verdict">业务判定：未判定</p></aside>
              </div>
            </section>
      </section></div>`;
    const $ = id => main.querySelector('#carla' + id);
    const video = $('Video');
    let shownView = '', preview = null, previewProblem = '', previewTimer, previewRead;
    let shots = [], shotsFor = '', shotsTerminal = false, shotsRead, shotBusy = '';
    const jobPath = id => '/api/v1/carla-jobs/' + encodeURIComponent(id);
    const report = (node, message, error) => {
      const details = [message, error?.message, error?.code, error?.traceId && '追踪编号 '+error.traceId].filter(Boolean);
      text(node, details.join(' · '));
      node.hidden = details.length === 0;
    };
    const facts = entries => entries.map(([name, value]) =>
      `<div><dt>${esc(name)}</dt><dd>${esc(value ?? '暂无')}</dd></div>`).join('');

    // CARLA runs the baseline before the blackout in compare mode. A preview frame
    // is a simulator ID, not a count of processed inputs or a percentage.
    let lastPhase = null;
    function executionUnits(record, clips) {
      const runs = runsOf(record);
      const modes = record.mode === 'compare' ? ['baseline', 'perturb'] : [record.mode];
      if (!record.terminal && modes.includes(preview?.phase)) lastPhase = preview.phase;
      const completed = record.diagnostics?.availableRuns || [];
      return modes.map((mode, index) => {
        const metrics = runs[mode];
        const current = lastPhase === mode && !record.terminal;
        const sample = current && preview?.phase === mode ? preview : null;
        const finished = metrics?.execution_status ? metrics.execution_status === 'finished' :
          (mode === 'baseline' && lastPhase === 'perturb') ||
          (record.status === 'succeeded' && (metrics || clips[mode] || completed.includes(mode))) ||
          (!record.terminal && completed.includes(mode));
        const frames = record.actorCategoryEvidence?.phases?.[mode]?.recordedFrameCount;
        const recorded = Number.isInteger(frames) && frames > 0;
        let status = '待执行', tone = 'neutral', detail = '—', note = '';
        if (finished) {
          status = '已完成';
          tone = 'green';
          detail = recorded ? `已记录 ${frames} 帧` : '执行完成';
        } else if (record.terminal) {
          if (record.status === 'succeeded') {
            status = !result || ['pending', 'retry_pending'].includes(record.collectionStatus) ? '等待结果' : '缺少结果';
            tone = 'amber';
          } else {
            status = record.status === 'cancelled' ? '已终止' : '未完成';
            tone = record.status === 'cancelled' ? 'neutral' : 'red';
          }
          if (recorded) detail = `已记录 ${frames} 帧`;
        } else if (current) {
          status = sample?.state === 'vehicle' ? '准备中' : '处理中';
          tone = 'amber';
          detail = Number.isInteger(sample?.frame) ? `第 ${sample.frame} 帧` : '等待更新';
          if (Number.isFinite(sample?.sim_time_s)) note = `仿真时间 ${fixed(sample.sim_time_s, 2, ' 秒')}`;
        }
        const route = metrics?.route_status;
        const incomplete = !!route && !['Completed', 'Perfect'].includes(route);
        if (metrics) {
          note = [incomplete && '路线未完成', Number.isFinite(metrics.route_completion_percent) &&
            `路线完成率 ${metrics.route_completion_percent}%`].filter(Boolean).join(' · ');
        }
        return { mode, title: `U${index + 1} · ${unitNames[mode]}`, status, tone, detail, note,
          finished: !!finished, current, metrics, incomplete, playable: !!clips[mode] };
      });
    }

    // The API reports job/round transitions, not individual timestamps for these six UI stages.
    function stageStates(record, units) {
      const { status, terminal, collectionStatus, diagnostics } = record;
      const success = status === 'succeeded';
      const hasMetrics = units.some(unit => unit.metrics);
      const allMetrics = units.every(unit => unit.metrics);
      const pending = ['pending', 'retry_pending'].includes(collectionStatus);
      const stopped = terminal && !success;
      const active = units.some(unit => unit.current);
      const executed = success || units.every(unit => unit.finished);
      const collecting = ['result_collection', 'video_collection'].includes(diagnostics?.phase) ||
        (!terminal && preview?.state === 'ended');
      const preparing = ['vehicle', 'waiting'].includes(preview?.state);
      const step = executed || collecting ? 3 : active ? (preparing ? 1 : 2) :
        ['running','cancelling'].includes(status) ? 0 : -1;
      const states = stages.map((_, i) => {
        if (i < step) return '已完成';
        if (stopped) return status === 'cancelled' ? '已终止' : '未完成';
        return i === step ? '进行中' : '未开始';
      });
      if (allMetrics) states[3] = '已完成';
      else if (success && result && !pending) {
        states[3] = hasMetrics ? '部分完成' : '缺少指标';
        states[4] = '未判定';
      }
      if (success && result && (allMetrics || !pending)) {
        // The final record can be marked "not_judged". A saved result is not a pass.
        if (allMetrics) states[4] = '已完成';
        states[5] = pending ? '进行中' : collectionStatus === 'ready' ? '已完成' : '未收齐';
      }
      return states;
    }

    function renderUnitRows(units, record) {
      const rows = $('Units');
      const modes = units.map(unit => unit.mode).join(',');
      if (modes !== rows.dataset.modes) {
        rows.dataset.modes = modes;
        rows.innerHTML = units.map(({ mode, title }) => `<tr data-carla-unit="${esc(mode)}">
          <td><strong>${esc(title)}</strong><small>相机黑屏故障测试 · 第 1 轮</small></td>
          <td><div class="flow-unit-progress"><progress max="1" aria-label="${esc(title)} 执行进度"></progress><span></span></div><small></small></td>
          <td><span class="flow-pill"></span></td>
          <td><button type="button" class="flow-link" data-carla-view-action="replay" data-replay-mode="${esc(mode)}"
            aria-label="查看${esc(unitNames[mode])}场景回放">查看场景回放 ↗</button><span class="workspace-muted"></span></td>
        </tr>`).join('');
      }
      units.forEach((unit, index) => {
        const row = rows.rows[index];
        const bar = row.querySelector('progress');
        if (unit.finished) bar.value = 1;
        else if (unit.current) bar.removeAttribute('value');
        else bar.value = 0;
        text(row.querySelector('.flow-unit-progress span'), unit.detail);
        text(row.cells[1].querySelector('small'), unit.note);
        const badge = row.querySelector('.flow-pill');
        badge.className = 'flow-pill ' + unit.tone;
        text(badge, unit.status);
        row.querySelector('button').hidden = !unit.playable;
        const hint = row.querySelector('.workspace-muted');
        hint.hidden = unit.playable;
        const awaitingVideo = !result || ['pending','retry_pending'].includes(record.collectionStatus);
        text(hint, record.terminal ? (awaitingVideo && record.status === 'succeeded' ? '等待录像归档' : '暂无录像') :
          unit.finished ? '归档后可回放' : '完成后可分析');
      });
      text($('Completed'), `${units.filter(unit => unit.finished).length} / ${units.length} 已完成`);
    }

    function renderProgress() {
      const record = result || job;
      const clips = RegGaugeCarlaArchivePreview.clipsForJob(result, projectId);
      const units = executionUnits(record, clips);
      const states = stageStates(record, units);
      $('Progress').hidden = false;
      renderUnitRows(units, record);
      states.forEach((state, i) => {
        const item = $('Stage-' + i);
        const done = state === '已完成';
        item.className = done ? 'done' : state === '进行中' ? 'current' : 'pending';
        text(item.querySelector('.workspace-phase-icon'), done ? '✓' : String(i + 1));
        text(item.querySelector('small'), state);
      });
      if ($('StageDialog').open) renderStageDetails(record, units, states);
      if (!record.terminal) return;
      const success = record.status === 'succeeded';
      const incomplete = units.filter(unit => unit.incomplete).map(unit => unitNames[unit.mode]);
      const summary = !success ? [record.errorCode, '可展开运行记录查看任务编号和执行时间。'].filter(Boolean).join(' · ') :
        !result ? '正在读取本次执行结果…' :
        ['pending', 'retry_pending'].includes(record.collectionStatus) ? '正在收集本次指标和录像，页面将自动更新。' :
        !units.every(unit => unit.finished) ? '部分执行单元未完成或缺少结果，请查看运行记录。' :
        incomplete.length ? `所有执行单元已完成，${incomplete.join('、')}的车辆路线未完成。` :
          '所有执行单元已完成，可按阶段查看执行记录。';
      text($('LiveMeta'), summary);
    }

    function renderStageDetails(record, units, states) {
      const index = Number($('StageDialog').dataset.index);
      const perUnit = describe => units.map(unit => [unit.title, describe(unit)]);
      const entries = [
        [['场景', '前车急刹与相机黑屏'], ['运行模式', modeOptions[record.mode]], ['提交时间', date(record.createdAt)], ['开始时间', date(record.startedAt)]],
        perUnit(unit => [unit.status, unit.detail].join(' · ')),
        [['模型与路线', '仿真服务固定配置'], ...perUnit(unit => unit.metrics?.execution_status || unit.status)],
        perUnit(unit => unit.metrics ? `路线完成率 ${number(unit.metrics.route_completion_percent, '%') ?? '暂无'} · 驾驶分数 ${number(unit.metrics.driving_score) ?? '暂无'}` : '暂无指标'),
        [['业务判定', '未判定'], ...perUnit(unit => unit.metrics?.route_status ? '路线状态 ' + unit.metrics.route_status : '暂无路线结果')],
        [['结果归档', record.terminal ? collectionLabel(record) : '等待执行结束'], ...perUnit(unit => unit.playable ? '录像已归档' : '暂无可播放录像')],
      ];
      text($('StageTitle'), stages[index] + ' · 阶段详情');
      $('StageFacts').innerHTML = facts([['阶段状态', states[index]], ...entries[index],
        ['进度依据', '根据任务状态、当前轮次和已归档结果显示。'], ['运行编号', record.jobId]]);
    }

    let draft;
    try{draft=JSON.parse(localStorage.getItem(snapshotKey(live,selectedId)));}catch{}
    if(draft)$('Draft').innerHTML='<h3>本机配置草稿</h3><p>服务按固定模型和路线执行，仅接收场景和运行模式。以下为配置时的记录。</p><dl class="flow-confirm-facts">'+facts([
      ['测试名称',draft.name],['模型',draft.model],['地图',draft.map],['天气',draft.weather],['时长',number(draft.duration,' 秒')],
      ['采样频率',number(draft.sensorHz,' Hz')],['随机种子',draft.seed],['重复次数',draft.repeat],
      ['评价指标',Array.isArray(draft.metrics)?draft.metrics.join('、'):null]])+'</dl>';
    function controls(){
      const cancel = $('Cancel');
      if (cancel) {
        cancel.hidden = !job || job.terminal || job.cancelRequested || job.status === 'cancelling';
        cancel.disabled = !!action;
        text(cancel, action === 'cancel' ? '正在取消…' : '终止运行');
      }
      $('Refresh').disabled=!!action;
      $('Refresh').hidden=!!job?.terminal && !!result && !['pending','retry_pending'].includes(job.collectionStatus);
      $('Overview').hidden=!job?.terminal;
    }
    function updateView() {
      const view = job?.terminal ? requestedView : 'process';
      document.body.classList.toggle('execution-progress-page',view==='process');
      document.body.classList.toggle('execution-results-page',view!=='process');
      document.body.classList.toggle('execution-diagnosis-page',view==='replay');
      $('Dot').hidden=!!job?.terminal;
      shownView = view;
      for (const tab of main.querySelectorAll('[data-carla-view]')) {
        const selected = tab.dataset.carlaView === view;
        tab.disabled = tab.dataset.carlaView !== 'process' && !job?.terminal;
        tab.tabIndex = selected ? 0 : -1;
        tab.setAttribute('aria-selected', String(selected));
      }
      document.getElementById('executionPanel').setAttribute('aria-labelledby', 'carlaTab-' + view);
      $('Process').hidden = view !== 'process';
      $('Result').hidden = view === 'process';
      $('Replay').hidden = view !== 'replay';
      $('ResultSummary').hidden = view !== 'results';
      $('RunCompare').hidden = view !== 'results' || result?.mode !== 'compare';
      $('Analysis').classList.toggle('svm-workspace', view === 'replay');
      text($('MetricsHeading'), view === 'results' ? '指标与判定' : '当前分析单元');
      if (view !== 'replay' && !video.paused) video.pause();
      renderPreview();
    }

    function renderResult() {
      updateView();
      const clips=RegGaugeCarlaArchivePreview.clipsForJob(result,projectId);
      const runs=runsOf(result);
      const modes=['baseline','perturb'].filter(value=>runs[value]||clips[value]);
      if(!modes.includes(replayMode))replayMode=modes.find(value=>clips[value])||modes[0]||'';
      const menu=$('Round');
      const options=modes.map(value=>`<option value="${value}">${modeNames[value]}录像</option>`).join('');
      if(menu.innerHTML!==options)menu.innerHTML=options;
      menu.value=replayMode;
      $('RoundGroup').hidden=modes.length<2;
      text($('MetricMode'),modeNames[replayMode]||modeNames[job?.mode]||'');
      const metrics=runs[replayMode]||null;
      // A succeeded script run can still end with the vehicle off its route; say so per run.
      const routes=['baseline','perturb'].filter(value=>runs[value]?.route_status&&!['Completed','Perfect'].includes(runs[value].route_status))
        .map(value=>`${modeNames[value]}轮车辆路线未完成（${runs[value].route_status}）`);
      text($('Evidence'), [result ? collectionLabel(result) : '正在读取终态结果…',
        job?.errorCode, ...routes, result && '业务判定：未判定'].filter(Boolean).join(' · '));
      renderRunCompare(runs);
      $('Metrics').hidden = !metrics;
      $('Metrics').innerHTML = metrics ? facts([
        ['路线状态', metrics.route_status],
        ['路线完成率', number(metrics.route_completion_percent, '%')],
        ['驾驶分数', number(metrics.driving_score)],
        ['惩罚系数', number(metrics.infraction_penalty)],
        ['碰撞次数', number(metrics.collisions?.total)],
        ['仿真时长', number(metrics.simulation_duration_seconds, ' 秒')],
        ['脚本运行时长', number(metrics.wall_clock_duration_seconds, ' 秒')],
      ]) : '';

      const source=clips[replayMode]?.url||null;
      if (source !== video.getAttribute('src')) {
        if (source) video.src = source;
        else { video.removeAttribute('src'); video.load(); }
      }
      video.hidden = !source;
      $('VideoFrame').hidden = !source;
      $('Markers').hidden = !source;
      $('OpenReplay').hidden = !Object.keys(clips).length;
      text($('VideoStatus'), source ? '' : [
        result && !metrics ? '暂无指标。' : '',
        !result||job?.status==='succeeded'&&['pending','retry_pending'].includes(result.collectionStatus) ? '正在等待本次录像归档，页面将自动更新。' : '本次任务暂无录像。',
      ].join(''));
    }

    function renderRunCompare(runs) {
      const comparison = result?.mode === 'compare' ? result.result?.comparison : null;
      const deltas = comparison?.mean_delta_perturb_minus_baseline || {};
      const count = value => Number.isInteger(value) ? String(value) : '暂无';
      text($('Pairs'), comparison ? `有效配对 ${count(comparison.valid_pairs)} · 未完成配对 ${count(comparison.incomplete_pairs)} · 实际施加黑屏 ${count(comparison.pairs_with_applied_perturbation)}`
        : result?.mode === 'compare' ? '仿真侧未返回对比摘要；下表仅列出已保存的各轮指标。' : '');
      const invalid = comparison && (comparison.valid_pairs === 0 || comparison.pairs_with_applied_perturbation === 0);
      text($('PairWarning'), invalid ? '本次没有形成实际施加黑屏的有效配对，不能作为已验证的黑屏对比结论。' : '');
      $('PairWarning').hidden = !invalid;
      const value = (metrics, key, unit) => esc(number(metricValue(metrics, key), unit) ?? '暂无');
      const rows = [['路线状态', 'route_status'], ...runMetrics];
      const html = rows.map(([label, key, unit = '', deltaUnit = '']) => {
        const status = key === 'route_status';
        const delta = status ? '—' : number(metricValue(deltas, key), deltaUnit) ?? '暂无';
        return `<tr><th scope="row">${label}</th><td>${status ? esc(runs.baseline?.route_status ?? '暂无') : value(runs.baseline, key, unit)}</td>`+
          `<td>${status ? esc(runs.perturb?.route_status ?? '暂无') : value(runs.perturb, key, unit)}</td><td>${esc(delta)}</td></tr>`;
      }).join('');
      if ($('RunRows').innerHTML !== html) $('RunRows').innerHTML = html;
    }

    const reading = value => value == null || !Number.isFinite(value) ? null : value;
    const fixed = (value, digits, unit) => reading(value) === null ? '暂无' : value.toFixed(digits) + unit;
    const flag = value => value === true ? '是' : value === false ? '否' : '暂无';
    // The main stream includes the front inset even when status still advertises two channels.
    let activeStream = null;
    function captureChannel() {
      const channels = preview?.captureChannels;
      if (Array.isArray(channels)) {
        if (channels.includes('composite')) return 'composite';
        return channels.includes('observer') ? 'observer' : '';
      }
      if (preview?.layout === 'composite') return 'composite';
      if (preview?.layout === 'observer-front' || preview?.frontStreamUrl) return 'observer';
      return preview?.streamUrl || !preview?.phase ? 'composite' : 'observer';
    }
    function closeStream() {
      const stream = activeStream;
      if (!stream) return;
      activeStream = null;
      clearTimeout(stream.timer);
      stream.image.onload = stream.image.onerror = null;
      stream.image.removeAttribute('src');
      stream.image.hidden = true;
    }
    function openStream(key) {
      const path = jobPath(job.jobId) + '/preview/stream';
      const image = $('Live-composite');
      const stream = { key, image, ready: false, retrying: false, timer: null };
      activeStream = stream;
      image.onload = () => {
        if (activeStream !== stream || stream.ready || !image.naturalWidth) return;
        clearTimeout(stream.timer);
        stream.ready = true;
        renderPreview();
      };
      image.onerror = () => {
        if (activeStream !== stream || stream.retrying) return;
        clearTimeout(stream.timer);
        stream.ready = false;
        stream.retrying = true;
        image.hidden = true;
        stream.timer = setTimeout(() => {
          closeStream();
          renderPreview();
        }, 2000);
        renderPreview();
      };
      // Some browsers expose MJPEG dimensions before dispatching load.
      stream.timer = setTimeout(() => {
        if (image.naturalWidth) image.onload();
        else image.onerror();
      }, 20000);
      image.hidden = false;
      image.src = path;
    }
    function stopPreview() {
      clearTimeout(previewTimer);
      previewTimer = null;
      previewRead?.abort();
      previewRead = null;
    }
    function schedulePreview(ms) {
      clearTimeout(previewTimer);
      previewTimer = !suspended && job && !job.terminal ? setTimeout(() => { previewTimer = null; void readPreview(); }, ms) : null;
    }
    async function readPreview() {
      if (suspended || !job || job.terminal || previewRead) return;
      const id = job.jobId, controller = new AbortController();
      previewRead = controller;
      let wait = 1000;
      try {
        const value = await request(jobPath(id) + '/preview/status', 'GET', undefined, controller.signal);
        if (controller.signal.aborted || id !== job?.jobId) return;
        preview = value && previewStates[value.state] ? value : { state: 'unavailable' };
        previewProblem = '';
      } catch (error) {
        if (controller.signal.aborted || id !== job?.jobId) return;
        if (error.status === 409) { preview = { state: 'unavailable' }; previewProblem = ''; }
        else { previewProblem = [error.message, error.code].filter(Boolean).join(' · ') || '实时状态暂时无法读取'; wait = 3000; }
      } finally {
        if (previewRead === controller) previewRead = null;
      }
      renderPreview();
      schedulePreview(wait);
    }
    function syncPreview() {
      const terminal = !!job?.terminal;
      if (!job || terminal) { stopPreview(); if (terminal) preview = { state: 'ended' }; }
      else if (!previewTimer && !previewRead) void readPreview();
      if (job && (shotsFor !== job.jobId || (terminal && !shotsTerminal))) void loadShots();
      renderPreview();
    }
    function renderPreview() {
      const panel = $('LivePanel');
      panel.hidden = !job;
      if (!job) { closeStream(); return; }
      const terminal = !!job.terminal, state = terminal ? 'ended' : preview?.state || 'waiting';
      const live = state === 'live' && !!preview?.phase;
      renderProgress();
      if (!terminal) text($('LiveMeta'), previewProblem || (
        state === 'ended' ? '实时画面已结束，正在等待结果与录像生成，请勿重复提交。' :
        live || state === 'stale' ? [phaseNames[preview.phase], '帧 ' + (preview.frame ?? '暂无'), '前视来源帧 ' + (preview.front_source_frame ?? '暂无'),
          '仿真时间 ' + fixed(preview.sim_time_s, 2, ' 秒')].join(' · ') : previewStates[state]));
      // Keep the main stream open across status updates within the same phase.
      $('Pause').disabled=terminal||(!live&&!paused);
      text($('Pause'),paused?'继续画面':'暂停画面');
      text($('Phase'),phaseNames[preview?.phase]||'等待执行');
      text($('Frame'),preview?.frame==null?'—':String(preview.frame));
      const wanted = !paused && !suspended && (live || state === 'stale') && shownView === 'process' && !document.hidden;
      const key = wanted ? job.jobId + ':' + preview.phase : '';
      if (activeStream && activeStream.key !== key) closeStream();
      if (wanted && !activeStream) openStream(key);
      const stream = activeStream;
      if (stream && !stream.retrying && stream.image.naturalWidth && !stream.ready) {
        clearTimeout(stream.timer);
        stream.ready = true;
      }
      const note = $('LiveNote-composite');
      const message = !wanted ? (live ? '画面已暂停显示' : previewStates[state] + '…') :
        stream.retrying ? '画面连接中断，正在重连…' :
        !stream.ready ? '正在等待首帧…' : state === 'stale' ? '画面已过期，等待恢复…' : '';
      text(note, message);
      note.hidden = !message;
      const flagNode = $('Flag-composite');
      const perturbed = preview?.front_perturbed;
      flagNode.hidden = perturbed == null;
      text(flagNode, perturbed ? '前视已黑屏' : '前视正常');
      flagNode.className = 'flow-pill ' + (perturbed ? 'red' : 'neutral');
      panel.hidden = terminal;
      const connecting = wanted && live && !stream?.ready;
      const badge = paused && !terminal ? '已暂停画面' : connecting ? '等待画面' : previewStates[state];
      text($('LiveState'), badge + (previewProblem ? ' · 状态读取失败' : ''));
      $('LiveState').className = 'flow-pill ' + (previewProblem || state === 'stale' || state === 'offline' ? 'amber' :
        wanted && live && !connecting ? 'green' : 'neutral');
      const t = !terminal && preview && state !== 'unavailable' ? preview : {};
      $('Telemetry').hidden = terminal || !live && state !== 'stale';
      const telemetry = facts([
        ['本车速度', fixed(t.ego_speed_mps, 2, ' m/s')], ['前车速度', fixed(t.target_speed_mps, 2, ' m/s')],
        ['车距', fixed(t.gap_m, 2, ' m')], ['碰撞时间 TTC', fixed(t.ttc_s, 2, ' 秒')],
        ['油门', fixed(t.throttle, 2, '')], ['刹车', fixed(t.brake, 2, '')],
        ['扰动生效', flag(t.perturbation_active)], ['前视已扰动', flag(t.front_perturbed)], ['事件', t.event || '暂无'],
      ]);
      if ($('Telemetry').innerHTML !== telemetry) $('Telemetry').innerHTML = telemetry;
      const button = $('Capture');
      if (button) {
        const channel = captureChannel();
        button.dataset.carlaShot = channel;
        button.hidden = !channel;
        button.disabled = !live || paused || !stream?.ready || !!shotBusy || !!action;
        text(button, shotBusy ? '正在截图…' : '截取当前画面');
      }
    }
    async function loadShots() {
      if (!job) return;
      const id = job.jobId, terminal = !!job.terminal;
      shotsRead?.abort();
      const controller = new AbortController();
      shotsRead = controller;
      try {
        const value = await request(jobPath(id) + '/live-keyframes', 'GET', undefined, controller.signal);
        if (controller.signal.aborted || id !== job?.jobId) return;
        const prefix = jobPath(id) + '/live-keyframes/';
        shots = (value?.items || []).filter(item => item.jobId === id && typeof item.imageUrl === 'string' && item.imageUrl.startsWith(prefix));
        shotsFor = id; shotsTerminal = terminal;
      } catch (error) {
        if (controller.signal.aborted || id !== job?.jobId) return;
        shotsFor = id;
        text($('ShotStatus'), '实时截图暂时无法读取' + (error.code ? ' · ' + error.code : ''));
      } finally {
        if (shotsRead === controller) shotsRead = null;
      }
      renderShots();
    }
    function renderShots() {
      $('Shots').hidden = !shots.length;
      $('ShotList').innerHTML = shots.map(item => `<li><a href="${esc(item.imageUrl)}" target="_blank" rel="noopener">
        <img src="${esc(item.imageUrl)}" alt="${esc(item.label || '实时截图')}" loading="lazy"></a>
        <span>${esc([phaseNames[item.phase] || item.run, channelNames[item.channel] || item.channel, item.frame != null ? '帧 ' + item.frame : '',
          item.frontPerturbed ? '前视已黑屏' : ''].filter(Boolean).join(' · '))}</span>
        <small>${esc(date(item.createdAt))}</small></li>`).join('');
      // Saved screenshots can briefly return 503 while the service exports recordings; retry a few times.
      for (const image of $('ShotList').querySelectorAll('img')) {
        image.addEventListener('error', () => {
          const tries = Number(image.dataset.tries || 0);
          if (tries >= 3 || !image.isConnected) return;
          image.dataset.tries = String(tries + 1);
          const source = image.getAttribute('src');
          setTimeout(() => { if (image.isConnected) { image.removeAttribute('src'); image.src = source; } }, 3000 * (tries + 1));
        });
      }
    }
    async function shoot(channel) {
      if (!canEdit || !channel || channel !== captureChannel() || !activeStream?.ready) return;
      if (!job || job.terminal || shotBusy || preview?.state !== 'live' || !preview.phase) return;
      const id = job.jobId, phase = preview.phase, key = crypto.randomUUID();
      const body = { expectedPhase: phase, channel, label: phaseNames[phase] + channelNames[channel] };
      shotBusy = channel;
      text($('ShotStatus'), '');
      renderPreview();
      try {
        for (let attempt = 0; ; attempt++) {
          try {
            await request(jobPath(id) + '/live-keyframes', 'POST', body, undefined, { 'Idempotency-Key': key });
            break;
          } catch (error) {
            // A busy preview service is retried once with the same key; other failures are reported.
            if (error.status !== 503 || attempt) throw error;
            await new Promise(resolve => setTimeout(resolve, 2000));
          }
        }
        if (id !== job?.jobId) return;
        text($('ShotStatus'), '已保存' + channelNames[channel] + '截图。');
        void loadShots();
      } catch (error) {
        if (id !== job?.jobId) return;
        text($('ShotStatus'), error.status === 409 ? '轮次已切换或当前没有实时画面，已刷新状态，请重新截图。' :
          ['截图未保存', error.message, error.code].filter(Boolean).join(' · '));
        if (error.status === 409) { stopPreview(); void readPreview(); }
      } finally {
        shotBusy = '';
        renderPreview();
      }
    }


    function accept(record){
      if(record.projectId!==projectId||record.caseId!==sceneId||record.jobId!==selectedId)
        throw Error('运行记录与当前项目或测试用例不匹配。');
      job=record;
      text($('Status'),statusLabel(job));
      text($('Heading'), job.status === 'succeeded' ? '执行已完成' : job.status === 'running' ? '正在执行测试' : statusLabel(job));
      text($('ModeLabel'),modeOptions[job.mode]||job.mode);
      const events = [['提交时间', job.createdAt], ['开始时间', job.startedAt], ['结束时间', job.finishedAt]].filter(([, time]) => time);
      text($('RecordCount'), `${events.length} 条记录`);
      $('Timeline').innerHTML = events.map(([name, time]) => `<p><span>${name}</span><time>${esc(date(time))}</time></p>`).join('');
      $('Identifiers').innerHTML = facts([['运行编号', job.jobId], ['CARLA 任务编号', job.serviceJobId], ['请求编号', job.requestId],
        ['错误码', job.errorCode], ['退出码', job.diagnostics?.exitCode]].filter(([, value]) => value != null));
      $('JobFacts').innerHTML=facts([['用例',label],['运行编号',job.jobId],['运行模式',modeOptions[job.mode]],['场景','前车急刹与相机黑屏'],['模型与路线','仿真服务固定配置']]);
      renderResult();
      syncPreview();
      controls();
    }
    function stopJobRead() {
      clearTimeout(poll);
      jobRead?.abort();
    }

    function schedule(seconds) {
      if (!suspended && Number.isFinite(seconds) && seconds > 0) {
        poll = setTimeout(() => { void readJob(); }, seconds * 1000);
      }
    }

    async function readJob() {
      if (suspended || !selectedId) return;
      stopJobRead();
      const controller = new AbortController();
      jobRead = controller;
      const { signal } = controller;
      const id = selectedId;
      try {
        const next = await api.carlaJob(id, signal);
        if (signal.aborted) return;
        accept(next);
        if (next.terminal && (!result || next.collectionStatus !== result.collectionStatus)) {
          const outcome = await api.carlaResult(id, signal);
          if (signal.aborted) return;
          if (outcome.projectId !== projectId || outcome.jobId !== id || outcome.caseId !== sceneId) throw Error('结果不属于当前任务。');
          result = outcome;
          accept(outcome);
        }
        report($('ReadError'), '');
        const collecting=job.terminal&&job.status==='succeeded'&&['pending','retry_pending'].includes(job.collectionStatus);
        schedule(job.pollAfterSeconds>0?job.pollAfterSeconds:collecting?5:job.terminal?null:2);
      } catch (error) {
        if (signal.aborted) return;
        report($('ReadError'), '任务或结果暂时无法读取', error);
        if(!job)text($('Heading'),'无法加载本次测试');
        if (!error.status || error.status >= 500 || error.status === 429 || (error.status===409 && job?.terminal && !result)) schedule(job?.pollAfterSeconds || 5);
      }
    }

    async function cancel() {
      if (action || !job || job.terminal || job.cancelRequested) return;
      action = 'cancel';
      stopJobRead();
      report($('Notice'), '');
      controls();
      try {
        const updated = await api.cancelCarla(selectedId);
        if (!suspended) accept(updated);
      } catch (error) {
        if (!suspended) report($('Notice'), '取消请求未确认', error);
      } finally {
        action = '';
        controls();
        void readJob();
      }
    }


    function refresh(){
      if (!activeStream?.ready) closeStream();
      void readJob();
      if(video.error&&video.getAttribute('src'))video.load();
    }
    main.addEventListener('keydown', event => {
      const activeTab = event.target.closest('[data-carla-view]');
      if (!activeTab || !['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
      event.preventDefault();
      const tabs = [...main.querySelectorAll('[data-carla-view]:not(:disabled)')];
      let index = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length-1 : tabs.indexOf(activeTab) + (event.key === 'ArrowRight' ? 1 : -1);
      const target = tabs[(index + tabs.length) % tabs.length];
      target.click();
      target.focus();
    });
    main.addEventListener('change', event => {
      if (event.target.id === 'carlaRound') {replayMode=event.target.value;renderResult();}
    });
    document.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button || button.disabled) return;
      const navigate = { '首页': P.home, '工作台': P.hall, '知识库': P.knowledge, '结果与报告': P.center, '系统管理': P.system }[button.dataset.nav];
      if (navigate) {
        if (window.RegGaugeNavigate) void window.RegGaugeNavigate(navigate(role), button);
        else location.href = navigate(role);
        return;
      }
      if (!main.contains(button)) return;

      if(button.id==='caseConfig')document.getElementById('caseSnapshot').showModal();
      if(button.id==='caseClose')document.getElementById('caseSnapshot').close();
      if (button.hasAttribute('data-carla-stage')) {
        const dialog = $('StageDialog');
        dialog.dataset.index = button.dataset.carlaStage;
        dialog.showModal();
        renderProgress();
      }
      if (button.id === 'carlaStageClose') $('StageDialog').close();
      if(button.id==='carlaRetry'){video.load();refresh();}
      if(button.id==='carlaPause'){
        paused=!paused;
        renderPreview();
      }
      const view=button.dataset.carlaView||button.dataset.carlaViewAction;
      if(view){
        requestedView=view;
        if (button.dataset.replayMode) {
          replayMode = button.dataset.replayMode;
          renderResult();
        } else updateView();
        const route=new URL(location.href);
        route.searchParams.set('view',view==='process'?'run':view==='replay'?'diagnosis':'results');
        window.history.replaceState(null,'',route);
        if(button.dataset.carlaViewAction)$('Tab-'+view).focus({preventScroll:true});
      }
      if (button.hasAttribute('data-carla-seek') && Number.isFinite(video.duration)) {
        video.pause();
        video.currentTime = Math.min(Math.max(0, video.duration - 0.05), Number(button.dataset.carlaSeek) * video.duration);
      }
      if (button.id === 'carlaCancel') void cancel();
      if (button.id === 'carlaRefresh') refresh();
      if (button.dataset.carlaShot) void shoot(button.dataset.carlaShot);
    });
    video.addEventListener('error', () => { $('Retry').hidden=false; text($('VideoStatus'), '录像加载失败，请重试。'); });
    document.addEventListener('visibilitychange', renderPreview);
    video.addEventListener('loadedmetadata', () => { $('Retry').hidden=true; text($('VideoStatus'), ''); });
    window.addEventListener('pagehide', () => {
      suspended = true;
      stopJobRead();
      stopPreview();
      closeStream();
      shotsRead?.abort();
    });
    window.addEventListener('pageshow', event => {
      if (event.persisted) { suspended = false; refresh(); }
    });

    updateView();
    refresh();
  }
  return {url,historyUrl,history:historyPage,saveSnapshot,show,modeLabel:mode=>modeOptions[mode]};
})();
