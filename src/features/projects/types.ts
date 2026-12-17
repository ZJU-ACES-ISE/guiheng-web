/** 项目状态枚举 */
export type ProjectStatus =
  | 'not_started'
  | 'in_progress'
  | 'paused'
  | 'completed'

/** 项目实体 */
export interface Project {
  /** 创建后自动生成的项目 ID，如 PRJ-2026-X4K9 */
  id: string
  /** 项目名称 */
  name: string
  /** 项目开始日期，YYYY-MM-DD */
  startDate: string
  /** 项目结束日期，YYYY-MM-DD */
  endDate: string
  /** 项目负责人 */
  owner: string
  /** 项目成员 */
  members: string[]
  /** 项目状态 */
  status: ProjectStatus
  /** 创建时间 ISO */
  createdAt: string
}
