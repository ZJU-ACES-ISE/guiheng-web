import type { RegulationCase } from '@/features/projectDetail/types'

/** 知识库（测试类/法规标准库） */
export interface KnowledgeLib {
  id: string
  /** 名称，不超过 20 字 */
  name: string
  /** 标准代号，如 GB/T 41798-2022 */
  code: string
  /** logo 图片 dataURL；无则用名称首字符徽标 */
  logo?: string
  /** standard=内置标准库（用例只读）；custom=自定义库（用例可增删改） */
  kind: 'standard' | 'custom'
  /** 是否可删除整个库（内置库与「自定义」不可删） */
  deletable: boolean
  /** 法规章节（测试内容页展示，待补充的库为空） */
  chapter?: string
  /** 法规原文模板，{name} 占位用例名称 */
  originalTemplate?: string
  createdAt: string
  cases: RegulationCase[]
}
