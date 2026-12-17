'use strict';

window.RegGaugeResultReview=(()=>{
  const labels={confirmed:'确认记录',needs_changes:'需处理',inconclusive:'无法确认'};
  const esc=value=>RegGaugeProjects.esc(value);
  const message=problem=>[problem?.message||'操作失败',problem?.code,
    problem?.traceId&&'追踪编号 '+problem.traceId].filter(Boolean).join(' · ');

  function create(live,runId,caseId,{onChange}={}){
    const {api,projectId,role,projectRole}=live;
    const node=document.createElement('section');
    node.className='panel flow-result-panel';
    node.id='liveResultReview';
    const owner=projectRole==='owner';
    let source=null,history=null,started=false,busy=false,error='',notice='',verdict='',note='';
    const reportUrl=()=>RegGaugeProjects.withUIVersion('reports.html?'+new URLSearchParams({project:projectId,run:runId,create:'1',kind:'result',role}));
    const current=()=>source?.reviews?.find(item=>item.caseId===caseId&&item.current===true);
    const results=()=>history?.reviews||[];
    function render(){
      const active=current();
      node.innerHTML=`<div class="flow-section-heading"><div><h2>负责人复核</h2>
        <p>${active?'当前结果 · '+esc(labels[active.verdict]||active.verdict)+' · 修订 '+esc(active.revision):'当前结果待负责人复核'}</p></div>
        <div class="actions"><button id="refreshResultReview" type="button" ${busy?'disabled':''}>刷新复核</button>
          ${active?.verdict==='confirmed'&&role!=='viewer'?`<a class="button-link" id="openResultReport" href="${esc(reportUrl())}">生成测试结果报告 ↗</a>`:''}</div></div>
        ${results().length?`<div class="flow-table-scroll"><table class="flow-table"><thead><tr><th>修订</th><th>复核意见</th><th>说明</th><th>独立复核</th></tr></thead>
          <tbody>${results().slice().sort((a,b)=>b.revision-a.revision).map(item=>`<tr><td>r${esc(item.revision)}</td>
            <td>${esc(labels[item.verdict]||item.verdict)}</td><td>${esc(item.note)}</td><td>${item.selfReview===false?'是':item.selfReview===true?'本人复核':'—'}</td></tr>`).join('')}</tbody></table></div>`:''}
        ${owner&&source&&history?`<form id="liveReviewForm" class="flow-subsection"><fieldset ${busy?'disabled':''}>
          <div class="flow-form-grid"><label class="flow-field"><span>复核意见</span><select id="liveReviewVerdict" required><option value="">请选择</option>
            ${Object.entries(labels).map(([value,label])=>`<option value="${value}" ${value===verdict?'selected':''}>${label}</option>`).join('')}</select></label>
            <label class="flow-field"><span>复核说明</span><textarea id="liveReviewNote" rows="3" maxlength="2000" required>${esc(note)}</textarea></label></div>
          <button type="submit" id="submitLiveReview" class="primary">提交负责人复核</button></fieldset></form>`:
          owner?'':'<p>项目负责人可提交最终复核。</p>'}
        <p role="status" id="liveReviewStatus">${esc(busy?'正在读取或提交…':notice)}</p>
        ${error?`<p role="alert" class="flow-errors">${esc(error)}</p>`:''}`;
    }
    async function read(){
      const [nextSource,nextHistory]=await Promise.all([api.reportSource(projectId,runId),api.reviews(runId,caseId)]);
      if(!nextSource.caseIds.includes(caseId)||nextHistory.runId!==runId||nextHistory.caseId!==caseId)throw Error('复核记录与当前运行不一致。');
      source=nextSource;history=nextHistory;
    }
    async function perform(action){
      if(busy)return;
      busy=true;error='';render();
      try{await action();}catch(problem){error=message(problem);}
      finally{busy=false;render();onChange?.();}
    }
    node.addEventListener('input',event=>{
      if(event.target.id==='liveReviewVerdict')verdict=event.target.value;
      if(event.target.id==='liveReviewNote')note=event.target.value;
    });
    node.addEventListener('click',event=>{
      if(event.target.closest('#refreshResultReview'))void perform(read);
    });
    node.addEventListener('submit',event=>{
      if(event.target.id!=='liveReviewForm')return;
      event.preventDefault();
      if(!owner||!source||!history||!Object.hasOwn(labels,verdict)||!note.trim())return;
      void perform(async()=>{
        const expectedRevision=Math.max(0,...results().map(item=>item.revision));
        try{
          const receipt=await api.review(runId,caseId,{verdict,note:note.trim(),expectedRevision,expectedResultSignature:source.resultSignature});
          notice='复核已提交 · 修订 '+receipt.revision;
          verdict='';note='';source=null;history=null;
          await read();
        }catch(problem){
          if([409,412].includes(problem.status)){
            await read();
            notice='已读取当前复核记录，请核对后重新提交。';
          }
          throw problem;
        }
      });
    });
    render();
    return {node,current,start(){if(!started){started=true;void perform(read);}}};
  }

  return {create};
})();
