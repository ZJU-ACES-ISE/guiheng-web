'use strict';

window.RegGaugeReportBackend=(()=>{
  const $=id=>document.getElementById(id);
  const esc=value=>RegGaugeProjects.esc(value);
  const failure=error=>[error?.message||'操作失败',error?.code,error?.traceId&&'追踪编号 '+error.traceId].filter(Boolean).join(' · ');
  const reportPath=id=>'/api/v1/v3-reports/'+encodeURIComponent(id);
  const formats={html:'HTML',json:'JSON',pdf:'PDF',docx:'Word'};
  let choices=[], step=1, busy=false, reviewedSignature=null;
  const dialog=()=>$('reportConfigDialog');
  const selectedRun=()=>choices.find(item=>item.runId===$('liveReportRun').value);
  const outputs=()=>Array.from($('liveReportFormats').querySelectorAll('input:checked'),item=>item.value);

  function displayStep(next){
    step=next;
    dialog().querySelectorAll('[data-live-panel]').forEach(panel=>panel.hidden=Number(panel.dataset.livePanel)!==step);
    dialog().querySelectorAll('[data-live-step]').forEach(button=>{
      const index=Number(button.dataset.liveStep);
      if(index===step)button.setAttribute('aria-current','step');
      else button.removeAttribute('aria-current');
      button.disabled=busy||index>=step;
    });
    $('liveReportPrevious').hidden=step===1;
    $('liveReportNext').hidden=step===3;
    $('liveReportNext').disabled=busy||!selectedRun();
    $('createReport').hidden=step!==3;
    $('createReport').disabled=busy||!reviewedSignature;
    $('liveReportProgress').textContent='步骤 '+step+' / 3';
    $('reportConfigBody').scrollTop=0;
  }

  function configure(runId,project){
    const live=window.RegGaugeLive;
    if(live.role==='viewer'||busy)return;
    choices=RegGaugeTasks.read().tasks.flatMap(task=>task.runs).map(record=>record.server)
      .filter(run=>run&&run.status==='succeeded'&&(!project||run.projectId===project));
    const selected=runId?choices.find(run=>run.runId===runId):choices[0];
    const result=new URLSearchParams(location.search).get('kind')==='result';
    reviewedSignature=null;
    $('reportConfigTitle').textContent='生成测试报告';
    $('reportConfigBody').innerHTML=`<nav class="report-wizard-steps" aria-label="生成报告步骤">
      ${['选择来源','设置报告','检查并生成'].map((label,i)=>`<button type="button" data-live-step="${i+1}">${i+1}. ${label}</button>`).join('')}</nav>
      <section class="report-step-content" data-live-panel="1"><h3>1. 明确本次报告引用哪一次运行</h3>
      <label class="adapt-field">来源运行<select id="liveReportRun">
        ${!selected&&choices.length?'<option value="" selected>请选择已完成的运行</option>':''}
        ${choices.length?choices.map(run=>`<option value="${esc(run.runId)}" ${run===selected?'selected':''}>${esc(run.configurationName||run.snapshot?.configuration?.name||run.runId)}</option>`).join(''):'<option value="">暂无已完成的运行</option>'}
      </select></label><dl class="report-source-facts" id="liveReportSourceFacts"></dl></section>
      <section class="report-step-content" data-live-panel="2" hidden><h3>2. 设置名称、用途、范围与输出</h3>
      <div class="report-config-grid"><label class="full">报告名称<input id="reportTitleInput" type="text" required maxlength="200" value="${result?'测试结果报告':'测试诊断报告'}"></label>
      <label>报告类别<select id="liveReportKind"><option value="diagnostic">诊断报告</option><option value="result" ${result?'selected':''}>测试结果报告</option></select></label>
      <label>报告模板<input value="内部评估报告" readonly></label>
      <fieldset class="full"><legend>用例范围</legend><div id="liveReportRange"></div></fieldset>
      <fieldset class="full" id="liveReportFormats"><legend>输出方式</legend>${Object.entries(formats).map(([key,label])=>
        `<label><input type="checkbox" value="${key}" ${result||['html','json'].includes(key)?'checked':''}> ${esc(label)}</label>`).join('')}</fieldset></div></section>
      <section class="report-step-content" data-live-panel="3" hidden><h3>3. 检查生成条件与章节内容</h3>
      <dl class="report-source-facts" id="liveReportSummary"></dl><p id="liveGate" role="status"></p>
      <button type="button" id="liveRecheck" class="ghost">重新读取来源并检查</button></section>
      <p id="liveReportError" role="alert" class="report-config-error"></p>`;
    $('reportConfigForm').querySelector('footer').innerHTML=`<div class="report-wizard-footer"><span id="liveReportProgress"></span><div>
      <button type="button" data-config-close>取消</button><button type="button" id="liveReportPrevious">← 上一步</button>
      <button type="button" id="liveReportNext" class="primary">下一步 →</button><button id="createReport" type="submit" class="primary">确认生成报告</button></div></div>`;
    function refreshRange(){
      const run=selectedRun();
      const codes=run?.caseIds||run?.snapshot?.configuration?.selected||[];
      const full=$('liveReportKind').value==='result';
      $('liveReportRange').innerHTML=codes.length?codes.map(code=>
        `<label><input type="checkbox" value="${esc(code)}" checked ${full?'disabled':''}> ${esc(code)}</label>`).join(''):'所选运行的全部用例';
    }
    const refreshSource=()=>{
      const run=selectedRun();
      $('liveReportSourceFacts').innerHTML=run?`<div><dt>来源运行</dt><dd>${esc(run.runId)}</dd></div><div><dt>运行状态</dt><dd>已完成</dd></div>`:'';
      refreshRange();
      displayStep(1);
    };
    $('liveReportRun').onchange=refreshSource;
    $('liveReportKind').onchange=event=>{
      const isResult=event.target.value==='result';
      refreshRange();
      if(['','测试结果报告','测试诊断报告'].includes($('reportTitleInput').value))$('reportTitleInput').value=isResult?'测试结果报告':'测试诊断报告';
      $('liveReportFormats').querySelectorAll('input').forEach(item=>item.checked=isResult||['html','json'].includes(item.value));
    };
    function goBack(next){
      if(busy)return;
      reviewedSignature=null;
      $('liveReportError').textContent='';
      displayStep(next);
      (next===1?$('liveReportRun'):$('reportTitleInput')).focus();
    }
    $('liveReportPrevious').onclick=()=>goBack(step-1);
    dialog().querySelectorAll('[data-live-step]').forEach(button=>button.onclick=()=>goBack(Number(button.dataset.liveStep)));
    $('liveReportNext').onclick=()=>void submit();
    $('liveRecheck').onclick=()=>void check(false);
    refreshSource();
    dialog().showModal();
    $('liveReportRun').focus();
  }

  async function check(generate){
    if(busy)return;
    const live=window.RegGaugeLive, run=selectedRun();
    if(!run||live.role==='viewer')return;
    const title=$('reportTitleInput').value.trim();
    const kind=$('liveReportKind').value, selectedFormats=outputs();
    const fields=[...$('liveReportRange').querySelectorAll('input')];
    const selectedCases=fields.filter(item=>item.checked).map(item=>item.value);
    if(!title||!selectedFormats.length||(fields.length&&!selectedCases.length)){
      displayStep(2);
      $('liveReportError').textContent='请填写报告名称，选择用例范围和输出格式。';
      return;
    }
    const expected=reviewedSignature;
    reviewedSignature=null;busy=true;
    displayStep(3);
    $('liveReportSummary').innerHTML=[['报告名称',title],['来源运行',run.runId],['输出方式',selectedFormats.map(f=>formats[f]).join('、')]].map(([k,v])=>`<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('');
    $('liveGate').textContent='正在检查报告来源…';
    $('liveReportError').textContent='';
    const controls=[...dialog().querySelectorAll('[data-config-close], #liveReportPrevious, #liveRecheck')];
    controls.forEach(control=>control.disabled=true);
    const preventCancel=event=>event.preventDefault();
    dialog().addEventListener('cancel',preventCancel);
    try{
      if(live.projectId!==run.projectId||!live.scopedPage)await live.api.setProjectContext(run.projectId);
      const source=await live.api.reportSource(run.projectId,run.runId);
      if(!source.caseIds?.length)throw Error('服务器报告来源没有可用的用例。');
      const range=kind==='result'||!fields.length?source.caseIds:selectedCases;
      if(range.some(code=>!source.caseIds.includes(code)))throw Error('所选用例范围已变化，请返回选择来源。');
      const input={runId:run.runId,project:run.projectId,title,kind,template:'internal',
        formats:selectedFormats,range,expectedSourceSignature:source.sourceSignature};
      const gate=await live.api.reportCheck(input);
      if(!gate.allowed)throw Error((gate.issues||[]).map(issue=>issue.message||issue.code).filter(Boolean).join('。')||'报告来源检查未通过。');
      reviewedSignature=source.sourceSignature;
      $('liveGate').textContent='来源检查通过 · '+range.length+' 条用例';
      if(generate&&expected===reviewedSignature){
        $('liveGate').textContent='正在生成报告…';
        const report=await live.api.createReport(input);
        location.assign(RegGaugeReports.url({project:report.projectId,report:report.reportId,role:live.role}));
      }else if(generate){
        $('liveReportError').textContent='来源已更新，请核对后重新确认。';
      }
    }catch(problem){
      $('liveGate').textContent='';
      $('liveReportError').textContent=failure(problem);
    }finally{
      dialog().removeEventListener('cancel',preventCancel);
      controls.forEach(control=>control.disabled=false);
      busy=false;displayStep(3);
      ($('createReport').disabled?$('liveRecheck'):$('createReport')).focus();
    }
  }

  async function submit(){
    if(busy||window.RegGaugeLive.role==='viewer')return;
    if(step===1){
      if(selectedRun()){displayStep(2);$('reportTitleInput').focus();}
      return;
    }
    if(step===3&&!reviewedSignature)return;
    await check(step===3);
  }

  // A CARLA job is a separate run. Never add its frames to the frozen figure list or metrics.
  function blackoutSource(report){
    const source=report.document?.source, run=source?.execution;
    return report.kind==='result'&&report.range?.includes('TC-SEN-01')&&
      source?.configuration?.caseConfigs?.['TC-SEN-01']?.fields?.assessment==='sensor-blackout-dataset'&&
      run?.projectId===report.projectId&&run?.runId===report.runId&&Number.isFinite(Date.parse(run.finishedAt));
  }

  async function sceneRequest(read){
    try{return await read();}
    catch(error){
      if(error.status!==503&&error.code!=='REQUEST_CAPACITY_EXCEEDED'&&error.name!=='TypeError')throw error;
      await new Promise(resolve=>setTimeout(resolve,1500));
      return read();
    }
  }

  async function comparisonJob(live,report){
    const cutoff=Date.parse(report.document.source.execution.finishedAt);
    for(let page=1; ;page++){
      const data=await sceneRequest(()=>live.api.carlaJobs(report.projectId,page,AbortSignal.timeout(15000)));
      if(data.page!==page||!data.pageSize||!data.items?.length)return;
      const jobs=data.items.filter(job=>job.projectId===report.projectId&&job.caseId==='brake_camera_blackout'&&
        job.mode==='compare'&&job.status==='succeeded'&&job.collectionStatus==='ready'&&
        job.videos?.baseline&&job.videos?.perturb&&/^[a-zA-Z0-9_-]+$/.test(job.jobId)&&
        Date.parse(job.finishedAt)<=cutoff);
      if(jobs.length)return jobs.sort((a,b)=>Date.parse(b.finishedAt)-Date.parse(a.finishedAt))[0];
      if(!(page*data.pageSize<data.total))return;
    }
  }

  async function sceneFrame(live,job,run){
    const path='/api/v1/carla-jobs/'+job.jobId+'/keyframes';
    const archive=await sceneRequest(()=>live.request(path+'?run='+run));
    const item=archive.items?.find(frame=>frame.selection==='middle');
    if(!item||archive.jobId!==job.jobId||archive.run!==run||item.jobId!==job.jobId||item.run!==run||
      !/^[a-f0-9]{64}$/.test(archive.sourceVideoSha256)||item.sourceVideoSha256!==archive.sourceVideoSha256||
      !/^[a-zA-Z0-9_-]+$/.test(item.keyframeId)||item.imageUrl!==path+'/'+item.keyframeId+'/image'||
      !/^[a-f0-9]{64}$/.test(item.sha256)||!Number.isFinite(item.timeSeconds)||item.timeSeconds<0||
      !Number.isSafeInteger(item.sizeBytes)||item.sizeBytes<=0)throw Error('仿真截图信息不完整。');
    const file=await sceneRequest(()=>live.verifiedFile(item.imageUrl,item.sha256,item.sizeBytes));
    if(!/^image\/(jpeg|png)$/.test(file.type))throw Error('仿真截图格式不支持。');
    // Embed the verified bytes so the sandbox and the offline copy need no network access.
    const src=await new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(reader.result);
      reader.onerror=()=>reject(reader.error);
      reader.readAsDataURL(file);
    });
    const image=new Image();
    image.src=src;
    await image.decode();
    return {src,sha:item.sha256,time:item.timeSeconds.toFixed(2),label:run==='baseline'?'基准轮':'黑屏扰动轮'};
  }

  function addComparison(doc,chapter,job,frames){
    const panel=doc.createElement('aside');
    panel.id='carla-scenes';
    panel.setAttribute('aria-label','CARLA 仿真画面对照');
    panel.innerHTML=`<header><h3>CARLA 仿真画面对照</h3><span>TC-SEN-01 · 相机黑屏</span></header>
      <p>截图来自同项目的独立仿真，仅供场景参考，不计入本次数据集指标。时间为各自录像中的位置。</p>
      <div class="scene-grid">${frames.map(frame=>`<figure>
        <label for="scene-expand"><img src="${frame.src}" alt="${frame.label}，录像第 ${frame.time} 秒"></label>
        <figcaption><strong>${frame.label}</strong><span>${frame.time} 秒</span></figcaption>
      </figure>`).join('')}</div>
      <div class="scene-tools"><label><input type="checkbox" id="scene-expand"> 放大查看</label>
        <span>仿真任务 <code>${esc(job.jobId)}</code></span></div>
      <details><summary>截图来源与校验</summary>
        <p>仿真完成时间 ${esc(new Date(job.finishedAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'}))}（北京时间）</p>
        ${frames.map(frame=>`<p>${frame.label} SHA-256 <code>${frame.sha}</code></p>`).join('')}
        <p>这两张截图是补充资料，原报告的证据索引和校验值保持不变。</p>
      </details>`;
    chapter.after(panel);
    const original=[...chapter.parentElement.querySelectorAll('h3')].find(h=>h.textContent.trim()==='运行图片证据');
    if(original?.nextElementSibling?.matches('figure')){
      const details=doc.createElement('details'),summary=doc.createElement('summary');
      details.className='dataset-figures';
      details.append(summary);
      while(original.nextElementSibling?.matches('figure'))details.append(original.nextElementSibling);
      summary.textContent='原始运行图片证据（'+(details.children.length-1)+' 张）';
      original.remove();
      panel.after(details);
    }
    const jump=doc.createElement('a');
    jump.className='scene-jump';
    jump.setAttribute('href','#carla-scenes');
    jump.textContent='查看 CARLA 仿真画面对照 ↓';
    doc.querySelector('h1 + p')?.append(jump);
    const style=doc.createElement('style');
    style.textContent=`
      #carla-scenes,.dataset-figures{color:#22324a;margin:16px 0;font-size:14px;overflow-wrap:anywhere}
      #carla-scenes{border-top:2px solid #3264c9;padding:16px 0 0;break-inside:avoid;scroll-margin-top:16px}
      #carla-scenes header,#carla-scenes figcaption,.scene-tools{display:flex;align-items:center;gap:6px 14px;justify-content:space-between;flex-wrap:wrap}
      #carla-scenes h3{font-size:19px;margin:0;letter-spacing:.01em}
      #carla-scenes header span{font-weight:600;color:#325f9e;font-size:13px}
      #carla-scenes p{margin:6px 0;color:#52637a;line-height:1.7}
      .scene-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin:14px 0 10px}
      .scene-grid figure{margin:0;border:1px solid #dce3ed;border-radius:10px;overflow:hidden;break-inside:avoid}
      .scene-grid img{display:block;width:100%;height:auto;cursor:zoom-in}
      .scene-grid figcaption{padding:10px 12px;font-variant-numeric:tabular-nums;color:#586880}
      .scene-grid strong{color:#264974;font-size:15px}
      .scene-grid figure+figure strong{color:#944215}
      .scene-tools,#carla-scenes details{font-size:13px;color:#53657c}
      .scene-tools label,#carla-scenes summary,.dataset-figures summary,.scene-jump{cursor:pointer;color:#1e56ae}
      .scene-tools input{accent-color:#225dcc;margin:0 4px 0 0;vertical-align:middle}
      #carla-scenes details{margin-top:8px}
      .dataset-figures{border-block:1px solid #dce3ed;padding:12px 0}
      .dataset-figures figure{margin:14px 0}
      .scene-jump{display:inline-block;margin-inline-start:18px;font-size:14px;text-decoration:none}
      .scene-jump:hover{text-decoration:underline}
      @media screen{
        #carla-scenes:has(input:checked) .scene-grid{grid-template-columns:minmax(0,1fr)}
        #carla-scenes:has(input:checked) img{cursor:zoom-out}
      }
      @media screen and (max-width:600px){
        .scene-grid{grid-template-columns:minmax(0,1fr)}
        .scene-tools label{display:none}
        .scene-grid img{cursor:auto;pointer-events:none}
        .scene-jump{display:block;margin:8px 0 0}
      }
      @media print{.scene-tools label,.scene-jump{display:none}section:has(#carla-scenes){break-inside:auto}}
    `;
    doc.head.append(style);
  }


  async function show(reportId){
    const live=window.RegGaugeLive,P=RegGaugeProjects,main=$('main');
    const q=new URLSearchParams(location.search);
    const selectedProject=q.get('project');
    const back=RegGaugeReports.url({role:live.role,...(selectedProject?{project:selectedProject}:{})});
    const backLink=`<a class="button-link" href="${esc(back)}">← 返回报告列表</a>`;
    P.selectGlobal(selectedProject?'工作台':'结果与报告');
    main.innerHTML=`<section class="panel report-empty">${backLink}<p role="status">正在读取报告…</p></section>`;
    try{
      const report=await live.api.report(reportId);
      if(selectedProject&&report.projectId!==selectedProject)throw Error('报告不属于当前项目。');
      const allowed=report.formats.filter(format=>Object.hasOwn(formats,format));
      const run=P.withUIVersion('testing.html?'+new URLSearchParams({
        project:report.projectId,run:report.runId,view:'results',role:live.role,
      }));
      document.body.classList.toggle('is-project-report',!!selectedProject);
      const details=$('reportDetailDialog');
      const facts=entries=>`<dl class="report-source-facts">${entries.map(([key,value])=>`<div><dt>${esc(key)}</dt><dd>${esc(value??'暂无')}</dd></div>`).join('')}</dl>`;
      main.innerHTML=`${selectedProject?P.nav(selectedProject,'reports',live.role):''}
        <div class="report-preview-top"><div>${backLink}<h1 class="sr-only">${esc(report.title)}</h1></div>
        <div class="actions"><button type="button" data-live-detail="evidence">证据索引</button>
        <button type="button" data-live-detail="record">生成记录</button>
        <button type="button" class="primary" data-live-detail="download" ${allowed.length?'':'disabled'}>下载报告</button></div></div>
        <p id="liveReportPreviewStatus" role="status">正在读取服务器预览…</p>
        <div class="report-preview-layout"><nav class="report-toc" aria-label="报告章节"><h2>章节目录</h2></nav>
        <article class="report-paper"><iframe id="liveReportPreview" title="报告预览" sandbox="" hidden></iframe></article></div>`;
      let illustrated=null;
      const appendIllustrated=()=>{
        const slot=$('illustratedOption');
        if(!slot||!illustrated||!allowed.includes('html'))return;
        slot.innerHTML=`<button type="button" class="primary" data-live-format="illustrated">下载带图 HTML</button>
          <p>含 CARLA 场景参考，可离线查看。下方格式为服务器原件。</p>`;
      };
      const openDetail=kind=>{
        const titles={evidence:'证据索引',record:'生成记录',download:'下载报告'};
        $('reportDetailTitle').textContent=titles[kind];
        if(kind==='evidence'){
          $('reportDetailBody').innerHTML=facts([['报告编号',report.reportId],['来源运行',report.runId],
            ['来源签名',report.sourceSignature],['文档 SHA-256',report.documentSha256],['原始预览 SHA-256',report.htmlSha256]])+
            `<a href="${esc(run)}">查看来源运行 ↗</a>`;
        }else if(kind==='record'){
          $('reportDetailBody').innerHTML=facts([['报告名称',report.title],['生成版本',report.version],
            ['生成时间',report.createdAt?new Date(report.createdAt).toLocaleString('zh-CN'):'暂无'],
            ['生成状态',report.status],['上一版本编号',report.previousId]]);
        }else{
          $('reportDetailBody').innerHTML=`<div id="illustratedOption"></div><div class="actions">${allowed.map(format=>`<button type="button" data-live-format="${esc(format)}">下载 ${formats[format]}</button>`).join('')}</div>
            <p id="liveReportDownloadError" class="form-error" role="alert"></p>`;
          appendIllustrated();
        }
        $('reportDetailFooter').innerHTML='<button type="button" data-close>关闭</button>';
        details.showModal();
      };
      main.addEventListener('click',event=>{
        const opener=event.target.closest('[data-live-detail]');
        if(opener)openDetail(opener.dataset.liveDetail);
      });
      details.addEventListener('click',async event=>{
        if(event.target.closest('[data-close]')){details.close();return;}
        const button=event.target.closest('[data-live-format]');
        const format=button?.dataset.liveFormat;
        const withScenes=format==='illustrated'&&illustrated;
        const original=withScenes?'html':format;
        if(!allowed.includes(original)||button.disabled)return;
        button.disabled=true;
        const downloadError=$('liveReportDownloadError');
        downloadError.textContent='';
        try{
          // Keep the server permission check and verify the exact base file before exporting a copy.
          const file=await live.verifiedFile(reportPath(report.reportId)+'/downloads/'+encodeURIComponent(original),
            withScenes?report.htmlSha256:undefined);
          if(withScenes)live.download(illustrated,report.title+'-含CARLA场景参考.html');
          else live.download(file,report.title+'.'+format);
        }catch(problem){downloadError.textContent=failure(problem);}
        finally{button.disabled=false;}
      });
      try{
        const preview=await live.verifiedFile(reportPath(report.reportId)+'/preview',report.htmlSha256);
        const parsed=new DOMParser().parseFromString(await preview.text(),'text/html');
        const headings=[...parsed.querySelectorAll('h2')];
        headings.forEach((heading,index)=>{heading.id='report-section-'+(index+1);});
        const frame=$('liveReportPreview'),toc=main.querySelector('.report-toc');
        const status=$('liveReportPreviewStatus');
        const toFile=()=>new Blob(['<!doctype html>',parsed.documentElement.outerHTML],{type:'text/html;charset=utf-8'});
        let url=URL.createObjectURL(toFile());
        frame.name='verified-report-preview';
        frame.src=url;frame.hidden=false;
        function addLink(heading){
          const link=document.createElement('a');
          link.textContent=heading.textContent;
          link.href=url+'#'+heading.id;
          link.addEventListener('click',event=>{event.preventDefault();frame.src=link.href;});
          toc.append(link);
        }
        headings.forEach(addLink);
        if(!headings.length)toc.hidden=true;
        status.textContent='';
        let disposed=false;
        window.addEventListener('pagehide',event=>{
          if(!event.persisted){disposed=true;URL.revokeObjectURL(url);}
        });

        const chapter=headings.find(heading=>heading.textContent.trim().endsWith('证据与可追溯信息'));
        if(!chapter||!blackoutSource(report))return;
        async function showScenes(){
          status.textContent='正在读取 CARLA 仿真截图…';
          try{
            const job=await comparisonJob(live,report);
            if(!job){status.textContent='';return;}
            // Read one phase at a time. Only present a pair from the same archived job.
            const baseline=await sceneFrame(live,job,'baseline');
            const perturb=await sceneFrame(live,job,'perturb');
            if(disposed||!frame.isConnected)return;
            addComparison(parsed,chapter,job,[baseline,perturb]);
            illustrated=toFile();
            const previous=url,hash=new URL(frame.src).hash;
            url=URL.createObjectURL(illustrated);
            for(const link of toc.querySelectorAll('a'))link.href=url+link.hash;
            frame.src=url+hash;
            URL.revokeObjectURL(previous);
            appendIllustrated();
            status.textContent='';
          }catch{
            status.textContent='CARLA 截图暂不可用，已保留原报告。';
            const retry=document.createElement('button');
            retry.type='button';
            retry.textContent='重新加载截图';
            retry.addEventListener('click',showScenes,{once:true});
            status.append(retry);
          }
        }
        await showScenes();
      }catch(problem){$('liveReportPreviewStatus').textContent=failure(problem);}
    }catch(problem){
      main.innerHTML=`<section class="panel report-empty">${backLink}<p role="alert">${esc(failure(problem))}</p></section>`;
    }
  }

  return {configure,submit,show};
})();
