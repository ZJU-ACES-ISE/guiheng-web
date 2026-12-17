'use strict';
// Read-only projection shared by the workbench and project case list.
// An unsubmitted configuration never replaces a submitted run or its review.
window.RegGaugeProjectOverview = (() => {
  const liveStates = ['RUNNING', 'QUEUED', 'PAUSED', 'PAUSING', 'RESUMING', 'STOPPING'];
  const terminalStates = ['SUCCEEDED', 'TERMINATED'];
  const phases = {draft: '待配置', active: '运行中', review: '待复核', done: '已结束'};
  const runLabels = {RUNNING: '执行中', QUEUED: '排队中', PAUSED: '已暂停', PAUSING: '暂停请求中', RESUMING: '继续请求中', STOPPING: '终止请求中'};
  function scope(project, records) {
    const allConfigs = records.filter(item => item.draft.project === project.id)
      .slice().sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    const allRuns = allConfigs.flatMap(item => item.runs.map(run => ({...run, taskId: item.id})))
      .sort((a, b) => b.snapshot.createdAt.localeCompare(a.snapshot.createdAt));
    const removed = new Set(project.removedCaseIds || []);
    const caseIds = [...new Set([...(project.caseIds || []), ...allConfigs.flatMap(item => item.draft.selected || []), ...allRuns.flatMap(run => run.snapshot.cases.map(c => c.id))])].filter(id => !removed.has(id));
    const current = new Set(caseIds);
    const runs = allRuns.filter(run => run.snapshot.cases.some(c => current.has(c.id)));
    const configs = allConfigs.filter(item => (item.draft.selected || []).some(id => current.has(id)) || runs.some(run => run.taskId === item.id));
    const cases = caseIds.map(id => ({id, run: runs.find(run => run.snapshot.cases.some(c => c.id === id))}));
    return {configs, runs, cases};
  }
  function isReviewed(run, id) {
    if (!run || run.runtime.run !== 'SUCCEEDED') return false;
    if (run.runtime.reviews?.[id]?.length) return true;
    // This flow reviews a complete run in one action. A partial count alone
    // cannot identify which cases were reviewed.
    return run.snapshot.cases.length > 0 && Number(run.runtime.reviewed) >= run.snapshot.cases.length;
  }
  function caseVerdict(run, id, currentCases) {
    if (!run) return '—';
    if (run.runtime.run === 'TERMINATED') return '无法判定';
    if (run.runtime.run !== 'SUCCEEDED') return '待完整判定';
    const verdict = run.runtime.technical;
    if (!['通过', '未通过', '无法判定', '未判定', '部分未判定', '未通过（含未判定项）'].includes(verdict)) return '无法判定';
    if (run.snapshot.workflow === 'catalog-testing-v1' && window.RegGaugeTesting) {
      const units = run.snapshot.units.filter(unit => unit.caseId === id);
      return units.length ? window.RegGaugeTesting.technicalVerdict(units,run) : '无法判定';
    }
    if (run.snapshot.cases.length === 1 || verdict !== '未通过') return verdict;
    // A legacy multi-case result remains valid as a whole. Once partly replaced,
    // its failure cannot safely be attributed to an unidentified remaining case.
    return run.snapshot.cases.every(c => currentCases.find(item => item.id === c.id)?.run === run) ? verdict : '无法判定';
  }
  function serverSummary(project,records) {
    const s=project.workbench.summary,nav=project.workbench.navigation;
    const configs=records.filter(item=>item.draft.project===project.id);
    const runs=configs.flatMap(item=>item.runs).sort((a,b)=>b.snapshot.createdAt.localeCompare(a.snapshot.createdAt));
    const technical={none:'—',pending:'待完整判定',indeterminate:'无法判定',not_judged:'未判定'}[s.technical]||'无法判定';
    const state=s.activeRunCount?'RUNNING':s.bucket==='draft'?'DRAFT':s.execution==='completed'?'SUCCEEDED':'TERMINATED';
    return {id:project.id,projectRecord:project,configs,runs,cases:(project.caseIds||[]).map(id=>({id})),
      updatedAt:s.lastActivityAt,serverSummary:s,searchTerms:nav.searchTerms,
      draft:{project:project.id,name:project.name,owner:project.owner,type:s.testType,selected:project.caseIds||[],adapter:'',modelLabel:'—'},
      overview:{state,label:phases[s.bucket],bucket:s.bucket,technical,review:s.review,
        reviewCount:s.reviewedCaseCount,caseCount:s.caseCount,testTypes:s.testTypes,
        executionModes:nav.executionModes,executionPercent:s.executionPercent,
        activeCount:s.activeRunCount,pendingCount:s.pendingReviewCaseCount,completeCount:s.completeCaseCount,
        unrunCount:s.unrunCaseCount,
        statusDetail:s.blockingReasons.join(' · '),technicalDetail:`${s.completeCaseCount} / ${s.caseCount} 用例已完成`,
        reviewDetail:`${s.reviewedCaseCount} / ${s.caseCount} 用例已复核`,draftDetail:''}};
  }
  function summarize(project, records) {
    if(window.RegGaugeLive?.summaryHall&&project.workbench?.navigation?.schema==='v3.workbench-navigation.v1')return serverSummary(project,records);
    const {configs, runs, cases} = scope(project, records);
    const active = runs.filter(run => liveStates.includes(run.runtime.run));
    const drafts = configs.filter(item => !item.runs.length);
    const complete = cases.filter(c => c.run?.runtime.run === 'SUCCEEDED');
    const unrun = cases.filter(c => !c.run);
    const stopped = cases.filter(c => c.run?.runtime.run === 'TERMINATED');
    const reviewedCases = complete.filter(c => isReviewed(c.run, c.id));
    const pendingCount = complete.length - reviewedCases.length;
    const caseCount = cases.length, reviewCount = reviewedCases.length;
    const review = !complete.length ? 'none' : reviewCount === caseCount ? 'reviewed' : reviewCount ? 'partial' : 'pending';
    const allTerminal = caseCount > 0 && cases.every(c => terminalStates.includes(c.run?.runtime.run));
    const bucket = active.length ? 'active' : pendingCount ? 'review' : !allTerminal ? 'draft' : 'done';
    const state = active.find(run => run.runtime.run === 'RUNNING')?.runtime.run || active[0]?.runtime.run
      || (bucket === 'draft' ? 'DRAFT' : stopped.length ? 'TERMINATED' : 'SUCCEEDED');
    const verdicts = cases.map(c => caseVerdict(c.run, c.id, cases));
    const incomplete = active.length > 0 || unrun.length > 0 || verdicts.includes('待完整判定');
    const hasFailed = verdicts.some(v => v === '未通过' || v === '未通过（含未判定项）');
    const hasUnjudged = verdicts.some(v => v === '未判定' || v === '部分未判定');
    const technical = !cases.some(c => c.run) ? '—' : incomplete ? '待完整判定'
      : verdicts.includes('无法判定') ? '无法判定'
      : hasFailed ? (hasUnjudged ? '未通过（含未判定项）' : '未通过')
      : hasUnjudged ? (verdicts.every(v => v === '未判定') ? '未判定' : '部分未判定') : '通过';
    const failedCount = cases.filter((c, index) => (verdicts[index] === '未通过' || verdicts[index] === '未通过（含未判定项）')
      && (c.run.snapshot.cases.length === 1 || c.run.snapshot.workflow === 'catalog-testing-v1')).length;
    const statusParts = [];
    if (active.length) {
      for (const s of liveStates) {
        const count = active.filter(run => run.runtime.run === s).length;
        if (count) statusParts.push(`${count} 条运行${runLabels[s]}`);
      }
    }
    if (pendingCount) statusParts.push(`${pendingCount} 条用例待复核`);
    if (unrun.length) statusParts.push(`${unrun.length} 条用例未执行`);
    if (stopped.length) statusParts.push(`${stopped.length} 条用例已终止`);
    if (bucket === 'done' && !stopped.length) statusParts.push(`${reviewCount} 条用例已完成复核`);
    if (!caseCount) statusParts.push('尚未添加测试用例');
    const technicalParts = [`${complete.length} / ${caseCount} 用例已完成`];
    if (failedCount) technicalParts.push(`${failedCount} 条未通过`);
    if (unrun.length) technicalParts.push(`${unrun.length} 条未执行`);
    if (stopped.length) technicalParts.push(`${stopped.length} 条结果不完整`);
    const reviewParts = [`${reviewCount} / ${caseCount} 用例已复核`];
    if (pendingCount) reviewParts.push(`${pendingCount} 条待复核`);
    if (caseCount > complete.length) reviewParts.push(`${caseCount - complete.length} 条尚无完整结果`);
    // Classify the current case scope, rather than stale draft selections.
    const testTypes = [...new Set(cases.map(c => /^(TC-ACC|c1)/.test(c.id) ? 'accuracy' : c.id.startsWith('TC-OOD') ? 'ood' : 'robustness'))];
    const types = [...new Set(testTypes.map(type => type === 'accuracy' ? 'accuracy' : 'robustness'))];
    const type = types.length === 1 ? types[0] : types.length ? 'combined' : '';
    const executionModes = [...new Set([...runs.map(r => r.snapshot.execution), ...configs.map(c => c.draft.executionMode)].filter(mode => ['dataset','simulation'].includes(mode)))];
    // Each latest case contributes once. Shared runs and historical retries are
    // never added again; progress follows the same unit boundary as execution.
    const fractions = cases.map(c => {
      if (!c.run) return 0;
      if (c.run.runtime.run === 'SUCCEEDED') return 1;
      if (c.run.runtime.run === 'QUEUED') return 0;
      const W = window.RegGaugeTesting, units = c.run.snapshot.units?.filter(u => u.caseId === c.id) || [];
      if (W && c.run.snapshot.workflow === 'catalog-testing-v1' && units.length) {
        const total = units.reduce((sum,u) => sum + Number(u.n || 0), 0);
        return total ? units.reduce((sum,u) => sum + W.unitProgress(c.run,u).processed, 0) / total : 0;
      }
      return Math.max(0,Math.min(1,Number(c.run.runtime.elapsed || 0) / Number(c.run.runtime.duration || 1)));
    });
    const executionPercent = caseCount ? Math.floor(fractions.reduce((sum,n) => sum + n,0) / caseCount * 100) : 0;
    const versions = [...new Set(configs.map(item => item.draft.modelLabel || 'v1.0'))];
    const selected = configs[0];
    return {
      id: project.id, projectRecord: project, configs, runs, cases,
      updatedAt: [project.updatedAt, project.createdAt, ...configs.map(item => item.updatedAt)].filter(Boolean).sort().at(-1),
      step: selected?.step || 1,
      draft: {...selected?.draft, project: project.id, name: project.name, owner: project.owner, type, selected: selected?.draft.selected || [], adapter: selected?.draft.adapter || '', modelLabel: versions.join(' / ') || '—'},
      overview: {state, label: phases[bucket], bucket, technical, review, reviewCount, caseCount, testTypes, executionModes, executionPercent,
        activeCount: active.length, draftCount: drafts.length, pendingCount, completeCount: complete.length, unrunCount: unrun.length, stoppedCount: stopped.length,
        statusDetail: statusParts.join(' · '), technicalDetail: cases.some(c => c.run) ? technicalParts.join(' · ') : '尚未运行，暂无技术判定',
        reviewDetail: caseCount ? reviewParts.join(' · ') : '尚无可复核结果',
        draftDetail: drafts.length ? `${runs.length ? '另有' : '有'} ${drafts.length} 条未提交配置` : ''},
    };
  }
  function caseResult(run, id, currentCases) {
    const state=run?.runtime.run;
    const technical=caseVerdict(run,id,currentCases||run?.snapshot.cases.map(c=>({id:c.id,run}))||[]);
    const reviewed=isReviewed(run,id),complete=state==='SUCCEEDED';
    return {run, state:state||'UNRUN',
      execution:!run?'未执行':complete?'已完成':state==='TERMINATED'?'已终止':runLabels[state]||state,
      executionTone:!run?'neutral':complete?'green':state==='TERMINATED'?'amber':'blue',
      technical, technicalTone:technical==='通过'?'green':technical.startsWith('未通过')?'red':'neutral',
      reviewed, review:complete?(reviewed?'已复核':'待复核'):'—',reviewTone:reviewed?'green':complete?'purple':'neutral',
      reviewDetail:!run?'尚未运行':state==='TERMINATED'?'结果不完整，不纳入完整结果复核':!complete?'运行未完成，结果待就绪':reviewed?'本次运行已记录复核':'本次运行尚未复核',
      runId:run?.snapshot.runId||'',createdAt:run?.snapshot.createdAt||'',
    };
  }
  return {scope, summarize, isReviewed, caseResult};
})();
