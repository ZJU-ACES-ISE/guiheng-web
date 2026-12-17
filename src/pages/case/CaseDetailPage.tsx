import { Link, Navigate, Outlet, useLocation, useNavigate, useParams } from 'react-router'
import { Tag } from 'antd'
import {
  Article,
  CaretLeft,
  Cpu,
  MonitorPlay,
} from '@phosphor-icons/react'
import { AppHeader } from '@/pages/home/components/AppHeader'
import { useAppSelector } from '@/app/hooks'
import { selectProjects } from '@/features/projects/projectsSlice'
import { selectTasks } from '@/features/projectDetail/projectDetailSlice'
import './case.css'

const SECTIONS = [
  { key: 'content', label: '测试内容', Icon: Article },
  { key: 'inference', label: '推理执行', Icon: Cpu },
  { key: 'simulation', label: '仿真监控', Icon: MonitorPlay },
]

/**
 * 测试用例详情页：测试内容 / 推理执行 / 仿真监控
 * 从执行中心点击用例进入
 */
export function CaseDetailPage() {
  const { projectId = '', taskId = '', caseId = '' } = useParams()
  const navigate = useNavigate()
  const location = useLocation()

  const project = useAppSelector(selectProjects).find((p) => p.id === projectId)
  const task = useAppSelector(selectTasks(projectId)).find((t) => t.id === taskId)
  const caze = task?.cases.find((c) => c.id === caseId)

  if (!project || !task || !caze) {
    return <Navigate to={`/workspace/${projectId}/execution`} replace />
  }

  const section = location.pathname.split('/').pop() ?? 'content'
  const backTo = `/workspace/${projectId}/execution?task=${taskId}`

  return (
    <div className="cs">
      <AppHeader />

      <div className="cs__head">
        <Link to={backTo} className="pd__back">
          <CaretLeft size={14} weight="bold" />
          返回
        </Link>
        <span className="cs__code">{caze.code}</span>
        <h2 className="cs__title">{caze.name}</h2>
        <Tag>{caze.scenario}</Tag>
        <span className="cs__crumb">
          {project.name} / {task.name}
        </span>
      </div>

      <div className="cs__layout">
        <aside className="pd-side" style={{ position: 'sticky', top: 16 }}>
          <div className="pd-side__menu">
            {SECTIONS.map(({ key, label, Icon }) => (
              <button
                key={key}
                type="button"
                className={`pd-side__item${section === key ? ' pd-side__item--active' : ''}`}
                onClick={() =>
                  navigate(
                    `/workspace/${projectId}/execution/${taskId}/case/${caseId}/${key}`,
                  )
                }
              >
                <Icon size={18} weight={section === key ? 'fill' : 'regular'} />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </aside>

        <div className="cs__content">
          <Outlet context={{ project, task, caze }} />
        </div>
      </div>
    </div>
  )
}
