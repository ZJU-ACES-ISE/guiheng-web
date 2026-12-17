'use strict';

window.RegGaugeDatasetFlowView=(()=>{
  const esc=value=>RegGaugeProjects.esc(value);
  const path=(labels=['输入准备','基准 / 扰动测试','指标与失败样本'])=>
    `<div class="flow-aside-path">${labels.map(label=>`<span>${esc(label)}</span>`).join('<i aria-hidden="true">↓</i>')}</div>`;
  const radio=({name,value,title,version,note,selected,enabled=true,badge=true})=>
    `<label class="flow-model-option ${selected?'selected':''}"><input type="radio" name="${esc(name)}" value="${esc(value)}"
      ${selected?'checked':''} ${enabled?'':'disabled'}><span><strong>${esc(title)} <b>${esc(version||'')}</b></strong><small>${esc(note||'')}</small></span>
      ${badge?`<span class="flow-pill ${enabled?'green':'neutral'}">${enabled?'可用':'不可用'}</span>`:''}</label>`;
  function protocolDetails(binding){
    const p=binding?.protocol;
    if(!p)return null;
    const shape=Array.isArray(p.input_size)?p.input_size.join(' × '):p.input_size;
    return {
      input:[p.input_name,shape,[p.input_layout,p.color_space].filter(Boolean).join(' / ')].filter(Boolean).join(' · '),
      preprocessing:[p.resize_mode,p.scale!=null?`缩放系数 ${p.scale}`:''].filter(Boolean).join(' · '),
    };
  }
  async function samples(live,binding,datasetId){
    if(datasetId&&live.api.manifests){
      try{
        const manifests=await live.allPages(n=>live.api.manifests(live.projectId,n));
        const record=manifests.find(item=>item.projectId===live.projectId&&item.datasetVersionId===datasetId);
        if(record){
          const detail=await live.api.manifest(record.manifestId);
          if(detail.projectId===live.projectId&&detail.datasetVersionId===datasetId&&detail.samples?.length){
            return {rows:detail.samples,classes:detail.classes||[],registered:true};
          }
        }
      }catch{/* Some runtime bindings were registered before dataset manifests. */}
    }
    if(!binding)return {rows:[],classes:[]};
    const response=await live.api.oodSamples(binding.bindingId);
    if(response.bindingId!==binding.bindingId||binding.bindingSha256&&response.bindingSha256!==binding.bindingSha256)return {rows:[],classes:[]};
    return {classes:[],rows:(response.items||[]).map(row=>({
      id:row.sampleId,file:row.file||row.fileName||row.inputFile||row.previewUrl&&'已登记图像',
      annotation:row.annotation||row.annotationFile||Array.isArray(row.groundTruth)&&'已登记真值',
      split:row.split||row.metadata?.split,scene:row.scene||row.metadata?.scene,
    }))};
  }
  const table=(label,head,rows)=>`<div class="flow-table-scroll" tabindex="0" role="region" aria-label="${esc(label)}"><table class="flow-table">
    <thead><tr>${head.map(item=>`<th scope="col">${esc(item)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
  function samplePreview(rows,message='此数据版本暂未提供可预览的样本清单。'){
    return table('样本与标注配对预览',['样本 ID','输入文件','标注清单','场景'],
      rows.slice(0,5).map(row=>`<tr>${[row.id,row.file,row.annotation,row.scene].map(value=>`<td>${esc(value||'—')}</td>`).join('')}</tr>`).join('')||
      `<tr><td colspan="4">${esc(message)}</td></tr>`)+
      (rows.length?'<p class="flow-help">预览当前样本范围的前 5 条。</p>':'');
  }
  return {path,radio,protocolDetails,samples,table,samplePreview};
})();
