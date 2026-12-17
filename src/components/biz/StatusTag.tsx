import {
  CheckCircle,
  Clock,
  PauseCircle,
  PlayCircle,
} from '@phosphor-icons/react'
import type { ProjectStatus } from '@/features/projects/types'

interface StatusMeta {
  text: string
  color: string
  bg: string
  Icon: typeof PlayCircle
}

/**
 * 项目状态统一映射（必建组件 StatusTag）
 * 状态文案、图标、颜色一处维护，全平台复用
 */
export const PROJECT_STATUS_MAP: Record<ProjectStatus, StatusMeta> = {
  in_progress: {
    text: '进行中',
    color: '#2E5BFF',
    bg: 'rgba(46, 91, 255, 0.09)',
    Icon: PlayCircle,
  },
  not_started: {
    text: '未开始',
    color: '#6B7280',
    bg: 'rgba(107, 114, 128, 0.1)',
    Icon: Clock,
  },
  paused: {
    text: '已暂停',
    color: '#D97706',
    bg: 'rgba(217, 119, 6, 0.1)',
    Icon: PauseCircle,
  },
  completed: {
    text: '已完成',
    color: '#059669',
    bg: 'rgba(5, 150, 105, 0.1)',
    Icon: CheckCircle,
  },
}

export const PROJECT_STATUS_OPTIONS = (
  Object.keys(PROJECT_STATUS_MAP) as ProjectStatus[]
).map((value) => ({ value, label: PROJECT_STATUS_MAP[value].text }))

export function StatusTag({ status }: { status: ProjectStatus }) {
  const meta = PROJECT_STATUS_MAP[status]
  const Icon = meta.Icon
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        padding: '3px 10px',
        borderRadius: 999,
        fontSize: 12,
        fontWeight: 500,
        color: meta.color,
        background: meta.bg,
        lineHeight: 1.6,
      }}
    >
      <Icon size={13} weight="bold" />
      {meta.text}
    </span>
  )
}
