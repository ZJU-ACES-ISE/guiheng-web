'use strict';
/* Submitted configuration is read from its run only, never revalidated against mutable registries. */
window.RegGaugeConfigurationSnapshot = (() => {
  const W=RegGaugeTesting,esc=RegGaugeProjects.esc;
  const pill=(text,tone='neutral')=>`<span class="flow-pill ${tone}">${esc(text)}</span>`;
  const facts=rows=>`<dl class="flow-confirm-facts snapshot-facts">${rows.map(([label,value,wide,adjustable])=>`<div class="${wide?'snapshot-fact-wide ':''}${adjustable?'snapshot-adjustable':''}"><dt>${esc(label)}${adjustable?'<span class="snapshot-adjustable-tag">可调整</span>':''}</dt><dd>${esc(value??'未记录')}</dd></div>`).join('')}</dl>`;
  const table=(label,headers,rows)=>`<div class="flow-table-scroll" tabindex="0" role="region" aria-label="${esc(label)}"><table class="flow-table"><caption class="sr-only">${esc(label)}</caption><thead><tr>${headers.map(h=>`<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(v=>`<td>${esc(v??'未记录')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const section=(title,body)=>`<section class="flow-subsection snapshot-section"><div class="flow-section-heading"><h2>${esc(title)}</h2>${pill('运行时快照')}</div>${body}</section>`;
  const sampleList=ids=>ids.length?`${ids.slice(0,10).join('、')}${ids.length>10?`…（共 ${ids.length} 条）`:''}`:'无';
  function classMappingRows(s){
    const data=s.data,dictionary=data.categoryDictionary||s.modelBinding?.categoryDictionary||W.categoryDictionary,caseNames=new Map((s.cases||[]).map(c=>[c.id,c.name]));
    return (data.classes||Object.entries(data.mapping||{}).map(([id])=>({id,name:id}))).map(item=>{
      const target=data.mapping?.[item.id];
      if(target===W.SPECIAL_MAPPING){
        const policies=Object.entries(data.specialHandling?.[item.id]||{}).filter(([caseId])=>caseNames.has(caseId)).map(([caseId,policy])=>{
          const label=policy.mode==='unknown'?'未知类（OOD 用例标注）':policy.mode==='ignore'?`按协议忽略：${policy.protocol||'未记录协议'}`:policy.mode==='block'?'阻止该用例执行':'未配置';
          return `${caseNames.get(caseId)||caseId}：${label}`;
        });
        return [item.id,item.name,policies.join('；')||'未记录逐用例处理'];
      }
      return [item.id,item.name,dictionary.find(category=>category.id===target)?.label||target||'未配置'];
    });
  }
  function modelMappingRows(s){
    const config=s.modelBinding?.config||{},dictionary=s.modelBinding?.categoryDictionary||W.categoryDictionary;
    return Object.entries(config.mapping||{}).map(([id,target])=>[id,target==='ignore'?`按契约忽略：${config.ignoreReason||'未记录依据'}`:dictionary.find(category=>category.id===target)?.label||target||'未配置']);
  }
  const editableSection=(title,body,step,reason)=>`<section class="flow-subsection snapshot-section"><div class="flow-section-heading snapshot-edit-heading"><div><h2>${esc(title)}</h2><p id="snapshotEditHelp">${esc(reason||'当前为只读快照；标有“可调整”的设置可进入配置页修改，启动后生效。')}</p></div><button class="primary" data-edit-snapshot-step="${step}" aria-describedby="snapshotEditHelp" ${reason?'disabled':''}><span aria-hidden="true">✎</span> ${step===4?'修改参数':title.startsWith('仿真')?'修改仿真场景':'修改数据与标注'}</button></div>${body}</section>`;
  function inputCheck(s){
    const d=s.workflowDraft,check=d.executionMode==='dataset'?d.dataset.check:d.simulation.check;
    const current=check?.fingerprint===W.inputFingerprint(d);
    return {check,current,label:!check?'未保留检查记录':!current?'检查记录与快照不匹配':check.ok?'检查通过（运行时）':'检查未通过（运行时）',tone:current&&check.ok?'green':'amber'};
  }
  function input(s,reason){
    const d=s.workflowDraft,data=s.data,sim=data.scene||d.simulation,check=inputCheck(s);
    let body;
    if(s.execution==='dataset'){
      body=editableSection('数据与标注快照',facts([
        ['数据集 / 版本',`${data.name} / ${data.version}`,false,true],['数据模态 / 任务',`${data.modality||'未记录'} / ${data.taskType||'未记录'}`],['数据与标注格式',data.format||'未记录'],['数据集编号',data.id],['统一类别字典版本',data.categoryDictionaryVersion||s.modelBinding?.categoryDictionaryVersion||'未记录'],['数据指纹',data.fingerprint],
        [data.ood?.assessment==='recognition'?'主数据清单选中 / 总样本':'纳入测试 / 总样本',`${data.selected} / ${data.total} 条`],['标注配对',`${data.samples.filter(x=>x.annotation).length} / ${data.samples.length} 条`],['类别映射确认',d.dataset.mappingConfirmed?'已确认':'未确认'],['特殊类别处理',Object.values(data.mapping||{}).includes(W.SPECIAL_MAPPING)?'存在逐用例未知类 / 忽略 / 阻止策略':'无']
      ]),3,reason);
      body+=`<div class="snapshot-input-grid">${section('样本与标注 · 只读清单',table('样本与标注快照',['样本 ID','输入文件','标注清单','场景'],data.samples.slice(0,5).map(x=>[x.id,x.file,x.annotation||'缺少标注',x.scene]))+'<p class="flow-help">展示前 5 条；文件与标注来自所选数据版本，需更换内容时选择或登记新版本。</p>')}${section('样本范围与类别映射',facts([
        ['数据划分',d.dataset.split==='all'?'全部划分':d.dataset.split,false,true],['样本范围',d.dataset.scope==='range'?`序号 ${d.dataset.start}–${d.dataset.end}`:d.dataset.scope==='valid'?'仅完整配对样本':'当前划分的全部样本',false,true],
        ['排除样本',(data.excludedIds||[]).join('、')||'无'],['排除原因',data.reason||'无',false,d.dataset.scope==='valid']
      ])+'<p class="snapshot-table-note">数据真值映射到平台统一类别；模型输出映射独立保留在模型契约。类别处理 <span class="snapshot-adjustable-tag">可调整</span></p>'+table('类别映射快照',['数据真值类别 ID','数据类别','统一类别 / 逐用例处理'],classMappingRows(s))+'<p class="flow-help">本地原型只保存未知类、协议忽略或阻止策略，不解析标注对象或逐样本过滤；启用特殊处理时不能形成合格结论。</p>')}</div>`;
    }else body=editableSection('仿真场景快照',facts([['仿真环境',sim.environment],['地图',sim.map,false,true],['场景模板',sim.scene,false,true],['天气档位',sim.weather,false,true],['车辆控制方式',sim.control],['同步步长',`${sim.fixedDelta} 秒`,false,true],['采样频率',`${sim.sensorHz} Hz`,false,true],['运行时长',`${sim.duration} 秒`,false,true],['采集帧数',data.total]]),3,reason);
    if(data.classMappings?.some(m=>m.datasetId!==data.id))body+=section('OOD 角色数据的独立类别映射',data.classMappings.filter(m=>m.datasetId!==data.id).map(m=>'<h3>'+esc(m.name)+' / '+esc(m.version)+'</h3><p>'+esc(m.confirmed?'已确认':'未确认')+' · '+esc(m.datasetId)+'</p>'+table('角色数据类别映射',['数据类别 ID','数据类别','统一类别 / 按用例处理'],classMappingRows({...s,data:{...data,...m}}))).join(''));
    if(data.ood){const status=data.ood.sampleStatus||{},outside=Object.entries(status).filter(([,v])=>v==='outside-reference'||v==='confirmed').map(([id])=>id),candidates=Object.entries(status).filter(([,v])=>v==='candidate').map(([id])=>id),inside=Object.entries(status).filter(([,v])=>v==='in-reference'||v==='known').map(([id])=>id),contract=s.modelBinding?.config||{},ref=data.ood.reference||{},type=data.ood.referenceType||'legacy-unknown',referenceLabel=ref.label||'旧版未记录参照依据类型',trainingStatus=type==='training-unknown'||type==='legacy-unknown'?'未知；不作训练分布外结论':'未核验；只相对于所选参照范围归类',ack=type==='training-unknown'?data.ood.trainingUnknownAcknowledged:data.ood.scopeAcknowledged;body+=section('OOD 参照范围与样本归类',facts([['参照依据类型',referenceLabel],['相对参照范围',ref.description||data.ood.legacyScopeNote||'旧版未记录参照范围'],['依据来源',ref.evidence||'未记录'],['训练分布状态',trainingStatus],['本次范围记录',ack?'已确认记录依据 / 未知状态':'未确认'],['模型输出能力',contract.oodOutput==='score'?`未知分数 ${contract.oodScoreField} · ${contract.oodScoreDirection}`:contract.oodOutput==='reject'?`拒识字段 ${contract.rejectField}`:'未提供未知分数 / 拒识输出'],['本次评价分支',type==='training-unknown'?'候选输入上的任务表现（不作 OOD 结论）':data.ood.assessment==='impact'?'相对于参照范围外样本的任务表现':data.ood.assessment==='recognition'?'未知分数 / 拒识能力':'回退流程'],['超出所选参照范围',`${outside.length} 条 · ${sampleList(outside)}`],['待确认候选样本',`${candidates.length} 条 · ${sampleList(candidates)}`],['属于所选参照范围',`${inside.length} 条 · ${sampleList(inside)}`]]));}
    if(data.ood?.recognitionPlan){const p=data.ood.recognitionPlan;body+=section('OOD 识别数据与阈值快照',facts([['评价粒度','整图 / 帧级'],['正负类','OOD 为正类，正常为负类'],['分数方向',p.scoreDirection],['判别方式',p.thresholdMode],['分数判别阈值',p.thresholdMode==='calibrate'?'待真实校准计算；当前仅保存方案':p.threshold??'未使用外部分数阈值'],['阈值来源',p.thresholdSource||'模型拒识或排序评价'],['校准目标正常误报率',p.thresholdMode==='calibrate'?p.targetFpr+'%':'不适用']])+table('三类数据范围',['数据角色','版本 / 划分','确认纳入','候选 / 排除'],['normal','ood','calibration'].map(role=>[({normal:'正常对照',ood:'OOD 测试',calibration:'独立校准'})[role],(p[role].datasetId||'未使用')+' / '+(p[role].version||'')+' / '+(p[role].split||''),p[role].samples.length,p[role].excluded.length]))+'<p class="flow-help">校准不进入最终测试指标；标签依据、导入冲突和抽检记录随运行配置保存。FPR@95TPR 为测试曲线基准工作点，不作部署阈值。</p>'+['normal','ood','calibration'].map(role=>'<details><summary>'+({normal:'正常对照',ood:'OOD 测试',calibration:'独立校准'})[role]+' · 已确认样本依据</summary>'+table('冻结样本归类依据',['样本 ID','输入 / 标注','归类依据','来源 / 复核人'],p[role].samples.map(sample=>{const v=data.ood.recognition?.reviews?.[sample.key]||{};return [sample.id,sample.file+' / '+(sample.annotation||'未登记'),v.basis||'未记录',(v.source||'')+' / '+(v.reviewer||'')];}))+'</details>').join('')+'<details><summary>导入、批量确认与抽检操作记录</summary><pre class="oodx-pre">'+esc(JSON.stringify(data.ood.recognition?.audit||[],null,2))+'</pre></details>');}
    body+=section(s.execution==='dataset'?'数据检查记录':'场景检查记录',`<div class="dataset-check-summary">${pill(check.label,check.tone)}<span>保留本次提交时的检查记录</span></div>`+(check.check?.items?.length?table('运行时输入检查',['检查项目','记录状态','检查说明'],check.check.items.map(x=>[x.name,x.ok?'通过':'待处理',x.detail])):'<p class="flow-help">此配置快照未保存逐项检查记录。</p>'));
    return body;
  }
  function content(record,step,reason){
    const s=record.snapshot,d=s.workflowDraft;
    if(step===1){const c=s.modelBinding?.config||{};return section('执行方式与模型快照',facts([['所属项目',s.projectName],['测试名称',s.taskName],['执行方式',W.modeLabel(s.execution)],['模型版本',`${s.modelName} ${s.modelLabel}`],['模型版本编号',s.modelVersion],['统一类别字典版本',s.modelBinding?.categoryDictionaryVersion||'未记录'],['模型契约来源 / 修订',`${s.modelName} ${s.modelLabel} · ${s.adapter}`],['输入与预处理来源',`${c.inputName||'未记录'} · ${c.shape||'未记录'} · ${c.layout||'—'} / ${c.color||'—'} · ${c.preprocess==='model'?'模型内部':'平台适配'} · ${c.resize||'—'} · ${c.normalization||'—'}`],['运行环境',s.modelBinding?.environment],['环境版本',s.modelBinding?.envRevision],['必要检查',s.modelBinding?.checkId],['样例预运行',s.modelBinding?.preRunId]])+'<p class="snapshot-table-note">模型输出标签映射到平台统一类别；数据真值映射见“数据与标注”快照。</p>'+table('模型输出类别映射',['模型标签 ID','平台统一类别 / 处理'],modelMappingRows(s)));}
    if(step===2)return section('测试用例快照',table('本次运行用例',['用例编号','用例名称','版本','参数模板','模板来源版本'],s.cases.map(c=>[c.id,c.name,c.version,c.template,c.templateVersion||s.templateVersion])));
    if(step===3)return input(s,reason);
    if(step===4){
      const overview=facts([['重复次数',d.repeat,false,true],['主随机种子',d.seed,false,true],['子种子派生规则',s.seedDerivation||'未记录'],['参数模板来源版本',s.templateVersion||'未记录'],['扰动等级',s.units.some(u=>u.level)?'按用例分别配置':'准确性测试，不启用扰动',false,s.cases.some(c=>c.id.startsWith('TC-ROB'))]]);
      const cases=s.cases.map(c=>{
        const cfg=c.configuration||{},defs=W.metricOptions(d,c),selected=cfg.selectedMetrics?.length?cfg.selectedMetrics:[defs.find(m=>m.name===cfg.metric)?.id||defs[0]?.id].filter(Boolean),metricRows=selected.map(id=>{const m=defs.find(x=>x.id===id);return m?[m.name,cfg.decisionMode==='approved'?`${m.direction==='min'?'≥':'≤'} ${cfg.thresholds?.[id]??'未记录'} ${m.unit}`:`${m.unit} · 仅结果`]:[id,'当前评价分支不适用'];}),rule=cfg.decisionMode==='approved'?`共同判定（全部满足）：${metricRows.map(([name,gate])=>`${name} ${gate}`).join('；')} · ${cfg.gateBasis} · ${cfg.gateVersion}`:'仅输出测试结果 / 未判定';
        const fieldRows=Object.entries(cfg.fields||{}).filter(([key,value])=>cfg.overrides?.[key]||String(value||'').trim()).map(([key,value])=>[key,value||'沿用模板默认值']);
        if(!fieldRows.length)fieldRows.push(['本次参数','沿用模板默认值']);
        const body=facts([['参数状态',cfg.configured?'已配置':'未记录完整配置'],['参数模板',c.template],['模板来源版本',c.templateVersion||s.templateVersion],['模型任务 / 用例分支',`${s.modelBinding?.taskType||'未记录'} / ${c.id.startsWith('TC-OOD')?d.ood?.assessment||'OOD':c.id}`],['指标来源版本',cfg.metricVersion||s.templateVersion],['判定方式',rule],['规则版本编号',cfg.ruleSnapshot?cfg.ruleSnapshot.id+' / V'+cfg.ruleSnapshot.version:'未绑定已确认规则'],['规则内容指纹',cfg.ruleSnapshot?.hash||'未登记'],['确认记录',cfg.ruleSnapshot?.confirmation?cfg.ruleSnapshot.confirmation.id+' · '+cfg.ruleSnapshot.confirmation.actor+' · '+cfg.ruleSnapshot.confirmation.at:'无'],['确认依据',cfg.ruleSnapshot?.confirmation?.evidence||'无'],['配置说明',cfg.note||'无',true]])+table('本条用例选择的指标与单位',['指标','门槛 / 结果口径'],metricRows)+'<p class="snapshot-table-note">通过要求所选指标全部满足各自门槛。用例参数 <span class="snapshot-adjustable-tag">可调整</span>；高级字段未覆盖时沿用模板值。</p>'+table('冻结用例参数',['参数','本次运行配置值'],fieldRows)+table('本条用例的扰动等级',['等级'],(cfg.levels||[]).map(l=>['L'+l]));
        return section(c.id+' · '+c.name,body);
      }).join('');
      return editableSection('参数与判定快照',overview,4,reason)+cases;
    }
    const pre=d.preflight,checked=pre?.fingerprint===W.preflightFingerprint(d);
    return section('已提交执行计划',facts([['运行编号',s.runId],['配置版本',s.configuration?`${s.configuration.id} / V${s.configuration.version}`:'历史配置（版本未登记）'],['来源运行',s.sourceRunId||'首次执行 / 未登记'],['提交时间',new Date(s.createdAt).toLocaleString('zh-CN')],['测试方式',W.modeLabel(s.execution)],['测试用例',`${s.cases.length} 条`],['执行单元',`${s.units.length} 个`],['启动前检查',checked?'提交时检查通过':pre?'检查记录与快照不匹配':'未保留检查记录']])+table('冻结执行单元',['用例 / 单元','输入条件','轮次','样本 / 帧数','指标 / 判定条件','子种子'],s.units.map(u=>[`${u.caseId} / U${u.id}`,u.label,u.repeat,u.n,(u.metrics||[{name:u.metric,unit:u.metricUnit||'',direction:u.metricDirection||'min',threshold:u.threshold}]).map(m=>`${m.name} ${m.threshold!==null&&m.threshold!==undefined?`${m.direction==='min'?'≥':'≤'} ${m.threshold} ${m.unit}`:'仅结果'}`).join('；')+(u.decisionMode==='approved'?` · ${u.gateBasis} ${u.gateVersion}`:` · 未判定`)+' · '+(u.metricVersion||'指标版本未记录'),`${u.seed} · ${u.seedDerivation||'未记录'}`])))+'<p class="flow-help">再次执行会复用本次配置与配置来源，自动检查后启动。</p>';
  }
  function render(record,step,editReason='当前仅可查看配置快照'){
    const s=record.snapshot,d=s.workflowDraft,order=d.caseLocked?[1,3,4,5]:[1,2,3,4,5],labels={1:'执行方式与模型',2:'测试用例',3:s.execution==='dataset'?'数据与标注':'仿真场景',4:'参数与判定',5:'已提交计划'},result=RegGaugeProjectOverview.caseResult(record,s.cases[0]?.id),check=inputCheck(s);
    const reviewed=s.cases.filter(c=>RegGaugeProjectOverview.isReviewed(record,c.id)).length,technical=record.runtime.run==='SUCCEEDED'?record.runtime.technical:result.technical,review=record.runtime.run!=='SUCCEEDED'?'—':reviewed===s.cases.length?'已复核':reviewed?'部分复核':'待复核';
    return `<nav class="flow-stepper" aria-label="运行配置快照">${order.map((value,i)=>`<button data-flow-step="${value}" ${value===step?'aria-current="step"':''}><span>${i+1}</span><b>${labels[value]}</b></button>`).join('')}</nav><div class="flow-layout" data-config-snapshot="${esc(s.runId)}"><section class="panel flow-main-panel"><div class="flow-step-content">${content(record,step,editReason)}</div><div class="flow-step-footer"><button id="previousStep" ${step===1?'disabled':''}>上一步</button><span>${order.indexOf(step)+1} / ${order.length} · 只读快照</span>${step<5?'<button id="nextStep" class="primary">查看下一步 →</button>':'<button data-show-run="run" class="primary">返回执行记录</button>'}</div></section><aside class="flow-aside snapshot-aside"><div class="snapshot-aside-heading"><h2>本次运行</h2>${pill(result.execution,result.executionTone)}</div>${facts([['运行编号',s.runId],['配置版本',s.configuration?`${s.configuration.id} / V${s.configuration.version}`:'历史配置（版本未登记）'],['来源运行',s.sourceRunId||'首次执行 / 未登记'],['所属项目',s.projectName],['模型版本',`${s.modelName} ${s.modelLabel}`],['数据 / 场景',s.data.name],['输入检查',check.label],['技术判定',technical],['复核状态',review]])}<p>展示本次运行提交时的配置与检查记录。</p></aside></div><p class="flow-bottom-note">交互演示 · 运行配置已冻结 · 指标与检查均为本地演示记录</p>`;
  }
  return {render};
})();
