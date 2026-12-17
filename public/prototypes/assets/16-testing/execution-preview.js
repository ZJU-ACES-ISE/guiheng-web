'use strict';
/* View-only execution preview. Demo media and overlays never enter run evidence. */
window.RegGaugeExecutionPreview=(()=>{
  const W=RegGaugeTesting,esc=RegGaugeProjects.esc,$=id=>document.getElementById(id),states=new Map();
  const road='assets/03-execution/road-scene-demo-041.png';
  let provider=null,activeRun='',control=null;
  function state(r){
    if(!states.has(r.snapshot.runId))states.set(r.snapshot.runId,{unit:'auto',source:'demo',paused:matchMedia('(prefers-reduced-motion: reduce)').matches,pred:true,truth:true,frame:null,time:0,error:false,blocked:false});
    return states.get(r.snapshot.runId);
  }
  const simulation=r=>r.snapshot.execution==='simulation';
  function observedUnit(r){
    const s=state(r),units=r.snapshot.units;
    return units.find(u=>String(u.id)===s.unit)||units.find(u=>!W.unitProgress(r,u).done)||units[units.length-1];
  }
  function frame(r){
    const u=observedUnit(r),p=u?W.unitProgress(r,u):null;
    if(!p||!p.processed)return null;
    const samples=r.snapshot.data.samples||[];
    return {unit:u.id,processed:p.processed,sample:samples[p.processed-1]||null};
  }
  function render(r){
    if(!r||!['RUNNING','PAUSED'].includes(r.runtime.run))return '';
    const s=state(r),sim=simulation(r),archive=RegGaugeCarlaArchivePreview.previewApplies(r),video=sim||archive;
    return `<section class="execution-preview" id="executionPreview" aria-labelledby="executionPreviewTitle">
      <div class="ep-heading"><div><h3 id="executionPreviewTitle">${sim?'场景预览':'最新处理样本'}</h3><span class="ep-demo-badge">${archive?'CARLA 归档录像':'演示画面'}</span></div><div class="ep-tools"><label class="sr-only" for="epSource">画面来源</label><select id="epSource"><option value="demo" ${s.source==='demo'?'selected':''}>${archive?'CARLA 归档录像':sim?'演示录像':'样本示例'}</option><option value="live" ${s.source==='live'?'selected':''}>${sim?'实时画面':'实际样本'} · 未连接</option></select><button id="epToggle" aria-pressed="${s.paused}">${s.paused?'继续画面':'暂停画面'}</button></div></div>
      <div class="ep-grid"><div class="ep-preview-column">
        <div class="ep-stage" id="epStage">
          ${video?`<video id="epVideo" muted loop playsinline preload="${archive?'auto':'metadata'}" ${archive?'':'poster="assets/03-execution/simulation-media/before.png"'} aria-label="${archive?'CARLA 归档参考录像':'道路场景演示录像'}"></video>`:`<div id="epSampleImage" class="ep-sample-image" hidden><img src="${esc(RegGaugeCarlaArchivePreview.frameAt(r.snapshot.projectId,0)?.url||road)}" data-carla-frame="0" data-fallback="${road}" alt="道路样本示意底图，非当前样本的真实媒体"><svg id="epOverlays" viewBox="0 0 1672 941" aria-label="示例预测与真值框" role="img"></svg></div>`}
          <div id="epEmpty" class="ep-empty"><strong>正在准备画面</strong></div>
          <div class="ep-stage-status" id="epFrameStatus"></div>
        </div>
        <div class="ep-caption"><strong id="epFrameName">等待输入处理</strong><span id="epFrameDetail"></span></div>
        ${video?`<p class="ep-note">${archive?'画面来自项目已归档的 CARLA 任务。本次执行进度按本地演示计划显示。':'前向 RGB · 循环播放演示录像，与本次仿真时间不对齐；逐帧预测与真值尚未接入。'}</p>`:`<div class="ep-layers" role="group" aria-label="样本显示图层"><label><input id="epPred" type="checkbox" ${s.pred?'checked':''}><i class="ep-pred-key" aria-hidden="true"></i>示例预测</label><label><input id="epTruth" type="checkbox" ${s.truth?'checked':''}><i class="ep-truth-key" aria-hidden="true"></i>示例真值</label><span>共用示意底图与合成框，不参与指标计算</span></div>`}
      </div><aside class="ep-observer" aria-label="执行监控">
        <label for="epUnit">观察单元</label><select id="epUnit"><option value="auto" ${s.unit==='auto'?'selected':''}>跟随当前执行</option>${r.snapshot.units.map(u=>`<option value="${u.id}" ${s.unit===String(u.id)?'selected':''}>U${u.id} · ${esc(u.label)} · 第 ${u.repeat} 轮</option>`).join('')}</select>
        <div class="ep-unit-heading"><strong id="epUnitName"></strong><span id="epUnitStatus" class="flow-pill neutral"></span></div><p id="epCaseName" class="ep-note"></p>
        <div class="ep-count"><span>${sim?'当前单元已处理帧数':'当前单元已处理样本'}</span><strong id="epUnitCount"></strong><progress id="epUnitProgress" aria-label="观察单元处理进度" max="1" value="0"></progress></div>
        <dl class="ep-stats"><div><dt>累计处理</dt><dd id="epTotal"></dd></div><div><dt>演示处理速度</dt><dd id="epRate"></dd></div><div><dt>画面状态</dt><dd id="epStatus"></dd></div></dl>
        <p class="ep-view-help" id="epHelp">暂停画面只停止预览刷新，测试继续执行。</p>
        <button class="flow-link" id="epAnalyze" data-analyze-unit="" disabled>单元完成后可${sim?'回放':'诊断'}</button>
        <p class="ep-note ep-evaluation">完整指标在单元完成后生成，预览不改变测试判定。</p>
      </aside></div><p class="ep-message" id="epMessage" role="status"></p>
    </section>`;
  }
  const text=(id,value)=>{const el=$(id);if(el&&el.textContent!==String(value))el.textContent=value;};
  function empty(title,note,action=''){
    const el=$('epEmpty'),html=`<span class="ep-empty-icon" aria-hidden="true">▧</span><strong>${title}</strong><p>${note}</p>${action}`;
    el.hidden=false;if(el.innerHTML!==html)el.innerHTML=html;
  }
  function overlay(s,f){
    const el=$('epOverlays');if(!el||!f)return;
    const key=[f.processed,s.pred,s.truth].join(':');if(el.dataset.key===key)return;el.dataset.key=key;
    const boxes=[[705,434,201,154,'车辆'],[315,438,216,133,'车辆'],[1450,433,38,82,'行人']];
    const shift=(f.processed%3-1)*6;
    el.innerHTML=boxes.map(([x,y,w,h,label],i)=>`${s.truth?`<rect x="${x}" y="${y}" width="${w}" height="${h}" class="ep-truth-box"/>`:''}${s.pred?`<rect x="${x+shift}" y="${y+shift}" width="${w}" height="${h}" class="ep-pred-box"/><rect x="${x+shift}" y="${y-29+shift}" width="${i===2?131:139}" height="29" class="ep-box-label"/><text x="${x+6+shift}" y="${y-9+shift}">示例${label} ${i===2?'0.88':'0.94'}</text>`:''}`).join('');
  }
  function refresh(force=false){
    if(!provider||!$('executionPreview'))return;
    const r=provider(),s=state(r),u=observedUnit(r);if(!u)return;
    const p=W.unitProgress(r,u),sim=simulation(r),mediaHold=r.runtime.demoHoldReason==='media';
    const running=r.runtime.run==='RUNNING'&&(!r.runtime.demoHold||mediaHold);
    const total=r.snapshot.units.reduce((n,x)=>n+x.n,0),processed=r.snapshot.units.reduce((n,x)=>n+W.unitProgress(r,x).processed,0);
    const seconds=W.progress(r.runtime)*r.runtime.duration/1000;
    text('epUnitName',`U${u.id} · ${u.label}`);text('epCaseName',`${u.caseName} · 第 ${u.repeat} 轮`);
    text('epUnitStatus',p.status);$('epUnitStatus').className='flow-pill '+(p.done?'green':p.status==='待执行'?'neutral':'amber');
    text('epUnitCount',`${p.processed} / ${u.n}`);$('epUnitProgress').max=u.n;$('epUnitProgress').value=p.processed;
    text('epTotal',`${processed} / ${total} ${sim?'帧':'条'}`);
    text('epRate',running&&seconds>0?`${(processed/seconds).toFixed(1)} ${sim?'帧':'条'}/秒`:'—');
    const archive=RegGaugeCarlaArchivePreview.previewApplies(r);
    const clip=archive?RegGaugeCarlaArchivePreview.forUnit(s.library,u).primary:null;
    if(archive)setArchiveClip(s,$('epVideo'),clip);
    const archiveUnavailable=archive&&!clip;
    const v=$('epVideo'),buffered=archive&&clip&&v?bufferedPercent(v):null;
    // Demo progress waits while the recording cannot play yet or has stalled, so the unit never finishes before the video shows.
    const buffering=archive&&!!clip&&!!v&&r.runtime.run==='RUNNING'&&s.source==='demo'&&!s.error&&!s.paused&&(v.readyState<3||s.stalled);
    if(control&&archive&&clip)control.media(buffering);
    const unavailable=s.source==='live'||s.error||archiveUnavailable;
    const supported=sim||r.snapshot.data.modality==='image'||!r.snapshot.data.modality;
    if(force||!s.frame||!s.paused)s.frame=frame(r);
    const f=s.frame,waiting=!f||(!s.paused&&f.unit!==u.id);
    const status=s.source==='live'?'未连接':s.error?'加载失败':archiveUnavailable?(s.archiveLoading?'正在读取录像':'暂无可播录像'):!supported?'暂无媒体':waiting&&!archive?'等待输入':r.runtime.run==='PAUSED'?'运行已暂停':buffering?'正在缓冲录像 '+(buffered??0)+'%':r.runtime.demoHold?'演示进度停留':s.paused?'画面已暂停':s.blocked?'等待播放':p.done&&!archive?'单元已完成':archive?'归档录像播放中':'预览中 · 演示';
    const waitingForUnit=!archive&&waiting;
    text('epStatus',status);text('epFrameStatus',status);
    document.querySelector('.ep-demo-badge').textContent=s.source==='live'?'尚未连接':archive?'CARLA 归档录像':'演示画面';
    $('epFrameStatus').hidden=unavailable||waitingForUnit||!supported;
    const toggle=$('epToggle');toggle.disabled=unavailable||waitingForUnit||!supported||r.runtime.run!=='RUNNING'||(!!r.runtime.demoHold&&!mediaHold)||(!archive&&p.done);
    toggle.setAttribute('aria-pressed',String(s.paused));text('epToggle',s.blocked?'播放画面':s.paused?'继续画面':'暂停画面');
    text('epHelp',r.runtime.run==='PAUSED'?'运行已暂停，继续运行后恢复预览。':buffering?'录像缓冲期间演示进度暂停推进，可播放后自动继续。':r.runtime.demoHold?'演示进度停留，点击上方“继续演示进度”后查看画面更新。':s.paused?'画面停留在暂停时刻，右侧进度仍随测试更新。':'暂停画面只停止预览刷新，测试继续执行。');
    const analyze=$('epAnalyze');analyze.disabled=!p.done;analyze.dataset.analyzeUnit=u.id;
    text('epAnalyze',p.done?`查看本单元${sim?'回放':'诊断'} ↗`:`单元完成后可${sim?'回放':'诊断'}`);
    if(s.source==='live')empty(sim?'尚未连接实时画面':'尚未连接实际样本',sim?'连接仿真画面后，可在执行中查看当前相机与检测结果。':'连接推理输出后，可在执行中查看最新处理样本及预测。',archive?'<button id="epUseDemo">返回归档录像</button>':'<button id="epUseDemo">返回演示预览</button>');
    else if(s.error)empty(archive?'CARLA 录像加载失败':'演示画面加载失败','可以重试加载画面。','<button id="epRetry">重新加载画面</button>');
    else if(archiveUnavailable){
      if(s.archiveError)empty('无法读取 CARLA 归档','请重试查询项目的仿真历史。','<button id="epRetry">刷新录像来源</button>');
      else if(s.archiveLoading)empty('正在读取 CARLA 归档录像','正在查询当前项目的仿真历史。');
      else empty('暂无可播放的 CARLA '+RegGaugeCarlaArchivePreview.nameForUnit(u)+'录像','任务录像归档后可在这里播放。','<button id="epRetry">刷新录像来源</button>');
    }
    else if(buffering&&v.readyState<2)empty('正在缓冲 CARLA 归档录像 '+(buffered??0)+'%','网络较慢时需要等待；录像可播放后演示进度自动继续。')
    else if(!supported)empty('当前样本暂无可视化媒体','当前仅有样本清单，尚未接入该类型的媒体预览。');
    else if(waitingForUnit)empty('等待该单元开始处理',`U${u.id} 的${sim?'场景':'样本'}预览将在处理开始后显示，测试按原计划执行。`);
    else $('epEmpty').hidden=true;
    if(sim||archive){
      v.hidden=unavailable||waitingForUnit;
      const play=running&&!s.paused&&(archive||!p.done)&&!unavailable&&!waitingForUnit&&!document.hidden;
      if(play&&v.paused&&!s.blocked&&v.readyState>=2)v.play().catch(()=>{if(v.isConnected){s.blocked=true;refresh();}});
      else if(!play&&!v.paused)v.pause();
      text('epFrameName',archive?(clip?RegGaugeCarlaArchivePreview.caption(clip):'CARLA 归档录像'):'前向 RGB · 道路感知演示');
      text('epFrameDetail',f?`U${f.unit} · ${f.processed} 帧已处理（演示进度）`:'等待场景输入');
    }else{
      const hasSample=!!f?.sample;
      $('epSampleImage').hidden=unavailable||waiting||!supported||!hasSample;
      if(!unavailable&&!waiting&&supported&&!hasSample)empty('样本清单中没有可预览记录','当前仅有处理计数，实际样本媒体与预测尚未接入。');
      for(const id of ['epPred','epTruth'])$(id).disabled=unavailable||waiting||!supported||!hasSample;
      if(hasSample)overlay(s,f);
      const carla=hasSample&&RegGaugeCarlaArchivePreview.frameAt(r.snapshot.projectId,f.processed-1),img=$('epSampleImage')?.querySelector('img');
      if(carla&&img&&img.getAttribute('src')!==carla.url){img.src=carla.url;img.alt=carla.label+'（CARLA 关键帧截图）';}
      text('epFrameName',s.source==='live'?'实际样本未连接':hasSample?`${f.sample.id} · 示例预览`:'等待样本记录');
      text('epFrameDetail',hasSample?`U${f.unit} · ${f.sample.file} · 第 ${f.processed} 条`:'样本处理后更新');
    }
  }
  function bufferedPercent(v){
    if(!Number.isFinite(v.duration)||v.duration<=0)return 0;
    let end=0;
    for(let i=0;i<v.buffered.length;i++)if(v.buffered.start(i)<=v.currentTime+0.5)end=Math.max(end,v.buffered.end(i));
    return Math.min(100,Math.round(end/v.duration*100));
  }
  function unmount(){
    const s=states.get(activeRun),v=$('epVideo');if(v){if(s)s.time=v.currentTime||0;v.pause();}
    provider=null;activeRun='';control=null;
  }
  function setArchiveClip(s,video,clip){
    const url=clip?.url||null;
    if(video.getAttribute('src')===url)return;
    if(s.playingArchive!==url){s.time=0;s.error=false;s.blocked=false;}
    s.playingArchive=url;
    if(url)video.src=url;
    else{video.pause();video.removeAttribute('src');video.load();}
  }
  function loadArchive(r,s,v,retry=false){
    s.archiveLoading=true;
    s.archiveError=false;
    RegGaugeCarlaArchivePreview.load(r,{retry}).then(media=>{
      if(!v.isConnected)return;
      s.library=media;
    },()=>{
      if(v.isConnected)s.archiveError=true;
    }).finally(()=>{
      if(v.isConnected){s.archiveLoading=false;refresh();}
    });
  }
  function mount(getRecord,mediaControl=null){
    if(!$('executionPreview'))return;
    provider=getRecord;control=mediaControl;const r=provider(),s=state(r);activeRun=r.snapshot.runId;
    const v=$('epVideo');
    if(v){
      v.muted=true;
      v.addEventListener('loadedmetadata',()=>{if(v.isConnected&&Number.isFinite(v.duration))v.currentTime=Math.min(s.time,Math.max(0,v.duration-.01));},{once:true});
      for(const event of ['loadeddata','canplay','progress'])v.addEventListener(event,()=>{if(v.isConnected)refresh();});
      v.addEventListener('waiting',()=>{if(v.isConnected){s.stalled=true;refresh();}});
      v.addEventListener('playing',()=>{if(v.isConnected){s.stalled=false;refresh();}});
      v.addEventListener('error',()=>{if(v.isConnected&&v.hasAttribute('src')){s.error=true;refresh();}});
      if(RegGaugeCarlaArchivePreview.previewApplies(r)){
        if(!s.library)loadArchive(r,s,v);
      }else{
        v.src=window.RegGaugeSimulationDemoUrl||'assets/03-execution/simulation-media/demo.webm';
      }
    }
    const img=$('epSampleImage')?.querySelector('img');if(img)img.addEventListener('error',()=>{if(img.isConnected){s.error=true;refresh();}});
    refresh();
  }
  document.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b||b.disabled||!provider||!$('executionPreview'))return;
    const s=state(provider());
    if(b.id==='epToggle'){s.paused=s.blocked?false:!s.paused;s.blocked=false;refresh();text('epMessage',s.paused?'已暂停画面，测试继续执行。':'已恢复预览。');}
    if(b.id==='epUseDemo'){s.source='demo';$('epSource').value='demo';refresh(true);}
    if(b.id==='epRetry'){
      s.error=false;s.blocked=false;
      const v=$('epVideo'),r=provider();
      if(v&&RegGaugeCarlaArchivePreview.previewApplies(r)&&!v.hasAttribute('src'))loadArchive(r,s,v,true);
      else if(v)v.load();
      else {const img=$('epSampleImage')?.querySelector('img');if(img)img.src=road;}
      refresh();
    }
  });
  document.addEventListener('change',e=>{
    if(!provider||!$('executionPreview'))return;const s=state(provider()),el=e.target;
    if(el.id==='epUnit'){s.unit=el.value;s.frame=null;refresh(true);}
    if(el.id==='epSource'){s.source=el.value;refresh(true);}
    if(el.id==='epPred'||el.id==='epTruth'){s[el.id==='epPred'?'pred':'truth']=el.checked;refresh();}
  });
  document.addEventListener('visibilitychange',()=>refresh());
  return {render,mount,unmount,refresh};
})();
