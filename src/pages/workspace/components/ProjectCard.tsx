import { Avatar, Button, Tooltip } from 'antd'
import { PencilSimple } from '@phosphor-icons/react'
import { StatusTag } from '@/components/biz/StatusTag'
import type { Project } from '@/features/projects/types'

const AVATAR_PALETTE = [
  '#2E5BFF',
  '#7C3AED',
  '#0EA5E9',
  '#059669',
  '#D97706',
  '#E11D48',
]

function avatarColor(name: string) {
  let hash = 0
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length]
}

interface ProjectCardProps {
  project: Project
  onEdit: (project: Project) => void
  onOpen: (project: Project) => void
}

/**
 * 项目卡片：状态标签 + 名称 + 自动生成的 ID +
 * 负责人/时间段 + 成员头像组 + 右上角编辑入口
 * 点击卡片进入项目详情页
 */
export function ProjectCard({ project, onEdit, onOpen }: ProjectCardProps) {
  return (
    <div
      className="ws-card ws-card--clickable"
      onClick={() => onOpen(project)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && onOpen(project)}
    >
      <div className="ws-card__top">
        <StatusTag status={project.status} />
        <Tooltip title="编辑项目">
          <Button
            type="text"
            size="small"
            aria-label={`编辑 ${project.name}`}
            icon={<PencilSimple size={16} />}
            onClick={(e) => {
              e.stopPropagation()
              onEdit(project)
            }}
          />
        </Tooltip>
      </div>

      <div>
        <h3 className="ws-card__name">{project.name}</h3>
        <div className="ws-card__id">ID：{project.id}</div>
      </div>

      <div className="ws-card__meta">
        <div className="ws-card__meta-row">
          <span className="ws-card__meta-label">项目负责人</span>
          <span className="ws-card__meta-value">{project.owner}</span>
        </div>
        <div className="ws-card__meta-row">
          <span className="ws-card__meta-label">项目时间</span>
          <span className="ws-card__meta-value">
            {project.startDate} ~ {project.endDate}
          </span>
        </div>
      </div>

      <div className="ws-card__footer">
        <span className="ws-card__meta-label">项目成员</span>
        <Avatar.Group maxCount={4} size={28}>
          {project.members.map((m) => (
            <Tooltip key={m} title={m}>
              <Avatar
                size={28}
                style={{ background: avatarColor(m), fontSize: 12 }}
              >
                {m[0]}
              </Avatar>
            </Tooltip>
          ))}
        </Avatar.Group>
      </div>
    </div>
  )
}
