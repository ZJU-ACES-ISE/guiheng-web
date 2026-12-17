'use strict';
// Versioned display mappings for the two supported executable demo cases.
// A procedure is copied into a NEW submission; existing run snapshots are never rewritten.
window.RegGaugeCaseProcedure = (() => {
 const definitions={
  c1:[['config','核对输入与模型','模型、适配、输入范围及标注版本一致，核对记录可追溯。'],['inference','执行原始输入推理','完成本用例全部原始输入推理，保留标准化输出。'],['metrics-judge','计算指标并判定','按本次规则计算 mAP@0.50，并逐项对照必要门槛。'],['seal-review','封存并交付复核','指标与证据索引封存后，由授权人员复核。']],
  c2:[['baseline','执行无扰动基准','使用相同输入范围完成基准推理，保留匹配基准指标。'],['perturb','执行独立扰动','按实际执行计划分别施加扰动，保持与原始输入的对应关系。'],['metrics','计算指标与退化','每个单元计算 mAP，相对退化使用本用例同轮次基准。'],['judge-seal','判定并封存结果','同时满足适用的绝对指标与退化门槛，保留失败单元及证据。']]
 };
 function freeze(c){
  const ref=c.knowledgeRef||c.id,entry=window.RegGaugeKnowledge?.get(ref);
  if(!entry)return null;
  const map=definitions[entry.caseId];
  return {schema:'reggauge-case-procedure-v1',ref:entry.id,caseId:entry.caseId,version:entry.version,mappingVersion:'2026-09-11-v1',steps:entry.steps.map((description,i)=>({id:entry.code+'-S'+String(i+1).padStart(2,'0'),order:i+1,kind:map?.[i]?.[0]||'unmapped',name:map?.[i]?.[1]||'步骤 '+(i+1),description,expected:map?.[i]?.[2]||entry.expected}))};
 }
 function resolve(c){
  const p=c.procedure;
  if(p?.schema==='reggauge-case-procedure-v1'&&p.caseId===c.id&&(!c.knowledgeRef||p.ref===c.knowledgeRef)&&(!c.version||p.version===c.version)&&Array.isArray(p.steps)&&p.steps.length&&new Set(p.steps.map(s=>s.id)).size===p.steps.length&&p.steps.every(s=>typeof s.id==='string'&&typeof s.description==='string'&&typeof s.expected==='string'))return {procedure:p,source:'提交时的步骤快照',frozen:true};
  // Old demo snapshots did not store procedure versions. Identify this fallback explicitly.
  const ref=c.knowledgeRef||(c.version?window.RegGaugeKnowledge?.refFor(c.id,c.version):window.RegGaugeKnowledge?.refFor(c.id,'v1'));
  let mapped;try{mapped=ref&&freeze({knowledgeRef:ref});}catch{/* A damaged catalog must not replace a frozen run with another version. */}
  return {procedure:mapped||{steps:[]},frozen:false,source:p?'步骤快照无效，以下仅为版本参考':c.knowledgeRef||c.version?'按所引用版本展示；旧运行未保存步骤快照':'旧运行未记录步骤版本；以下为 v1 参考'};
 }
 return {freeze,resolve};
})();
