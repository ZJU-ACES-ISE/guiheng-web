'use strict';

window.RegGaugeOODContract=(()=>{
  const code='TC-OOD-01';
  const bindings=live=>(live.bindings||[]).filter(binding=>binding.projectId===live.projectId&&!binding.disabled);
  const meetsScope=binding=>binding?.reuseAllowed===true&&binding.sampleCount>=2;
  const isReady=binding=>meetsScope(binding)&&binding.readiness?.valid===true;
  const withParams=(page,params)=>RegGaugeProjects.withUIVersion(page+'?'+new URLSearchParams(params));
  function modelsURL(project,role,binding,option,from='project-cases'){
    const version=binding?.modelVersionId||option?.modelVersionId;
    const revision=binding?.adapterVersionId||option?.adapterVersionId;
    return withParams('models.html',{
      project,role,useCase:code,from,
      ...(version?{version,step:revision?'3':'1'}:{view:'list'}),
      ...(revision?{revision}:{}),
      ...(binding?.bindingId?{binding:binding.bindingId}:{}),
    });
  }
  function testingURL(project,role,bindingId){
    return withParams('testing.html',{project,role,case:code,view:'ood',...(bindingId?{binding:bindingId}:{})});
  }
  return {code,bindings,meetsScope,isReady,modelsURL,testingURL};
})();
