'use strict';
/* Video preview and run evidence are separate. This module never writes run snapshots. */
window.RegGaugeSimulationMonitor=(()=>{
  const W=RegGaugeTesting,esc=RegGaugeProjects.esc,base='assets/03-execution/simulation-media/';
  const states=new Map();let provider=null,activeRun='',captureOpener=null;
  const $=id=>document.getElementById(id);
  const time=t=>`${String(Math.floor((t||0)/60)).padStart(2,'0')}:${((t||0)%60).toFixed(1).padStart(4,'0')}`;
  function state(record){
    if(!states.has(record.snapshot.runId)){
      const completed=W.completedUnits(record),initial=completed.find(u=>!W.resultFor(record,u).passed)||completed[0];
      const archive=RegGaugeCarlaArchivePreview.applies(record);
      states.set(record.snapshot.runId,{unit:initial?.id,tab:'replay',
        src:archive?'':window.RegGaugeSimulationDemoUrl||base+'demo.webm',
        name:archive?'CARLA 归档录像':'道路感知演示片段',
        custom:false,time:0,rate:1,playing:false,duration:archive?0:8,compare:false,baselineSrc:'',baselineName:''});
    }
    return states.get(record.snapshot.runId);
  }
  const unitStatus=(r,u)=>W.unitProgress(r,u);
  function metrics(r){
    const s=state(r),u=r.snapshot.units.find(u=>u.id===s.unit)||r.snapshot.units[0],v=unitStatus(r,u),result=v.result,baseline=r.snapshot.units.find(x=>x.caseId===u.caseId&&x.repeat===u.repeat&&!x.level),baseResult=baseline&&unitStatus(r,baseline).result;
    const status=!result?'待完整判定':result.passed===null?'未判定（仅结果）':result.passed?'示例通过':'示例未通过',tone=!result||result.passed===null?'amber':result.passed?'green':'red';
    const metricRows=result?.metricResults||[],baseMetric=baseResult?.metricResults?.find(m=>m.id===metricRows[0]?.id),gate=metricRows.filter(m=>m.threshold!==null&&m.threshold!==undefined).map(m=>`${m.name} ${m.direction==='min'?'≥':'≤'} ${m.threshold} ${m.unit}`).join('；')||'未设置已批准门槛',verdict=result?.passed===null?'仅结果，无验收判定':!result?'当前单元未完成':result.passed?'全部指标达到已批准门槛':'至少一项指标未达到门槛';
    const metricHtml=metricRows.map(m=>`<div class="svm-metric-item"><span>${esc(m.name)}</span><strong>${result?`${Number(m.value).toFixed(m.unit?.includes('比例')?3:1)} ${esc(m.unit)}`:'—'}</strong><small>${m.threshold===null||m.threshold===undefined?'仅报告结果':`要求 ${m.direction==='min'?'≥':'≤'} ${m.threshold} ${esc(m.unit)}`}</small></div>`).join('');
    return `<div class="svm-panel-title"><h2>当前分析单元</h2><span class="flow-pill ${tone}">${status}</span></div><div class="svm-unit-title"><strong>${esc(u.label)}</strong><span>${u.caseId} / U${u.id} · 第 ${u.repeat} 轮 · 子种子 ${u.seed}</span></div><div class="svm-metric-grid">${metricHtml}<div><span>已处理输入</span><strong>${v.processed}</strong><small>计划 ${u.n} 帧 · 演示进度</small></div></div><div class="svm-threshold"><div><span>共同判定规则</span><b>${esc(gate)}</b></div><small>${u.decisionMode==='approved'?`依据 ${esc(u.gateBasis)} · ${esc(u.gateVersion)}`:'未配置已批准依据；该单元只输出结果，不作通过判定'}</small></div><div class="svm-threshold"><div><span>相对基准变化</span><b>${u.level?(result?`下降 ${result.drop}%`:'等待计算'):'基准单元'}</b></div><p>${baseMetric?`干净基准 ${Number(baseMetric.value).toFixed(baseMetric.unit?.includes('比例')?3:1)} ${baseMetric.unit}`:'按同用例、同轮次干净基准配对'}</p></div><div class="svm-verdict ${result?.passed===false?'failed':''}"><strong>${verdict}</strong><p>${!result?'运行结束前保留已处理数量，完整指标和判定等待计算。':result.passed===null?'缺少已批准门槛，本次只报告各项指标和相对变化。':'每项指标按各自单位和比较方向判定；一项不满足即不能判为通过。'}</p></div><details class="svm-rule"><summary>查看判定规则与参数来源</summary><p>${metricRows.map(m=>`${esc(m.name)} · ${esc(m.unit)} · ${m.direction==='min'?'下限 / ≥':'上限 / ≤'}${m.threshold===null||m.threshold===undefined?'':' '+m.threshold}`).join('；')}</p><p>依据 ${u.gateBasis||'无已批准判定依据'} · ${u.gateVersion||'未记录'}。参数模板 ${esc(u.templateVersion||'未记录')} · ${esc(u.parameterText)}；子种子 ${u.seed}，派生规则 ${esc(u.seedDerivation||'历史快照')}。</p><p>指标属于执行单元，不能作为视频当前帧的检测结果。</p></details>`;
  }
  function render(r){
    if(r.snapshot.execution!=='simulation'||!W.completedUnits(r).length)return '';
    const s=state(r),sim=r.snapshot.workflowDraft.simulation,archive=RegGaugeCarlaArchivePreview.applies(r);
    return `<section class="svm-workspace" id="simulationObservation" aria-label="仿真画面与单元指标">
    <section class="panel svm-media-panel"><div class="svm-panel-title"><div><h2>场景回放与诊断</h2><p>${archive?'查看项目归档的 CARLA 录像和本地演示指标':'选择单元，结合回放核查指标与判定'}</p></div><span class="flow-pill neutral" id="svmMediaKind">${archive?'CARLA 归档录像':'界面演示素材'}</span></div>
    <div class="svm-toolbar"><label>执行单元<select id="svmUnit">${W.completedUnits(r).map(u=>`<option value="${u.id}" ${s.unit===u.id?'selected':''}>U${u.id} · ${esc(u.label)} · 第 ${u.repeat} 轮</option>`).join('')}</select></label><button id="svmPick">打开本地录像</button><input id="svmFile" type="file" accept="video/*" aria-label="打开本地仿真录像" hidden></div>
    <div class="svm-tabs" role="group" aria-label="画面来源"><button data-svm-tab="replay" aria-pressed="${s.tab==='replay'}">录像回放</button><button data-svm-tab="live" aria-pressed="${s.tab==='live'}">实时画面 · 未连接</button></div>
    <div id="svmReplay" ${s.tab==='replay'?'':'hidden'}><div class="svm-view-choice"><span>${archive?'归档录像预览':'当前单元画面'}</span><button id="svmCompare"  aria-pressed="${s.compare}">${s.compare?'收起基准对照':'展开基准 / 扰动对照'}</button></div><div class="svm-compare-grid ${s.compare?'comparing':''}" id="svmCompareGrid"><div class="svm-video-wrap" id="svmVideoWrap"><video id="svmVideo" controls playsinline preload="metadata" ${archive||s.custom?'':`poster="${base}before.png"`} aria-label="${archive?'CARLA 归档录像预览':'当前单元录像预览'}" ${archive?'hidden':''}></video><span class="svm-source-mark" id="svmSourceMark" ${archive?'hidden':''}>当前单元 · 演示 / 预览</span></div><div class="svm-baseline" id="svmBaseline" ${s.compare?'':'hidden'}><strong id="svmBaselineTitle">干净基准 · 本地录像预览</strong><video id="svmBaselineVideo" controls playsinline preload="metadata" ${s.baselineSrc?'':'hidden'} aria-label="干净基准本地录像预览"></video><p id="svmBaselineName">${esc(s.baselineName||'尚未打开基准录像。选择同一用例、相同场景与种子的基准录像进行人工对照。')}</p><button id="svmPickBaseline">打开基准录像</button><input id="svmBaselineFile" type="file" accept="video/*" aria-label="选择干净基准录像" hidden><small>两段录像独立播放；未登记时间映射，暂不支持同步对齐。</small></div></div>
    ${archive?`<div id="svmArchiveEmpty" class="svm-live-empty"><h3 id="svmArchiveStatus" role="status">正在读取 CARLA 归档录像</h3><button type="button" id="svmRetryArchive" hidden>刷新录像来源</button></div>`:''}
    <div class="svm-controls"><button id="svmPlay">播放录像</button><button data-svm-step="-0.1" aria-label="录像后退 0.1 秒">−0.1 秒</button><button data-svm-step="0.1" aria-label="录像前进 0.1 秒">＋0.1 秒</button><label>倍速<select id="svmRate">${[.5,1,1.5,2].map(n=>`<option value="${n}" ${n===s.rate?'selected':''}>${n}×</option>`).join('')}</select></label><button id="svmCapture">截取当前画面</button><button id="svmFullscreen">全屏</button></div>
    <div class="svm-timeline"><label class="sr-only" for="svmSeek">录像时间定位</label><input id="svmSeek" type="range" min="0" max="${s.duration}" step="0.1" value="${s.time}"><output id="svmTime" for="svmSeek">${time(s.time)} / ${time(s.duration)}</output></div>
    <div class="svm-markers" aria-label="录像片段定位"><span>片段定位</span><button data-svm-position="0">起点</button><button data-svm-position="0.5">中点</button><button data-svm-position="1">结束前</button><small>片段位置，不代表测试事件</small></div>
    <p class="svm-media-note" id="svmSource">${esc(s.name)} · ${s.custom?'仅当前页面预览，不写入运行证据':archive?'参考录像 · 当前单元的指标来自本地演示':'8 秒素材，与本次 '+sim.duration+' 秒仿真配置不做时间对齐'}</p></div>
    <div id="svmLive" class="svm-live-empty" ${s.tab==='live'?'':'hidden'}><span aria-hidden="true">◉</span><h3>尚未连接 CARLA 实时画面</h3><p>真实接入后，这里展示仿真相机或观察者画面，并按仿真时间关联预测、真值与事件。</p><dl><div><dt>仿真环境</dt><dd>${esc(sim.environment)}</dd></div><div><dt>地图 / 相机</dt><dd>${esc(sim.map)} / 前向 RGB</dd></div><div><dt>视频流与逐帧标注</dt><dd>未接入</dd></div></dl><button data-svm-tab="replay">查看可播放的演示录像</button></div>
    <fieldset class="svm-overlays" disabled><legend>预测与真值图层 · 待接入逐帧数据</legend><label><input type="checkbox">模型预测框</label><label><input type="checkbox">仿真真值框</label><label><input type="checkbox">目标轨迹</label></fieldset>
    <p class="svm-media-note">尚未登记与当前录像配对的帧号、仿真时间和标注，图层暂不可用。演示素材内自带的标记不代表模型输出。</p><p id="svmMessage" class="svm-message" role="status"></p></section>
    <aside class="panel svm-metrics" id="svmMetrics">${metrics(r)}</aside></section>`;
  }
  function remember(){const v=$('svmVideo'),s=states.get(activeRun);if(v&&s){s.time=v.currentTime||0;s.rate=v.playbackRate;s.playing=!v.paused;}}
  function message(text){if($('svmMessage'))$('svmMessage').textContent=text;}
  function playerStatus(){
    const v=$('svmVideo'),s=states.get(activeRun);if(!v||!s)return;
    s.time=v.currentTime||0;s.playing=!v.paused;s.rate=v.playbackRate;
    if(Number.isFinite(v.duration)&&v.duration>0)s.duration=v.duration;
    const unavailable=!s.src||!!$('svmArchiveEmpty')&&!$('svmArchiveEmpty').hidden;
    $('svmPlay').disabled=unavailable;
    $('svmSeek').disabled=unavailable;
    $('svmFullscreen').disabled=unavailable;
    $('svmPlay').textContent=v.paused?'播放录像':'暂停录像';$('svmSeek').max=s.duration;$('svmSeek').value=s.time;$('svmTime').textContent=time(s.time)+' / '+time(s.duration);
    $('svmCapture').disabled=v.readyState<2||v.seeking;
  }
  function setVideo(s){
    const v=$('svmVideo');if(!v||!s.src)return;
    const targetTime=s.time,shouldPlay=s.playing;
    v.src=s.src;v.playbackRate=s.rate;
    if(s.custom||s.archiveSelection)v.removeAttribute('poster');
    else v.poster=base+'before.png';
    v.addEventListener('loadedmetadata',()=>{
      if(!v.isConnected)return;
      if(Number.isFinite(v.duration)&&v.duration>0)s.duration=v.duration;
      v.currentTime=Math.max(0,Math.min(targetTime,Math.max(0,s.duration-.01)));
      if(shouldPlay&&s.tab==='replay')v.play().catch(()=>message('点击播放录像开始预览。'));
      playerStatus();
    },{once:true});
    v.load();
  }
  function comparison(s){
    const video=$('svmBaselineVideo');
    const alternate=s.custom?null:s.archiveSelection?.alternate;
    const url=s.baselineSrc||alternate?.url;
    $('svmBaselineTitle').textContent=s.baselineSrc?'干净基准 · 本地录像预览':alternate?alternate.label:'对照录像';
    $('svmBaselineName').textContent=s.baselineName||(alternate?'同一 CARLA 归档任务的另一轮录像。':
      s.library?'当前项目暂无同一任务归档的基线和扰动录像。':'尚未打开基准录像。选择同一用例、相同场景与种子的基准录像进行人工对照。');
    if(s.compare&&url){
      video.hidden=false;
      if(video.getAttribute('src')!==url)video.src=url;
    }else{
      video.hidden=true;video.pause();
      if(!url&&video.hasAttribute('src')){video.removeAttribute('src');video.load();}
    }
  }
  function showArchiveStatus(text,allowRetry=false){
    const placeholder=$('svmArchiveEmpty');
    if(!placeholder)return;
    const visible=!!text;
    placeholder.hidden=!visible;
    $('svmArchiveStatus').textContent=text;
    $('svmRetryArchive').hidden=!allowRetry;
    $('svmVideoWrap').hidden=visible;
    $('svmVideo').hidden=visible;
    if(visible){$('svmVideo').pause();playerStatus();}
  }
  function showUnitArchive(record,s){
    const unit=record.snapshot.units.find(item=>item.id===s.unit);
    const selection=RegGaugeCarlaArchivePreview.forUnit(s.library,unit,s.compare);
    s.archiveSelection=selection;
    const clip=selection.primary,video=$('svmVideo');
    const url=clip?.url||'';
    if(s.src!==url){
      s.src=url;s.time=0;s.duration=0;s.playing=false;
    }
    comparison(s);
    if(!clip){
      if(video.hasAttribute('src')){video.pause();video.removeAttribute('src');video.load();}
      $('svmSource').textContent='右侧为本地演示单元的指标。';
      showArchiveStatus('当前项目暂无可播放的 CARLA '+RegGaugeCarlaArchivePreview.nameForUnit(unit)+'录像',true);
      return;
    }
    s.name=clip.label;
    $('svmMediaKind').textContent='CARLA 归档录像';
    $('svmSourceMark').textContent=s.name+' · 参考';
    $('svmSourceMark').hidden=false;
    $('svmSource').textContent=RegGaugeCarlaArchivePreview.caption(clip)+'。当前单元的指标来自本地演示。';
    showArchiveStatus('');
    if(video.getAttribute('src')!==url)setVideo(s);
    playerStatus();
  }
  function readArchive(record,s,element,retry=false){
    showArchiveStatus('正在读取 CARLA 归档录像');
    RegGaugeCarlaArchivePreview.load(record,{retry}).then(library=>{
      if(!element.isConnected||s.custom)return;
      s.library=library;
      if(retry&&element.error)element.removeAttribute('src');
      showUnitArchive(record,s);
    },()=>{
      if(element.isConnected&&!s.custom)showArchiveStatus('无法读取 CARLA 归档录像',true);
    });
  }
  function mount(getRecord){
    provider=getRecord;const r=provider();if(!r||r.snapshot.execution!=='simulation'||!$('svmVideo'))return;
    activeRun=r.snapshot.runId;markSelected(r);const v=$('svmVideo');
    ['timeupdate','play','pause','ratechange','durationchange','ended','loadeddata','canplay','seeking','seeked','waiting'].forEach(name=>v.addEventListener(name,playerStatus));
    const s=state(r),archive=RegGaugeCarlaArchivePreview.applies(r);
    v.addEventListener('error',()=>{
      if(!v.isConnected)return;
      if(archive&&!s.custom)showArchiveStatus('CARLA 归档录像加载失败',true);
      else message('视频无法播放，请确认格式是否受支持。');
    });
    if(archive&&!s.custom){
      if(s.library)showUnitArchive(r,s);
      else readArchive(r,s,v);
    }else{
      showArchiveStatus('');
      setVideo(s);
    }
    playerStatus();
    comparison(s);
  }
  function markSelected(r){document.querySelectorAll('[data-result-unit]').forEach(row=>row.classList.toggle('selected',Number(row.dataset.resultUnit)===state(r).unit));}
  function refresh(){
    if(!provider||!$('svmMetrics'))return;
    const r=provider(),panel=$('svmMetrics'),open=panel.querySelector('details')?.open,ruleFocused=document.activeElement===panel.querySelector('summary');
    panel.innerHTML=metrics(r);if(open)panel.querySelector('details').open=true;if(ruleFocused)panel.querySelector('summary').focus({preventScroll:true});markSelected(r);
  }
  function selectUnit(id){
    const r=provider();if(!W.completedUnits(r).some(u=>u.id===id)||!$('svmUnit'))return;
    const s=state(r);s.unit=id;
    if(s.library&&!s.custom)showUnitArchive(r,s);
    $('svmUnit').value=String(id);refresh();window.dispatchEvent(new CustomEvent('reggauge-analysis-unit',{detail:{unit:id}}));
    message(RegGaugeCarlaArchivePreview.applies(r)?'':'已切换执行单元指标；当前使用同一段界面演示录像，尚未关联该单元的真实录像。');
  }
  function seek(t){const v=$('svmVideo');if(!v||v.readyState<1){message('录像仍在加载，请稍后定位。');return;}v.pause();v.currentTime=Math.max(0,Math.min(t,Number.isFinite(v.duration)?Math.max(0,v.duration-.01):state(provider()).duration));playerStatus();}
  function capture(){
    const v=$('svmVideo');if(!v||v.readyState<2){message('请等待录像加载后再截取画面。');return;}
    try{
      v.pause();const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;c.getContext('2d').drawImage(v,0,0);
      const image=c.toDataURL('image/png'),s=state(provider());captureOpener=$('svmCapture');
      if(!$('svmCaptureDialog')){
        document.body.insertAdjacentHTML('beforeend','<dialog id="svmCaptureDialog" class="svm-capture-dialog" aria-labelledby="svmCaptureTitle"><header><h2 id="svmCaptureTitle">录像当前画面</h2><button data-svm-close aria-label="关闭录像截图">×</button></header><img id="svmCaptureImage" alt=""><p id="svmCaptureCaption"></p><footer><button data-svm-close>关闭</button><a id="svmCaptureDownload" class="svm-download">下载截图 PNG</a></footer></dialog>');
        $('svmCaptureDialog').addEventListener('close',()=>captureOpener?.isConnected&&captureOpener.focus({preventScroll:true}));
      }
      $('svmCaptureImage').src=image;$('svmCaptureImage').alt=s.name+'在 '+time(v.currentTime)+' 的画面';
      $('svmCaptureCaption').textContent=s.name+' · '+time(v.currentTime)+' · 预览截图，不属于已封存的运行证据';
      $('svmCaptureDownload').href=image;$('svmCaptureDownload').download='preview-'+activeRun+'-'+Math.round(v.currentTime*1000)+'.png';
      $('svmCaptureDialog').showModal();$('svmCaptureDialog').querySelector('[data-svm-close]').focus();
    }catch{message('当前来源不允许读取画面。可打开本地录像后重试截图。');}
  }
  document.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b||b.disabled)return;
    if(b.hasAttribute('data-svm-close')){$('svmCaptureDialog').close();return;}
    if(!$('svmVideo')||!provider)return;
    const v=$('svmVideo'),s=state(provider());
    if(b.dataset.svmTab){s.tab=b.dataset.svmTab;if(s.tab==='live'){v.pause();$('svmBaselineVideo').pause();}$('svmReplay').hidden=s.tab!=='replay';$('svmLive').hidden=s.tab!=='live';document.querySelectorAll('.svm-tabs [data-svm-tab]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.svmTab===s.tab)));return;}
    if(b.dataset.svmUnit){selectUnit(Number(b.dataset.svmUnit));return;}
    if(b.dataset.svmStep){seek(v.currentTime+Number(b.dataset.svmStep));return;}
    if(b.hasAttribute('data-svm-position')){seek(state(provider()).duration*Number(b.dataset.svmPosition));return;}
    if(b.id==='svmPlay'){if(v.paused)v.play().catch(()=>message('录像播放失败，请确认格式是否受支持。'));else v.pause();return;}
    if(b.id==='svmRetryArchive'){readArchive(provider(),s,v,true);return;}
    if(b.id==='svmPick'){$('svmFile').click();return;}
    if(b.id==='svmCompare'){s.compare=!s.compare;$('svmCompareGrid').classList.toggle('comparing',s.compare);$('svmBaseline').hidden=!s.compare;b.setAttribute('aria-pressed',String(s.compare));b.textContent=s.compare?'收起基准对照':'展开基准 / 扰动对照';if(s.library&&!s.custom)showUnitArchive(provider(),s);else comparison(s);return;}
    if(b.id==='svmPickBaseline'){$('svmBaselineFile').click();return;}
    if(b.id==='svmCapture'){capture();return;}
    if(b.id==='svmFullscreen'){$('svmVideoWrap').requestFullscreen?.().catch(()=>message('当前浏览器未允许全屏播放。'));}
  });
  document.addEventListener('change',e=>{
    const el=e.target;if(!provider||!$('svmVideo'))return;
    if(el.id==='svmUnit')selectUnit(Number(el.value));
    if(el.id==='svmRate'){$('svmVideo').playbackRate=Number(el.value);playerStatus();}
    if(el.id==='svmBaselineFile'&&el.files[0]){
      const file=el.files[0],s=state(provider());if(file.type&&!file.type.startsWith('video/')){message('请选择视频文件。');return;}
      if(s.baselineSrc)URL.revokeObjectURL(s.baselineSrc);
      s.baselineSrc=URL.createObjectURL(file);s.baselineName=file.name;
      comparison(s);
      message('基准录像仅用于当前页面的人工对照，不改变单元指标，也不登记为运行证据。');el.value='';
    }
    if(el.id==='svmFile'&&el.files[0]){
      const file=el.files[0],s=state(provider());if(file.type&&!file.type.startsWith('video/')){message('请选择视频文件。');return;}
      if(s.custom)URL.revokeObjectURL(s.src);
      Object.assign(s,{src:URL.createObjectURL(file),name:file.name,custom:true,time:0,playing:false,duration:0,tab:'replay'});
      $('svmSource').textContent=file.name+' · 仅当前页面预览，不写入运行证据；刷新后需重新选择。';
      $('svmReplay').hidden=false;$('svmLive').hidden=true;document.querySelectorAll('.svm-tabs [data-svm-tab]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.svmTab==='replay')));
      $('svmMediaKind').textContent='本地录像预览';
      $('svmSourceMark').textContent='本地录像 · 参考';
      $('svmSourceMark').hidden=false;
      showArchiveStatus('');
      setVideo(s);comparison(s);playerStatus();message('已打开本地录像。右侧指标仍属于原运行，不从此录像重新计算。');el.value='';
    }
  });
  document.addEventListener('input',e=>{if(e.target.id==='svmSeek')seek(Number(e.target.value));});
  return {render,mount,remember,refresh,select:selectUnit};
})();
