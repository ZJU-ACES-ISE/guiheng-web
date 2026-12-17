import type {
  RegulationCase,
  RegulationCaseDetail,
} from '@/features/projectDetail/types'
import type { KnowledgeLib } from './types'

function makeCases(
  libId: string,
  regulationName: string,
  items: Array<[string, string, string]>,
): RegulationCase[] {
  return items.map(([code, name, scenario]) => ({
    id: `${libId}-${code}`,
    code,
    name,
    scenario,
    regulationId: libId,
    regulationName,
  }))
}

/**
 * 知识库种子数据
 * 前 4 个为执行中心在用的法规标准库（只读），
 * 其后为平台预置类别（只读）与「自定义」库（可增删改、可上传用例）
 */
export const KNOWLEDGE_SEED: KnowledgeLib[] = [
  {
    id: 'reg-gbt41798',
    name: 'GB/T 41798',
    code: 'GB/T 41798-2022',
    kind: 'standard',
    deletable: false,
    chapter: '第 8 章 自动驾驶功能测试 · 8.2 感知系统测试',
    originalTemplate:
      '“{name}”测试应在封闭场地或仿真环境中进行，同工况重复次数不少于 10 次；感知系统对目标的检出率、误检率与响应时间应满足表 3 规定的限值要求。',
    createdAt: '2024-03-01T00:00:00.000Z',
    cases: makeCases('reg-gbt41798', 'GB/T 41798-2022', [
      ['TC-001', '行人横穿场景识别', '城市道路'],
      ['TC-002', '前车切入紧急制动', '高速公路'],
      ['TC-003', '交通信号灯识别', '城市道路'],
      ['TC-004', '车道保持居中', '高速公路'],
      ['TC-005', '夜间行人检测', '夜间场景'],
    ]),
  },
  {
    id: 'reg-iso26262',
    name: 'ISO',
    code: 'ISO 26262:2018',
    kind: 'standard',
    deletable: false,
    chapter: '第 6 部分 产品开发：硬件层面 · 6.4 安全机制',
    originalTemplate:
      '针对“{name}”，应识别潜在的失效模式并验证安全机制的有效性；对应 ASIL 等级的诊断覆盖率与单点故障度量应达到规定目标。',
    createdAt: '2024-03-01T00:00:00.000Z',
    cases: makeCases('reg-iso26262', 'ISO 26262:2018', [
      ['TC-101', 'ASIL-D 制动系统故障注入', '台架场景'],
      ['TC-102', '传感器失效降级策略', '极端天气'],
      ['TC-103', '转向控制安全机制', '乡村公路'],
      ['TC-104', '电源故障安全状态切换', '台架场景'],
    ]),
  },
  {
    id: 'reg-gb44495',
    name: 'GB 44495',
    code: 'GB 44495-2024',
    kind: 'standard',
    deletable: false,
    chapter: '第 7 章 信息安全测试 · 7.3 入侵检测与防护',
    originalTemplate:
      '“{name}”测试应覆盖外部连接接口与车内网络；测试发现的漏洞风险等级不得高于中危，并应具备相应的防护与日志记录能力。',
    createdAt: '2024-03-01T00:00:00.000Z',
    cases: makeCases('reg-gb44495', 'GB 44495-2024', [
      ['TC-201', '车载网关入侵检测', '台架场景'],
      ['TC-202', 'OTA 升级包签名校验', '台架场景'],
      ['TC-203', '诊断接口访问控制', '台架场景'],
      ['TC-204', '车内数据脱敏检查', '城市道路'],
    ]),
  },
  {
    id: 'reg-unr157',
    name: 'UN R157',
    code: 'UN R157',
    kind: 'standard',
    deletable: false,
    chapter: '第 5 章 系统安全要求 · 5.2 动态驾驶任务',
    originalTemplate:
      '“{name}”过程中，系统应保证车辆维持在车道内行驶；超出设计运行条件时应发出接管请求，必要时执行最小风险机动。',
    createdAt: '2024-03-01T00:00:00.00Z',
    cases: makeCases('reg-unr157', 'UN R157', [
      ['TC-301', 'ALKS 激活条件校验', '高速公路'],
      ['TC-302', '最小风险机动执行', '高速公路'],
      ['TC-303', '驾驶员接管请求时序', '高速公路'],
      ['TC-304', '车道偏离边界告警', '乡村公路'],
    ]),
  },
  {
    id: 'lib-3c',
    name: '3C认证',
    code: 'CCC',
    kind: 'standard',
    deletable: false,
    createdAt: '2024-03-01T00:00:00.000Z',
    cases: makeCases('lib-3c', 'CCC', [
      ['CC-001', '整车电磁兼容（EMC）测试', '台架场景'],
      ['CC-002', '制动性能强制检验', '乡村公路'],
    ]),
  },
  {
    id: 'lib-tuv',
    name: 'TUV',
    code: 'TÜV',
    kind: 'standard',
    deletable: false,
    createdAt: '2024-03-01T00:00:00.000Z',
    cases: makeCases('lib-tuv', 'TÜV', [
      ['TV-001', '功能安全流程审核', '台架场景'],
      ['TV-002', '预期功能安全 SOTIF 评估', '城市道路'],
    ]),
  },
  {
    id: 'lib-euai',
    name: 'EU-AI-act',
    code: 'EU AI Act',
    kind: 'standard',
    deletable: false,
    createdAt: '2024-03-01T00:00:00.000Z',
    cases: makeCases('lib-euai', 'EU AI Act', [
      ['EU-001', '高风险 AI 系统透明度检查', '城市道路'],
      ['EU-002', '训练数据治理审查', '台架场景'],
    ]),
  },
  {
    id: 'lib-gdpr',
    name: 'GDPR',
    code: 'GDPR',
    kind: 'standard',
    deletable: false,
    createdAt: '2024-03-01T00:00:00.000Z',
    cases: makeCases('lib-gdpr', 'GDPR', [
      ['GD-001', '车内个人数据最小化采集', '城市道路'],
      ['GD-002', '数据跨境传输合规检查', '台架场景'],
    ]),
  },
  {
    id: 'lib-custom',
    name: '自定义',
    code: 'CUSTOM',
    kind: 'custom',
    deletable: false,
    createdAt: '2024-03-01T00:00:00.000Z',
    cases: makeCases('lib-custom', '自定义', [
      ['CUS-001', '示例：自定义场景用例', '城市道路'],
    ]),
  },
]

/**
 * 用例详细测试内容（法规章节 / 原文 / 类别 / 步骤 / 预期结果）
 * 正式内容待 @李文雪 提供，当前按法规模板合成；未配置的库显示「待补充」
 */
export function getCaseDetail(
  caze: RegulationCase,
  libs: KnowledgeLib[],
): RegulationCaseDetail {
  const lib = libs.find((l) => l.id === caze.regulationId)
  return {
    chapter: lib?.chapter ?? '待补充',
    originalText: lib?.originalTemplate
      ? lib.originalTemplate.replaceAll('{name}', caze.name)
      : '待补充',
    category: `${caze.scenario}场景测试`,
    steps: [
      `搭建${caze.scenario}测试环境，完成传感器标定与时间同步`,
      `按 ${caze.code} 用例注入目标场景：${caze.name}`,
      '采集模型推理输出与车辆响应数据，同步记录测试证据',
      '对比基准结果，计算性能指标与退化率',
    ],
    expected: `模型在${caze.scenario}场景下各项指标满足 ${
      lib?.code ?? '相关法规'
    } 规定的限值要求，性能退化率不超过 5%`,
  }
}
