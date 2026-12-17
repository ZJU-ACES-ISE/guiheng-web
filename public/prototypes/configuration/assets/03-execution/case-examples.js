'use strict';
// Extra read-only UI fixtures for the bundled demo run; never change saved task snapshots.
window.RegGaugeCaseExamples={expand(source){
 if(source.taskId!=='TASK-DEMO-002'||source.runId!=='RUN-DEMO-002'||source.cases.length!==1||source.cases[0].id!=='c2'||source.units.length!==7)return source;
 const p=structuredClone(source);p.uiExamples=true;
 const picks=[['demo-noise',u=>u.method==='baseline'||u.method==='noise',4],['demo-brightness',u=>u.method==='baseline'||u.method==='brightness',2],['demo-low',u=>u.method==='baseline'||u.method==='noise'&&u.parameter===.02||u.method==='brightness'&&u.parameter===.9,3],['demo-high',u=>u.method==='baseline'||u.method==='noise'&&u.parameter===.08||u.method==='brightness'&&u.parameter===.5,0]];
 for(const [id,include,completed] of picks){
  const entry=RegGaugeKnowledge.all().find(e=>e.caseId===id);if(!entry)continue;
  p.cases.push({id,code:entry.code,name:entry.name,version:entry.version,knowledgeRef:entry.id,rule:entry.rule,m:.7,decay:15,exampleOnly:true,procedure:RegGaugeCaseProcedure.freeze({knowledgeRef:entry.id})});
  source.units.filter(include).forEach((u,i)=>p.units.push({...u,id:id+'-'+(i+1),caseId:id,caseName:entry.name,exampleOnly:true,sampleDone:i<completed,sampleProcessed:i<completed?u.n:i===completed&&completed>0?40:0}));
 }
 return p;
}};
