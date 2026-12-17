/** 项目附件（word / excel / pdf / zip，单个 ≤20MB） */
export interface ProjectFile {
  id: string
  name: string
  /** 字节数 */
  size: number
  /** 扩展名小写，如 docx / pdf */
  ext: string
  uploadedAt: string
}

/** 模型条目（模型与适配页） */
export interface ModelItem {
  id: string
  name: string
  /** 任务类型：目标检测 / 语义分割 / 车道线检测… */
  task: string
  framework: string
  version: string
  inputShape: string
  params: string
  adapted: boolean
  description: string
}

/** 法规用例（知识库） */
export interface RegulationCase {
  id: string
  code: string
  name: string
  scenario: string
  regulationId: string
  regulationName: string
}

/** 测试任务（执行中心） */
export interface TestTask {
  id: string
  name: string
  createdAt: string
  cases: RegulationCase[]
}

/** 模型适配进度：0 待上传 1 解析校验 2 沙箱预运行 3→4 适配通过 */
export interface AdaptationState {
  step: number
  ruleFile?: string
}

/** 测试用例详细内容（法规章节、原文等，待 @李文雪 补充确认） */
export interface RegulationCaseDetail {
  /** 法规章节 */
  chapter: string
  /** 法规原文 */
  originalText: string
  /** 测试类别 */
  category: string
  /** 测试步骤 */
  steps: string[]
  /** 预期结果 */
  expected: string
}

/** 指标阈值配置项（模型指标值配置，指标集合待梳理） */
export interface MetricThreshold {
  key: string
  name: string
  comparator: 'gte' | 'lte'
  value: number
  unit: string
  enabled: boolean
}

/** 测试报告（结果与报告中心，仅下载/删除，不支持上传与在线编辑） */
export interface TestReport {
  id: string
  name: string
  /** 来源测试任务 */
  taskName: string
  createdAt: string
  format: 'PDF' | 'HTML'
  /** 字节数 */
  size: number
}
