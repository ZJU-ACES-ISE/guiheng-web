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
    if (!['通过', '未通过', '无法判定'].includes(verdict)) return '无法判定';
    if (run.snapshot.cases.length === 1 || verdict !== '未通过') return verdict;
    if (run.snapshot.workflow === 'catalog-testing-v1' && window.RegGaugeTesting) {
      const units = run.snapshot.units.filter(unit => unit.caseId === id);
      return units.length ? units.every(unit => window.RegGaugeTesting.unitResult(unit).passed) ? '通过' : '未通过' : '无法判定';
    }
    // A legacy multi-case result remains valid as a whole. Once partly replaced,
    // its failure cannot safely be attributed to an unidentified remaining case.
    return run.snapshot.cases.every(c => currentCases.find(item => item.id === c.id)?.run === run) ? verdict : '无法判定';
  }
  function summarize(project, records) {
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
    const technical = !cases.some(c => c.run) ? '—' : incomplete ? '待完整判定'
      : verdicts.includes('无法判定') ? '无法判定' : verdicts.includes('未通过') ? '未通过' : '通过';
    const failedCount = cases.filter((c, index) => verdicts[index] === '未通过'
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
    const types = [...new Set(configs.map(item => item.draft.type))];
    const type = types.length === 1 ? types[0] : types.length ? 'combined' : '';
    const versions = [...new Set(configs.map(item => item.draft.modelLabel || 'v1.0'))];
    const selected = configs[0];
    return {
      id: project.id, projectRecord: project, configs, runs, cases,
      updatedAt: [project.updatedAt, project.createdAt, ...configs.map(item => item.updatedAt)].filter(Boolean).sort().at(-1),
      step: selected?.step || 1,
      draft: {...selected?.draft, project: project.id, name: project.name, owner: project.owner, type, selected: selected?.draft.selected || [], adapter: selected?.draft.adapter || '', modelLabel: versions.join(' / ') || '—'},
      overview: {state, label: phases[bucket], bucket, technical, review, reviewCount, caseCount,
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
      technical, technicalTone:technical==='通过'?'green':technical==='未通过'?'red':'neutral',
      reviewed, review:complete?(reviewed?'已复核':'待复核'):'—',reviewTone:reviewed?'green':complete?'purple':'neutral',
      reviewDetail:!run?'尚未运行':state==='TERMINATED'?'结果不完整，不纳入完整结果复核':!complete?'运行未完成，结果待就绪':reviewed?'本次运行已记录复核':'本次运行尚未复核',
      runId:run?.snapshot.runId||'',createdAt:run?.snapshot.createdAt||'',
    };
  }
  return {scope, summarize, isReviewed, caseResult};
})();
