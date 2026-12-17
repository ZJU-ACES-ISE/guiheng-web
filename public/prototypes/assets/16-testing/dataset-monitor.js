'use strict';
window.RegGaugeDatasetMonitor=(()=>{
  const W=RegGaugeTesting,esc=RegGaugeProjects.esc,$=id=>document.getElementById(id),states=new Map(),labels={car:'车辆',person:'行人',cyclist:'骑行者',background:'背景'};
  let provider=null,sampleOpener=null;
  const picture='assets/03-execution/road-scene-demo-041.png';
  const carlaFrame=(r,index)=>window.RegGaugeCarlaArchivePreview?.frameAt?.(r.snapshot.projectId,index);
  // With a CARLA keyframe shown, describe the keyframe rather than the demo sample's synthetic scene and labels.
  const caption=(r,x,line)=>{const frame=carlaFrame(r,x.index);return frame?.caption?frame.caption[line]:line===0?`${x.scene||'未登记场景'} · 真值 ${labels[x.gt]} / 预测 ${labels[x.pred]}`:x.file;};
  function state(r){
    const completed=W.completedUnits(r);
    if(!states.has(r.snapshot.runId))states.set(r.snapshot.runId,{unit:(completed.find(u=>!W.resultFor(r,u).passed)||completed[0])?.id,search:'',kind:'all',category:'all',cell:null,index:0,pred:true,truth:true,confidence:.5});
    const selected=states.get(r.snapshot.runId);if(!completed.some(u=>u.id===selected.unit))selected.unit=completed[0]?.id;
    return selected;
  }
  function unit(r){return W.completedUnits(r).find(u=>u.id===state(r).unit);}
  function progress(r,u){const p=W.unitProgress(r,u);return {...p,n:p.processed};}
  const sceneCategories=r=>window.RegGaugeCarlaArchivePreview?.sceneCategories?.(r.snapshot.projectId)||null;
  // Examples may only name categories mapped by both the dataset and the model, and present in the CARLA scene when its keyframes are shown.
  function categories(r){
    const mapped=new Set(Object.values(r.snapshot.data?.mapping||{})),model=Object.values(r.snapshot.modelBinding?.config?.mapping||{}),scene=sceneCategories(r);
    return Object.keys(labels).filter(k=>k!=='background'&&mapped.has(k)&&(!model.length||model.includes(k))&&(!scene||scene.includes(k)));
  }
  const categoryScope=r=>sceneCategories(r)?'本次类别映射且 CARLA 场景中存在的类别':'本次类别映射中的类别';
  const classOptions=r=>[['all','全部类别'],...[...categories(r),'background'].map(k=>[k,labels[k]])].map(([v,n])=>`<option value="${v}" ${state(r).category===v?'selected':''}>${n}</option>`).join('');
  // Explicit interaction fixtures. Never used as evaluation results or written into run evidence.
  function samples(r){
    const [first,second=first,third]=categories(r);if(!unit(r)||!first)return [];
    const types=[{kind:'TP',gt:first,pred:first,confidence:.94},{kind:'FN',gt:second,pred:'background',confidence:0},{kind:'FP',gt:'background',pred:first,confidence:.68},...(second!==first?[{kind:'CONFUSION',gt:second,pred:third||first,confidence:.76}]:[])];
    return W.inputSamplesFor(r,unit(r)).slice(0,Math.min(12,unit(r).n)).map((v,i)=>({...v,...types[(i+r.snapshot.units.findIndex(u=>u.id===unit(r).id))%types.length],index:i,unitId:unit(r).id}));
  }
  function rows(r){const s=state(r);return samples(r).filter(x=>(!s.search||[x.id,x.file,x.scene].join(' ').toLowerCase().includes(s.search.toLowerCase()))&&(s.kind==='all'||s.kind==='errors'&&x.kind!=='TP'||x.kind===s.kind)&&(s.category==='all'||x.gt===s.category||x.pred===s.category)&&(!s.cell||x.gt===s.cell[0]&&x.pred===s.cell[1]));}
  const tag=t=>({TP:'正确检测',FN:'漏检',FP:'误检',CONFUSION:'类别混淆'}[t]||t);
  function sampleGrid(r){const filtered=rows(r),cats=categories(r);return `<div class="dsm-sample-summary" role="status" data-dsm-categories="${cats.join()}">U${unit(r).id} · ${filtered.length} / ${samples(r).length} 条诊断交互样例 · 示例类别：${cats.map(k=>labels[k]).join('、')||'无'}（仅取${categoryScope(r)}）${state(r).cell?` · 矩阵条件：${labels[state(r).cell[0]]} → ${labels[state(r).cell[1]]}`:''}</div><div class="dsm-sample-grid">${filtered.map(x=>`<button class="dsm-sample-card" data-dsm-sample="${x.index}" data-dsm-sample-unit="${x.unitId}"><div class="dsm-thumbnail"><img src="${esc(carlaFrame(r,x.index)?.url||picture)}" data-carla-frame="${x.index}" data-fallback="${picture}" alt="${esc(carlaFrame(r,x.index)?.label||'道路图像示意底图')}"><span>${tag(x.kind)} · 示例</span></div><strong>${esc(x.id)}</strong><small data-carla-caption="${x.index}" data-carla-line="0">${esc(caption(r,x,0))}</small><small data-carla-caption="${x.index}" data-carla-line="1">${esc(caption(r,x,1))}</small></button>`).join('')||(samples(r).length?'<div class="flow-empty"><p>当前筛选没有匹配样例。</p><button data-dsm-reset>清除筛选</button></div>':cats.length?'<div class="flow-empty"><p>本次冻结清单没有可展示的样本记录。</p></div>':`<div class="flow-empty"><p>${sceneCategories(r)?'本次类别映射与 CARLA 场景没有共同的检测类别':'本次类别映射没有车辆、行人或骑行者'}，不生成诊断样例。</p></div>`)}</div>`;}
  function metrics(r){const u=unit(r),p=progress(r,u),status=!p.done?'待完整判定':p.result.passed===null?'未判定（仅结果）':p.result.passed?'示例通过':'示例未通过',tone=!p.done||p.result.passed===null?'amber':p.result.passed?'green':'red',rows=p.result?.metricResults||[];return `<div class="dsm-section-title"><h2>当前分析单元</h2><span class="flow-pill ${tone}">${status}</span></div><h3>${esc(u.label)} · U${u.id}</h3><p>${u.caseId} · 第 ${u.repeat} 轮 · 子种子 ${u.seed} · 模板 ${esc(u.templateVersion||'未记录')}</p><div class="dsm-metrics">${rows.map(m=>`<div><span>${esc(m.name)}</span><strong>${p.done?Number(m.value).toFixed(m.unit?.includes('比例')?3:1):'—'} ${esc(m.unit)}</strong><small>${m.threshold===null||m.threshold===undefined?'仅报告结果':`要求 ${m.direction==='min'?'≥':'≤'} ${m.threshold} ${esc(m.unit)}`}</small></div>`).join('')}<div><span>相对基准变化</span><strong>${p.done?p.result.drop+'%':'—'}</strong><small>${u.level?'与本用例干净基准配对':'基准单元'}</small></div></div><p class="dsm-count">纳入本单元 <b>${u.n} 条样本</b></p><p>${p.result?.passed===null?'没有已批准依据，本页面只展示指标和样本结果。':'单元状态只适用于本次配置范围。'}筛选和图层显示不改变单元结果。</p><details><summary>参数与判定依据</summary><p>${esc(u.parameterText)}。固定模型、数据版本、样本范围与评价协议后，与同轮次干净基准比较。</p><p>${rows.map(m=>`${esc(m.name)} ${m.direction==='min'?'最低要求（≥）':'最高上限（≤）'} · ${esc(m.unit)}`).join('；')}。${u.decisionMode==='approved'?`共同判定依据 ${esc(u.gateBasis)} · ${esc(u.gateVersion)}`:'未配置已批准门槛，技术判定为未判定'}。子种子派生规则 ${esc(u.seedDerivation||'历史快照')}。</p></details>`;}
  function chart(r){return `<div class="dsm-bars">${W.completedUnits(r).map(u=>{const p=progress(r,u),m=p.result?.metricResults?.[0],width=p.done&&m?.max?Math.max(0,Math.min(100,m.value/m.max*100)):0,value=p.done&&m?`${Number(m.value).toFixed(m.unit?.includes('比例')?3:1)} ${m.unit}`:'待计算';return `<button data-dsm-unit="${u.id}" aria-pressed="${unit(r).id===u.id}"><span>U${u.id} ${esc(u.label)} · 第 ${u.repeat} 轮 · ${esc(m?.name||'指标')}</span><i><b style="width:${width}%"></b></i><strong>${esc(value)}</strong></button>`}).join('')}</div><p class="dsm-note">点击单元查看其诊断样例；只展示已完成单元，不对不同指标简单平均。</p>`;}
  function matrix(r){const keys=[...categories(r),'background'],all=samples(r);return `<div class="dsm-matrix-scroll"><table class="dsm-matrix"><caption>U${unit(r).id} · 诊断样例矩阵 · 行为真值，列为预测</caption><thead><tr><th>真值 / 预测</th>${keys.map(k=>`<th>${labels[k]}</th>`).join('')}</tr></thead><tbody>${keys.map(gt=>`<tr><th>${labels[gt]}</th>${keys.map(pred=>{const n=all.filter(x=>x.gt===gt&&x.pred===pred).length;return `<td><button data-dsm-cell="${gt},${pred}" aria-pressed="${state(r).cell?.join(',')===gt+','+pred}" ${n?'':'disabled'} aria-label="真值${labels[gt]}、预测${labels[pred]}，${n}条示例" style="--cell:${n?'.14':'0'}">${n}</button></td>`}).join('')}</tr>`).join('')}</tbody></table></div><p class="dsm-note">仅统计本页 ${all.length} 条诊断交互样例。点击非零单元格筛选对应样例；不代表全量数据集的实测混淆矩阵。</p>`;}
  function render(r){
    if(r.snapshot.execution!=='dataset'||!W.completedUnits(r).length)return '';
    const s=state(r),all=samples(r),single=W.completedUnits(r).length===1;
    return `<section id="datasetAnalysis" aria-label="数据集结果分析">
    <section id="dsmDiagnosis" aria-label="样本诊断"><div class="panel dsm-dataset"><div class="dsm-section-title"><div><h2>样本诊断</h2><p>选择执行单元，筛选正确检测、漏检、误检与类别混淆</p></div><label class="dsm-analysis-picker">分析单元<select id="dsmUnit">${W.completedUnits(r).map(u=>`<option value="${u.id}" ${s.unit===u.id?'selected':''}>U${u.id} · ${u.caseId} · ${esc(u.label)} · 第 ${u.repeat} 轮</option>`).join('')}</select></label></div></div>
    <div class="dsm-layout"><div class="workspace-diagnosis-sidebar"><aside class="panel dsm-current" id="dsmMetrics">${metrics(r)}</aside><section class="panel dsm-panel"><details class="dsm-error-details"><summary>错误分布与样例定位</summary><div id="dsmMatrix">${matrix(r)}</div><button data-dsm-reset>清除矩阵选择</button></details></section></div><section class="panel dsm-inspection"><div class="dsm-section-title"><h3 id="dsmSampleHeading" tabindex="-1">样本列表</h3><span>交互样例 · 共用示意底图</span></div><div class="dsm-filter"><label><span class="sr-only">搜索样例</span><input id="dsmSearch" type="search" value="${esc(s.search)}" placeholder="样本编号、文件或场景"></label><label><span class="sr-only">诊断类型</span><select id="dsmKind">${[['all','全部诊断类型'],['errors','全部错误样例'],['TP','正确检测'],['FN','漏检'],['FP','误检'],['CONFUSION','类别混淆']].map(([v,n])=>`<option value="${v}" ${s.kind===v?'selected':''}>${n}</option>`).join('')}</select></label><label><span class="sr-only">类别筛选</span><select id="dsmClass">${classOptions(r)}</select></label><button data-dsm-reset>重置</button></div><div id="dsmSamples">${sampleGrid(r)}</div><p class="dsm-note">取本次冻结清单中的前 ${all.length} 个样本编号，使用合成诊断类型${carlaFrame(r,0)?'，图片为项目 CARLA 任务的关键帧截图（参考画面，非本样本输入）':'与示意图'}演示分析。尚未读取真实媒体及推理输出；样例数量不能用于推算单元指标。</p></section></div></section></section>`;
  }
  function markSelected(r){document.querySelectorAll('[data-result-unit]').forEach(row=>row.classList.toggle('selected',Number(row.dataset.resultUnit)===state(r).unit));}
  function mount(getRecord){provider=getRecord;if($('dsmMetrics'))markSelected(provider());}
  function refresh(){
    if(!provider||!$('dsmMetrics'))return;
    const r=provider(),panel=$('dsmMetrics'),wasOpen=panel.querySelector('details')?.open,focused=document.activeElement,activeUnit=focused?.dataset.dsmUnit;
    panel.innerHTML=metrics(r);if(wasOpen)panel.querySelector('details').open=true;if(focused?.tagName==='SUMMARY'&&!focused.isConnected)panel.querySelector('summary').focus({preventScroll:true});
    if($('dsmChart'))$('dsmChart').innerHTML=chart(r);$('dsmMatrix').innerHTML=matrix(r);
    if(activeUnit&&$('dsmChart'))$('dsmChart').querySelector('[data-dsm-unit="'+activeUnit+'"]')?.focus({preventScroll:true});
    markSelected(r);
  }
  function repaintSamples(){const r=provider();$('dsmSamples').innerHTML=sampleGrid(r);$('dsmSearch').value=state(r).search;$('dsmKind').value=state(r).kind;$('dsmClass').innerHTML=classOptions(r);$('dsmClass').value=state(r).category;document.querySelectorAll('[data-dsm-cell]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.dsmCell===state(r).cell?.join(','))));}
  function select(id){const r=provider();if(!W.completedUnits(r).some(u=>u.id===id)||!$('dsmUnit'))return;const s=state(r);if(s.unit!==id)Object.assign(s,{unit:id,search:'',kind:'all',category:'all',cell:null});$('dsmUnit').value=String(id);refresh();repaintSamples();window.dispatchEvent(new CustomEvent('reggauge-analysis-unit',{detail:{unit:id}}));}
  function detail(index){
    const r=provider(),s=state(r),all=samples(r),x=all.find(x=>x.index===index);if(!x)return;s.index=index;
    let dialog=$('dsmSampleDialog');if(!dialog){dialog=document.createElement('dialog');dialog.id='dsmSampleDialog';dialog.className='dsm-dialog';dialog.setAttribute('aria-labelledby','dsmSampleTitle');document.body.append(dialog);dialog.addEventListener('close',()=>{(sampleOpener?.isConnected?sampleOpener:$('dsmSearch'))?.focus({preventScroll:true});});}
    const filtered=rows(r),position=filtered.findIndex(v=>v.index===index);
    const box=(kind)=>kind==='person'||kind==='cyclist'?[87,24,2.8,7]:[43,26,13,10];
    const overlay=(kind,prediction)=>{const coords=prediction&&x.kind==='FP'?[66,32,12,10]:box(kind),[bx,by,bw,bh]=coords,color=prediction?'#56a9ff':'#27d9b0';return `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" fill="none" stroke="${color}" stroke-width=".5"/><text x="${bx}" y="${prediction?by+bh+3:by-1}" fill="${color}" stroke="#102538" stroke-width=".2" paint-order="stroke" font-size="2">${prediction?'预测':'真值'} ${labels[kind]}${prediction?' '+x.confidence:''} · 示例</text>`;};
    const boxes=(which)=>`<svg viewBox="0 0 100 56.25" aria-label="示例检测框"><g ${s.truth&&x.gt!=='background'?'':'hidden'}>${overlay(x.gt,false)}</g>${which==='current'?`<g ${s.pred&&x.pred!=='background'&&x.confidence>=s.confidence?'':'hidden'}>${overlay(x.pred,true)}</g>`:''}</svg>`;
    const open=dialog.open;
    dialog.innerHTML=`<header><div><small>样本诊断 · 示例图层</small><h2 id="dsmSampleTitle">${esc(x.id)} · ${tag(x.kind)}</h2></div><button data-dsm-close aria-label="关闭样本诊断">×</button></header><div class="dsm-dialog-body"><div class="dsm-layer-controls"><label><input id="dsmTruth" type="checkbox" ${s.truth?'checked':''}>显示真值示例</label><label><input id="dsmPred" type="checkbox" ${s.pred?'checked':''}>显示预测示例</label><label>预测显示阈值<input id="dsmConfidence" type="range" min="0" max="1" step=".05" value="${s.confidence}"><output>${s.confidence.toFixed(2)}</output></label></div><div class="dsm-image-pair">${[['base','原始输入 / 真值'],['current',unit(r).label+' / 预测']].map(([k,n])=>`<figure><figcaption>${esc(n)} · 示意</figcaption><div><img src="${esc(carlaFrame(r,index)?.url||picture)}" data-carla-frame="${index}" data-fallback="${picture}" alt="${esc(carlaFrame(r,index)?.label||'同一张道路示意图，未读取本样本真实图片')}">${boxes(k)}</div></figure>`).join('')}</div><p class="dsm-note">两侧使用同一张示意底图和合成示例框，未施加当前用例的真实扰动。显示阈值只控制预测框可见性，不重算执行单元指标或改变本次判定。</p><dl class="dsm-facts">${[['原始文件',x.file],['标注文件',x.annotation||'未登记'],['运行 / 单元',`${r.snapshot.runId} / U${unit(r).id}`],['样例问题',`${tag(x.kind)}：真值 ${labels[x.gt]}，预测 ${labels[x.pred]}`],['当前参数',unit(r).parameterText],['种子 / 判定',`${unit(r).seed} / ${unit(r).decisionMode==='approved'?(unit(r).metrics||[]).map(m=>`${m.name} ${m.direction==='min'?'≥':'≤'} ${m.threshold} ${m.unit}`).join('；'):'仅结果 / 未判定'}`]].map(([k,v])=>`<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl></div><footer><span>${position+1} / ${filtered.length} 条筛选样例</span><div><button data-dsm-prev ${position<=0?'disabled':''}>上一样例</button><button data-dsm-next ${position>=filtered.length-1?'disabled':''}>下一样例</button><button data-dsm-close>关闭</button></div></footer>`;
    if(!open){sampleOpener=document.activeElement;dialog.showModal();dialog.querySelector('[data-dsm-close]').focus();}
  }
  document.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b||b.disabled||!provider||!$('dsmMetrics'))return;const r=provider(),s=state(r);
    if(b.hasAttribute('data-dsm-close')){$('dsmSampleDialog').close();return;}
    if(b.hasAttribute('data-dsm-sample')){detail(Number(b.dataset.dsmSample));return;}
    if(b.hasAttribute('data-dsm-prev')||b.hasAttribute('data-dsm-next')){const filtered=rows(r),at=filtered.findIndex(v=>v.index===s.index),next=filtered[at+(b.hasAttribute('data-dsm-next')?1:-1)];if(!next)return;detail(next.index);$('dsmSampleTitle').setAttribute('tabindex','-1');$('dsmSampleTitle').focus({preventScroll:true});return;}
    if(b.dataset.dsmUnit){select(Number(b.dataset.dsmUnit));$('dsmDiagnosis').scrollIntoView({block:'start'});$('dsmUnit').focus({preventScroll:true});return;}
    if(b.dataset.dsmCell){s.cell=b.dataset.dsmCell.split(',');s.kind='all';s.category='all';s.search='';repaintSamples();$('dsmSampleHeading').scrollIntoView({block:'start'});$('dsmSampleHeading').focus({preventScroll:true});return;}
    if(b.hasAttribute('data-dsm-reset')){Object.assign(s,{search:'',kind:'all',category:'all',cell:null});repaintSamples();}
  });
  document.addEventListener('change',e=>{
    if(!provider||!$('dsmMetrics'))return;const s=state(provider()),id=e.target.id;
    if(id==='dsmUnit')select(Number(e.target.value));
    if(id==='dsmKind'||id==='dsmClass'){s[id==='dsmKind'?'kind':'category']=e.target.value;s.cell=null;repaintSamples();}
    if(['dsmTruth','dsmPred','dsmConfidence'].includes(id)){s[id==='dsmTruth'?'truth':id==='dsmPred'?'pred':'confidence']=id==='dsmConfidence'?Number(e.target.value):e.target.checked;detail(s.index);$(id).focus({preventScroll:true});}
  });
  // Scene categories settle once the CARLA keyframes have loaded (or failed and fell back to demo pictures).
  window.addEventListener('reggauge-carla-frames',()=>{
    if(!provider||!$('dsmSamples'))return;const r=provider(),shown=$('dsmSamples').querySelector('[data-dsm-categories]')?.dataset.dsmCategories;
    if(shown===undefined||shown===categories(r).join())return;
    Object.assign(state(r),{category:'all',cell:null});refresh();repaintSamples();if($('dsmSampleDialog')?.open)$('dsmSampleDialog').close();
  });
  document.addEventListener('input',e=>{if(e.target.id==='dsmSearch'){state(provider()).search=e.target.value;repaintSamples();}});
  return {render,mount,refresh,select};
})();
