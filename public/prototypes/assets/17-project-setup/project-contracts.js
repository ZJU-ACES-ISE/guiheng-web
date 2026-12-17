'use strict';
// Case-derived requirements are a plan. Only matching, current model validation
// records can satisfy a requirement; adding a case never creates a check result.
window.RegGaugeProjectContracts=(()=>{
 const M=RegGaugeModels,P=RegGaugeProjects,D=RegGaugeRegulations;
 const profiles={
  invocation:{name:'模型调用与运行资源',summary:'确认模型身份、调用入口与资源约束',types:[],supported:true,checks:[['模型身份与版本','固定模型摘要、版本与契约修订','identity'],['调用入口','镜像摘要、启动参数与超时','invocation'],['运行环境与资源','环境版本、CPU / GPU / 内存配额','resources']]},
  image:{name:'图像输入与预处理',summary:'图像尺寸、通道、归一化及预测输出格式',types:['detection','classification','segmentation','instance-segmentation','lane','tracking'],supported:true,checks:[['输入张量','输入字段、尺寸、布局和颜色通道','image'],['预处理边界','缩放、归一化及模型内 / 平台处理职责','preprocess'],['预测输出解析','输出解析器、类别及样本对应关系','parser']]},
  detection:{name:'2D 检测输出与类别映射',summary:'检测框、置信度、类别及坐标约定',types:['detection'],supported:true,checks:[['检测输出','boxes / scores / labels 字段及解析器','detection'],['坐标与类别映射','框坐标格式、类别 ID 与名称对应','mapping']]},
  classification:{name:'分类输出与标签映射',summary:'类别、分数、标签集合及背景类规则',types:['classification'],checks:[['分类输出','预测类别、各类分数或 logits'],['标签映射','类别 ID、类别名称、未知类与背景类']]},
  pointcloud:{name:'点云输入与 3D 输出',summary:'点特征、坐标系、3D 框及单位',types:['detection3d'],checks:[['点云输入','XYZ / intensity / ring / timestamp 字段及空帧规则'],['3D 预测输出','中心、尺寸、方向、置信度及坐标系']]},
  segmentation:{name:'语义分割与区域输出',summary:'像素标签、类别映射及掩码还原',types:['segmentation'],checks:[['掩码输出','语义标签图 / 概率图、分辨率和插值'],['类别与区域映射','像素类别、ignore 标签与可行驶区域定义']]},
  instance:{name:'实例分割输出',summary:'实例掩码、实例 ID、类别与分数',types:['instance-segmentation'],checks:[['实例输出','mask / polygon / RLE、类别与分数'],['实例关联','实例 ID 与检测框、类别一致性']]},
  lane:{name:'车道线输出与转换',summary:'点序列 / 曲线 / 栅格转换及坐标约定',types:['lane'],checks:[['车道线输出','点集、曲线或掩码的类型与坐标'],['评价转换','栅格化 / 二值 mask 的转换和阈值']]},
  tracking:{name:'时序输入与跟踪输出',summary:'帧序、目标 ID、轨迹状态与重置',types:['tracking'],checks:[['时序输入','sequence / frame / timestamp 与重置接口'],['跟踪输出','稳定 track_id、目标框、类别和轨迹状态']]},
  sensor:{name:'传感器故障与状态接口',summary:'传感器标识、有效性、故障与恢复状态',types:[],declared:true,checks:[['传感器身份','相机 / LiDAR ID、通道、标定与帧率','sensorIdentity'],['故障与恢复','缺失输入表示、有效性标志及状态输出','sensorFault']]},
  fusion:{name:'多传感器融合与时空对齐',summary:'多路输入、外参、时间戳与缺失模态',types:['fusion'],checks:[['多模态输入','相机和点云的顺序、维度及缺失掩码'],['时空对齐','标定矩阵方向、单位、时间戳与补偿规则'],['融合状态','缓存、陈旧标志、恢复及回退输出']]},
  query:{name:'黑盒查询接口',summary:'标签 / 分数返回、查询计数与异常处理',types:[],checks:[['查询输出','label / score 接口、批大小及查询回执'],['查询约束','次数上限、超时、重试与失败返回']]},
  gradient:{name:'白盒梯度与损失接口',summary:'梯度回传、损失定义及输入裁剪',types:[],checks:[['梯度接口','输入梯度、损失值、梯度形状及可微链路'],['攻击目标','定向 / 非定向目标映射及 clip 范围']]},
  control:{name:'闭环决策与车辆控制',summary:'观测、控制输出、同步步长与故障回退',types:['control'],checks:[['观测与控制','传感器 / 自车状态到转向、油门和制动'],['同步与超时','仿真 tick、调用周期、超时及安全回退'],['场景事件','碰撞、路线、制动和终止事件的记录接口']]},
  ood:{name:'OOD 分数与回退状态',summary:'异常分数语义、阈值方向及回退状态机',types:[],checks:[['OOD 输出','分数字段、方向、粒度及标签关联'],['回退接口','状态枚举、迁移事件、触发与响应超时']]},
  calibration:{name:'连续扰动与标定接口',summary:'请求值、生效值、标定版本和范围校验',types:[],checks:[['参数接口','连续参数名、单位、范围、精度和越界处理'],['标定证据','请求 / 实际值、标定数据版本和误差输出']]},
  sample:{name:'样例预运行与评价链路',summary:'用匹配的样例检查输入、输出与指标链路',types:[],supported:true,checks:[['必要检查依据','当前环境下的最新必要检查批次','check'],['样例链路','对应检查批次的样例输入、输出和标注配对','pre']]}
 };
 function profileIds(id){
  const ids=['invocation'];
  const acc={'01':['image','classification'],'02':['image','detection'],'03':['pointcloud'],'04':['image','segmentation'],'05':['image','instance'],'06':['image','segmentation'],'07':['image','lane'],'08':['image','classification'],'09':['image','classification'],'10':['image','detection'],'11':['image','tracking']};
  if(id.startsWith('TC-ACC-'))ids.push(...(acc[id.slice(-2)]||[]));
  else if(id.startsWith('TC-ROB-'))ids.push('image',...(id==='TC-ROB-18'?['calibration']:[]));
  else if(id.startsWith('TC-SEN-'))ids.push(...(['01','02'].includes(id.slice(-2))?['image']:['pointcloud']),'sensor');
  else if(id.startsWith('TC-FUS-'))ids.push('fusion','sensor');
  else if(id.startsWith('TC-ADV-'))ids.push('image',...(['02','03','04','05'].includes(id.slice(-2))?['detection']:[]),...(id==='TC-ADV-01'?['query']:['03','06','07','08'].includes(id.slice(-2))?['gradient']:[]));
  else if(id.startsWith('TC-SAFE-'))ids.push('control');
  else if(id==='TC-OOD-01')ids.push('ood');
  ids.push('sample');return ids;
 }
 function requirements(caseIds){
  const rows=new Map();
  for(const id of new Set(caseIds)){const c=D.catalog.find(c=>c.id===id);if(!c)continue;for(const key of profileIds(id)){if(!rows.has(key))rows.set(key,{id:key,...profiles[key],cases:[]});rows.get(key).cases.push({id,name:c.name});}}
  return [...rows.values()];
 }
 function record(binding){const x=binding&&M.get(binding.modelVersion),revision=x?.version.revisions.find(r=>r.id===binding.adapter);return {x,revision,cfg:revision?.config||x?.version.draft?.config||{}};}
 function matches(requirement,binding){return !requirement.types.length||requirement.types.includes(binding.taskType);}
 function currentValue(key,binding,validation){
  // Live check and pre-run state comes from the server option, not the local demo batch records.
  if(window.RegGaugeLive&&(key==='check'||key==='pre'))return [true,binding.ready?'服务器已确认样例链路可执行':'待在契约校验页运行样例'];
  if(key==='sensorIdentity'||key==='sensorFault'){
   const s=M.sensorContract?.(binding.project,binding.modelVersion),status=M.sensorContractStatus?.(s)||{};
   const missing={'black-frame':'像素域置黑后标准化','zero-tensor':'张量置零','no-frame':'不送帧并置无效标志'};
   if(!s){
    // Declarations are per model version; point out ones saved on another version of this project.
    const label=id=>(window.RegGaugeLive?.choices||[]).find(c=>c.modelVersion===id)?.modelLabel||M.get(id)?.version.label||id.slice(0,8);
    const elsewhere=(M.sensorContractVersions?.(binding.project)||[]).filter(item=>item.versionId!==binding.modelVersion&&item.complete).map(item=>label(item.versionId));
    if(elsewhere.length)return [false,`已保存在 ${elsewhere.join('、')}；本用例按 ${binding.modelLabel||'当前版本'} 校验`];
   }
   if(window.RegGaugeLive){
    if(!s)return [false,'尚未提交传感器声明'];
    const declaration=s.record?.declaration||{},fields=declaration.stateFields||{},missing=(s.check?.missingItems||[]).filter(item=>item.field!=='execution.adapter');
    if(key==='sensorIdentity')return [!!status.complete,`相机 ${declaration.cameraId||'—'} · 故障 ${declaration.faultStartSeconds??'—'} 秒起持续 ${declaration.faultDurationSeconds??'—'} 秒 · 恢复观察 ${declaration.recoveryObservationSeconds??'—'} 秒`];
    return [!!status.complete,status.complete?`有效性 ${fields.validityField} · 状态 ${fields.statusField}（${fields.normalStatus} / ${fields.faultStatus} / ${fields.recoveredStatus}）`:
      s.check?`服务器校验未通过：缺 ${missing.length} 项`:'等待服务器校验'];
   }
   if(key==='sensorIdentity')return [!!status.identity,s?`${s.sensorType==='lidar'?'LiDAR':'相机'} ${s.cameraId||'—'} · ${s.channel||'—'} · ${s.frameRate||'—'} Hz${s.calibration?' · 标定 '+s.calibration.name:''}`:'尚未填写传感器身份'];
   return [!!status.fault,s?`${missing[s.missingInput]||'—'} · 填充 ${s.blackFill??'—'} · ${s.notApplicable?'故障响应 / 回退不适用：'+(s.notApplicableReason||'—'):'有效性 '+(s.validityField||'—')+' · 状态 '+(s.statusField||'—')}`:'尚未填写故障与恢复接口'];
  }
  const {x,cfg}=record(binding),has=v=>v!==undefined&&v!==null&&String(v).trim()!=='';
  const values={
   identity:[has(x?.version.identity),[x?.version.identity,binding.adapter].filter(Boolean).join(' · ')],
   invocation:[has(cfg.imageDigest)&&has(cfg.args)&&Number(cfg.timeout)>0,`${cfg.image||'未填镜像'} · 超时 ${cfg.timeout??'—'} 秒`],
   resources:[has(cfg.environment)&&Number(cfg.cpu)>0&&Number(cfg.memory)>0,`${cfg.environment||'未选环境'} · CPU ${cfg.cpu??'—'} / GPU ${cfg.gpu??'—'} / 内存 ${cfg.memory??'—'} GB`],
   image:[has(cfg.inputName)&&has(cfg.shape)&&has(cfg.layout)&&has(cfg.color),`${cfg.inputName||'—'} · ${cfg.shape||'—'} · ${cfg.layout||'—'} / ${cfg.color||'—'}`],
   preprocess:[has(cfg.preprocess)&&has(cfg.resize)&&has(cfg.normalization),`${cfg.preprocess==='model'?'模型内处理':'平台预处理'} · ${cfg.resize||'—'} · ${cfg.normalization||'—'}`],
   parser:[has(cfg.outputParser),cfg.outputParser||'尚未配置解析器'],
   detection:[cfg.outputParser==='detections-v1'&&[cfg.boxes,cfg.scores,cfg.labels].every(has),[cfg.boxes,cfg.scores,cfg.labels].filter(Boolean).join(' / ')||'尚未配置输出字段'],
   mapping:[has(cfg.coordinates)&&Object.keys(cfg.mapping||{}).length>0,`${cfg.coordinates||'—'} · ${Object.entries(cfg.mapping||{}).map(([k,v])=>k+' → '+v).join('；')||'尚未配置类别映射'}`],
   check:[validation.check.passed,`${validation.check.label} · ${validation.check.record?.id||'尚无批次'}`],
   pre:[validation.pre.passed,`${validation.pre.label} · ${validation.pre.record?.id||'尚无批次'}`]
  };return values[key]||[false,'尚未登记此专用接口'];
 }
 function assess(requirement,binding){
  if(!binding)return {label:requirement.supported?'待关联模型':'接口待接入',tone:requirement.supported?'neutral':'amber',ready:false,reason:requirement.supported?'关联模型版本后检查契约与校验记录':'已列出专用要求，需接入相应模型接口与检查器',checks:requirement.checks.map(([name,expected])=>({name,expected,value:'尚未关联模型',label:'待配置'}))};
  const {revision}=record(binding),validation=M.validationState(revision),compatible=matches(requirement,binding);
  const supported=requirement.supported&&binding.taskType==='detection';
  // A live runtime-binding contract has no declaration fields; its protocol is registered and verified by the server.
  const live=!!window.RegGaugeLive,runtimeOnly=live&&!revision;
  // Declared requirements are satisfied by the per-model-version declaration from the contract page, not by server checks.
  if(live&&requirement.declared&&!binding.disabled&&compatible){
   const declared=requirement.checks.map(([name,expected,key])=>{const [present,value]=currentValue(key,binding,validation);return {name,expected,value,label:present?'服务器校验通过':'待填写',present};});
   return declared.every(c=>c.present)?{label:'声明已校验',tone:'green',ready:true,reason:'服务器已校验传感器声明；客户模型故障执行器尚未接通，不能运行客户模型。',checks:declared}:
    {label:'待填写',tone:'amber',ready:false,reason:`在 ${[binding.modelName,binding.modelLabel].filter(Boolean).join(' ')||'所关联模型版本'} 的契约校验页“02 输入输出与资源”填写传感器故障与状态接口。`,checks:declared};
  }
  const checks=requirement.checks.map(([name,expected,key])=>{let [present,value]=currentValue(key,binding,validation);
   if(!present&&(runtimeOnly||live&&binding.ready)&&key!=='check'&&key!=='pre'){present=binding.ready||runtimeOnly;value=binding.ready?'由运行绑定登记，服务器已验证':'由运行绑定登记';}
   return {name,expected,value,label:!compatible?'类型不匹配':!supported?'待扩展校验':!present?'待补齐 / 校验':binding.ready?(live?'已通过':'已通过（演示）'):live?'待运行样例':validation.check.passed&&key!=='pre'?'必要检查已通过':'待完成校验',present};});
  if(binding.disabled)return {label:'版本已停用',tone:'amber',ready:false,reason:binding.reason,checks};
  if(!compatible)return {label:'模型不匹配',tone:'amber',ready:false,reason:'此用例要求的任务类型与所选模型不一致',checks};
  if(!supported)return {label:'接口待接入',tone:'amber',ready:false,reason:'已列出专用接口要求；当前原型尚无对应校验记录',checks};
  if(live&&!binding.ready&&checks.every(c=>c.present))return {label:'待运行样例',tone:'amber',ready:false,reason:binding.reason||'在契约校验页运行样例，通过后由服务器确认可执行。',checks};
  if(!checks.every(c=>c.present))return {label:requirement.id==='sample'?validation.pre.label:'待补齐配置',tone:'amber',ready:false,reason:requirement.id==='sample'?validation.pre.detail:'需要补齐当前契约的输入输出或调用字段',checks};
  return {label:binding.ready?(live?'已通过':'已通过（演示）'):binding.status,tone:binding.ready?'green':'amber',ready:binding.ready,reason:binding.reason,checks};
 }
 // Prefer model versions that already carry this project's sensor declaration so automatic matching finds it.
 function declaredOn(binding){return !!window.RegGaugeLive&&!!M.sensorContractStatus?.(M.sensorContract?.(binding.project,binding.modelVersion))?.complete;}
 function resolve(project,requirement){
  const choices=M.bindingChoices(project.id),saved=project.contractBindings?.[requirement.id];
  const candidates=choices.filter(b=>matches(requirement,b)&&!b.disabled).sort((a,b)=>(requirement.declared?Number(declaredOn(b))-Number(declaredOn(a)):0)||Number(b.ready)-Number(a.ready)||Number(!!b.revision)-Number(!!a.revision));
  const binding=saved?choices.find(b=>b.modelVersion===saved.modelVersion&&b.adapter===saved.adapter):candidates[0];
  return {binding,automatic:!saved,...assess(requirement,binding),missing:!!saved&&!binding};
 }
 function bind(projectId,requirementId,modelVersion,adapter,role){
  if(role==='viewer')throw Error('当前角色只有查阅权限。');
  const project=P.get(projectId),requirement=profiles[requirementId];
  const binding=M.bindingChoices(projectId).find(b=>b.modelVersion===modelVersion&&b.adapter===adapter);
  if(!project||!requirement||!binding||binding.disabled||!matches(requirement,binding))throw Error('请选择本项目中类型匹配且未停用的模型版本。');
  return P.save({...project,contractBindings:{...project.contractBindings,[requirementId]:{modelVersion,adapter}}},projectId);
 }
 // A case must be satisfied by one exact model version and contract revision.
 // Never combine passing checks from different models into a passing case.
 function caseReadiness(project,caseId){
  const required=requirements([caseId]),choices=M.bindingChoices(project.id),key=b=>JSON.stringify([b.modelVersion,b.adapter]);
  const pinned=required.map(r=>project.contractBindings?.[r.id]).filter(Boolean),keys=[...new Set(pinned.map(key))];
  const conflict=keys.length>1,missing=keys.length===1&&!choices.some(b=>key(b)===keys[0]);
  const ranked=choices.filter(b=>!b.disabled).map(binding=>({binding,states:required.map(r=>({...assess(r,binding),requirement:r}))})).sort((a,b)=>
   Number(b.states.every(s=>s.ready))-Number(a.states.every(s=>s.ready))||
   (required.some(r=>r.declared)?Number(declaredOn(b.binding))-Number(declaredOn(a.binding)):0)||
   b.states.filter(s=>matches(s.requirement,b.binding)).length-a.states.filter(s=>matches(s.requirement,a.binding)).length||
   Number(b.binding.ready)-Number(a.binding.ready)||Number(!!b.binding.revision)-Number(!!a.binding.revision));
  const binding=keys.length===1?choices.find(b=>key(b)===keys[0]):conflict?null:ranked[0]?.binding;
  const states=required.map(r=>({...assess(r,binding),requirement:r})),blocked=states.find(s=>!s.ready);
  let ready=required.length>0&&!conflict&&!missing&&states.every(s=>s.ready),label='待校验',tone='amber',reason='';
  if(ready){label='已通过';tone='green';reason='必要检查与样例预运行均通过，匹配当前契约及环境。';}
  else if(conflict){label='关联待统一';reason='本用例的契约要求关联了不同模型或修订，请统一后校验。';}
  else if(missing){label='关联已失效';reason='已关联的模型或契约修订不可用，请重新关联。';}
  else if(!binding){reason='尚未关联匹配模型，请先登记模型并配置契约。';}
  else if(binding.disabled){label='版本已停用';reason=binding.reason;}
  else if(!required.every(r=>matches(r,binding))){label='模型不匹配';reason='当前模型不能满足此用例的任务类型要求。';}
  else if(required.some(r=>!r.supported&&!(window.RegGaugeLive&&r.declared))||binding.taskType!=='detection'){label='接口待接入';reason='此用例需要专用接口及检查器，当前校验记录尚未覆盖。';}
  else if(binding.status.includes('失败')){label='未通过';tone='red';reason=binding.status+'：'+binding.reason;}
  else if(binding.status==='需重检'){label='需重检';reason=binding.reason;}
  else if(['待预运行','预运行中','检查中'].includes(binding.status)){label=binding.status;reason=binding.reason;}
  else{reason=blocked?.reason||binding.reason||'需要完成契约检查。';}
  return {caseId,ready,label,tone,reason,binding,states,passed:states.filter(s=>s.ready).length,total:required.length,conflict,missing};
 }
 return {profiles,profileIds,requirements,record,matches,assess,resolve,bind,caseReadiness,declaredOn};
})();
