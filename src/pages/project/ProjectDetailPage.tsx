import { Link, Navigate, Outlet, useParams } from 'react-router'
import { CaretLeft } from '@phosphor-icons/react'
import { AppHeader } from '@/pages/home/components/AppHeader'
import { StatusTag } from '@/components/biz/StatusTag'
import { useAppSelector } from '@/app/hooks'
import { selectProjects } from '@/features/projects/projectsSlice'
import { ProjectSidebar } from './components/ProjectSidebar'
import './project.css'

/**
 * 项目卡片详情页：顶栏 / 返回 + 项目摘要 / 可收起侧边栏 + 子页内容
 */
export function ProjectDetailPage() {
  const { projectId = '' } = useParams()
  const project = useAppSelector(selectProjects).find((p) => p.id === projectId)

  if (!project) {
    return <Navigate to="/workspace" replace />
  }

  return (
    <div className="pd">
      <AppHeader />

      <div className="pd__head">
        <Link to="/workspace" className="pd__back">
          <CaretLeft size={14} weight="bold" />
          返回
        </Link>
        <h2 className="pd__title">{project.name}</h2>
        <StatusTag status={project.status} />
        <span className="pd__id">ID：{project.id}</span>
      </div>

      <div className="pd__layout">
        <ProjectSidebar project={project} />
        <div className="pd__content">
          <Outlet context={{ project }} />
        </div>
      </div>
    </div>
  )
}
