'use strict';
// Static, explicitly illustrative records. No infrastructure or credentials are contacted.
window.RegGaugeSystemData = (() => {
  const project = 'PRJ-DEMO-001';
  const roles = [
    {id:'admin', name:'平台管理员', user:'平台管理员 D', avatar:'D', note:'管理用户、资源及授权；业务操作需另授角色。'},
    {id:'lead', name:'测试负责人', user:'测试负责人 A', avatar:'A', note:'负责项目测试、阈值覆盖、最终复核与报告。'},
    {id:'engineer', name:'测试工程师', user:'测试工程师 B', avatar:'B', note:'配置与执行测试，添加结果说明。'},
    {id:'knowledge', name:'知识库管理员', user:'知识库管理员 E', avatar:'E', note:'维护与发布用例、方法和判定规则。'},
    {id:'viewer', name:'查看者', user:'只读查看者 C', avatar:'C', note:'查阅已授权内容，下载权限分别授予。'}
  ];
  const nodes = [
    {id:'NODE-DEMO-01',name:'视觉推理节点',host:'vision-gpu-01',kind:'GPU',state:'online',cpu:42,cpuCores:32,memory:68,memoryTotal:128,gpuUsed:1,gpuTotal:2,gpuModel:'GPU 24 GB × 2（示例）',slotsUsed:1,slotsTotal:2,heartbeat:'2026-09-10 10:24:32',runtime:'容器运行时 1.7 / Linux',agent:'执行代理 v0.3.2',capabilities:['图像推理','准确性','图像扰动'],reason:'采集样例正常，可供容器离线项目使用。',projects:[project],check:'已通过必要环境检查（演示）'},
    {id:'NODE-DEMO-02',name:'指标计算节点',host:'metrics-cpu-02',kind:'CPU',state:'online',cpu:26,cpuCores:16,memory:38,memoryTotal:64,gpuUsed:0,gpuTotal:0,gpuModel:'未配置 GPU',slotsUsed:1,slotsTotal:4,heartbeat:'2026-09-10 10:24:29',runtime:'容器运行时 1.7 / Linux',agent:'执行代理 v0.3.2',capabilities:['指标计算','结果封存','报告材料'],reason:'采集样例正常，仅提供 CPU 计算能力。',projects:[project],check:'已通过必要环境检查（演示）'},
    {id:'NODE-DEMO-03',name:'备用推理节点',host:'vision-gpu-03',kind:'GPU',state:'offline',cpu:null,cpuCores:32,memory:null,memoryTotal:128,gpuUsed:null,gpuTotal:2,gpuModel:'GPU 24 GB × 2（示例）',slotsUsed:null,slotsTotal:2,heartbeat:'2026-09-10 09:58:10',runtime:'容器运行时 1.7 / Linux',agent:'执行代理 v0.3.1',capabilities:['图像推理','图像扰动'],reason:'心跳已中断；当前负载未知，不计入可用资源。',projects:[project],check:'当前无法检查'}
  ];
  const users = roles.map((r,i)=>({id:'USER-DEMO-00'+(i+1),name:r.user,role:r.id,organization:'示例实验室',state:'active',projects:r.id==='admin'?['all']:[project],login:['2026-09-10 09:00','2026-09-10 09:12','2026-09-10 09:28','2026-09-09 16:40','2026-09-09 15:20'][i],auth:'平台账号（演示）'}));
  const permissions = [
    ['查看已授权项目','需另授业务角色','可用','可用','需另授业务角色','可用'],
    ['模型适配与项目执行','需另授业务角色','按授权可用','按授权可用','需另授业务角色','不可用'],
    ['项目阈值覆盖','需另授业务角色','允许项可改','只读','维护源规则','只读'],
    ['最终结果复核','需另授负责人角色','可用','不可用','需另授负责人角色','不可用'],
    ['用例与规则发布','需另授知识库角色','提交修订说明','不可用','可用','不可用'],
    ['系统资源与授权','可管理','业务摘要','业务摘要','业务摘要','授权摘要'],
    ['用户与操作日志','可查看','可查看','可查看','可查看','可查看'],
    ['报告 / 原始证据下载','分别授权','分别授权','分别授权','分别授权','分别授权']
  ];
  const storages = [
    {id:'STORAGE-DEMO-01',name:'测试输入库',alias:'test-inputs',kind:'对象存储',state:'online',used:1.2,total:4,access:'读取输入',projects:[project],purpose:'图像、标注及版本清单',checked:'2026-09-10 10:20',detail:'按项目授权选择数据版本；引用对象不暴露底层凭据。'},
    {id:'STORAGE-DEMO-02',name:'结果与证据库',alias:'result-evidence',kind:'对象存储',state:'online',used:2.6,total:4,access:'结果写入 / 授权读取',projects:[project],purpose:'指标、快照、日志及报告材料',checked:'2026-09-10 10:20',detail:'报告查看、报告下载与原始证据下载分别授权。'},
    {id:'STORAGE-DEMO-03',name:'历史归档库',alias:'archive',kind:'归档存储',state:'error',used:null,total:8,access:'授权读取',projects:[project],purpose:'归档结果与历史版本',checked:'2026-09-10 09:55',detail:'连接检查失败；容量使用情况未知，请联系管理员核查连接。'}
  ];
  const adapters = [
    {id:'PLUGIN-DEMO-01',name:'容器推理适配器',type:'模型框架',version:'1.0.0',state:'enabled',capability:'镜像摘要、输入清单与标准化输出',scope:'容器离线 / 目标检测',note:'平台执行插件。模型输入输出映射仍由各模型的契约修订单独保存。'},
    {id:'PLUGIN-DEMO-02',name:'图像与标注读取器',type:'数据格式',version:'1.0.0',state:'enabled',capability:'图像清单与目标检测标注',scope:'离线图像 / 标注版本',note:'执行前需核对样本 ID、标注覆盖和类别映射。'},
    {id:'PLUGIN-DEMO-03',name:'目标检测指标计算',type:'指标计算',version:'1.0.0',state:'enabled',capability:'mAP、Precision、Recall',scope:'标准化目标检测输出',note:'模型的验收阈值由所选规则版本决定。'},
    {id:'PLUGIN-DEMO-04',name:'图像扰动方法包',type:'扰动方法',version:'1.1.0',state:'enabled',capability:'噪声、亮度；单方法独立执行',scope:'准确性与鲁棒性测试',note:'此处只展示平台方法包版本；项目使用参数在项目快照中留存。'},
    {id:'PLUGIN-DEMO-05',name:'CARLA 开环连接器',type:'仿真平台',version:'待确认',state:'pending',capability:'能力登记占位',scope:'尚未接入实际仿真服务',note:'仅示意后续适配能力；不得视为当前容器原型已支持真实仿真执行。'},
    {id:'PLUGIN-DEMO-06',name:'技术报告模板',type:'报告模板',version:'v1',state:'enabled',capability:'八章技术测试报告',scope:'结果快照 / 复核版本',note:'原型生成本机 HTML；正式 PDF / DOCX 服务未接入。'},
    {id:'PLUGIN-DEMO-07',name:'旧版图像扰动方法包',type:'扰动方法',version:'1.0.0',state:'disabled',capability:'历史版本查阅',scope:'禁止新项目引用',note:'停用不改写历史项目所引用的版本。'}
  ];
  const logs = [
    ['2026-09-12 11:26:18','lead','项目配置保存','道路感知模型验证','PRJ-DEMO-001','success','项目名称、成员和测试类型已按当前草稿保存。','项目草稿','项目配置已保存'],
    ['2026-09-12 11:23:41','engineer','用例配置保存','基础准确性验证','CASE-DEMO-001','success','已固定样本范围、真值标注和规则版本，用于本项目后续运行。','待配置','待执行'],
    ['2026-09-12 11:20:05','engineer','运行启动','模型推理','RUN-DEMO-005','success','输入、模型版本和契约修订已冻结，按当前运行快照开始执行。','排队中','执行中'],
    ['2026-09-12 11:16:32','lead','报告生成','原始图像检测精度回归 · 内部评估报告','REPORT-DEMO-003','success','报告已按来源运行、复核记录和模板版本生成预览。','等待生成','预览就绪'],
    ['2026-09-12 11:12:47','knowledge','用例关联','道路图像噪声与亮度验证','CASE-DEMO-002','success','已关联项目内可执行用例版本，未修改知识库原始用例。','未关联','已关联 v1'],
    ['2026-09-12 11:08:19','lead','结果复核','基础准确性验证','RESULT-DEMO-003','success','已确认自动判定与复核说明，保留复核版本。','待复核','已复核 r1'],
    ['2026-09-10 10:24:10','lead','报告生成','技术测试报告','REPORT-DEMO-001','success','生成请求已完成，保留来源快照。','生成中','预览就绪'],
    ['2026-09-10 10:18:43','lead','结果复核','噪声与亮度鲁棒性验证','RESULT-DEMO-001','success','认可自动判定并填写复核依据。','待复核','已复核 r1'],
    ['2026-09-10 10:13:02','engineer','项目控制','目标检测组合测试','RUN-DEMO-001','success','暂停回执已确认，已完成单元保留。','执行中','已暂停'],
    ['2026-09-10 10:12:51','engineer','项目控制','目标检测组合测试','RUN-DEMO-001','unknown','指令已发出但回执待确认，后续应查询原请求。','执行中','待确认'],
    ['2026-09-10 10:05:36','viewer','报告导出','技术测试报告','REPORT-DEMO-001','denied','未获报告下载授权，本次未导出文件。','只读查看','导出被拒绝'],
    ['2026-09-10 09:58:10','admin','资源检查','备用推理节点','NODE-DEMO-03','failure','样例心跳中断，无法取得当前负载。','在线','离线'],
    ['2026-09-10 09:55:20','admin','存储检查','历史归档库','STORAGE-DEMO-03','failure','连接检查失败，容量数据未更新。','待检查','连接异常'],
    ['2026-09-10 09:48:11','admin','权限变更','测试输入库授权','STORAGE-DEMO-01','success','登记项目授权范围，未向界面返回连接凭据。','未授权','项目读取'],
    ['2026-09-10 09:40:26','knowledge','用例发布','基础准确性演示用例','CASE-ACC-001','success','同一管理员编写、评审和发布，分别留痕。','待发布','已发布 v2'],
    ['2026-09-10 09:32:08','engineer','配置变更','道路目标检测模型','MODELVER-DEMO-001','success','冻结适配配置修订，后续检查使用固定配置。','修订草稿','已冻结 r1'],
    ['2026-09-10 09:28:15','engineer','登录','平台账号','USER-DEMO-003','success','平台账号认证完成（示例）。','未登录','已登录'],
    ['2026-09-09 16:42:38','admin','权限变更','原始证据下载','USER-DEMO-005','success','未授予原始证据下载；报告查看与下载分别配置。','报告只读','报告只读']
  ].map((x,i)=>({id:'AUDIT-DEMO-'+String(i+1).padStart(4,'0'),at:x[0],actor:x[1],action:x[2],object:x[3],objectId:x[4],result:x[5],reason:x[6],before:x[7],after:x[8],project,request:'REQ-SYS-DEMO-'+String(i+1).padStart(4,'0')}));
  return {roles,nodes,users,permissions,storages,adapters,logs};
})();
