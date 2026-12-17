import { useState } from 'react'
import { App, Button, Popconfirm } from 'antd'
import {
  CaretDoubleLeft,
  CaretDoubleRight,
  Cube,
  FileText,
  Info,
  Plus,
  Rocket,
  X,
} from '@phosphor-icons/react'
import {
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router'
import dayjs from 'dayjs'
import { useAppDispatch, useAppSelector } from '@/app/hooks'
import {
  addTask,
  removeTask,
  selectTasks,
} from '@/features/projectDetail/projectDetailSlice'
import type { Project } from '@/features/projects/types'
import { CreateTaskModal } from './CreateTaskModal'

const MENU = [
  { key: 'basic', label: '基本信息', Icon: Info },
  { key: 'models', label: '模型与适配', Icon: Cube },
  { key: 'execution', label: '执行中心', Icon: Rocket },
  { key: 'reports', label: '结果与报告', Icon: FileText },
]

/**
 * 项目详情侧边栏：可收起；执行中心下挂载测试任务子列表
 */
export function ProjectSidebar({ project }: { project: Project }) {
  const { message } = App.useApp()
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const dispatch = useAppDispatch()
  const projectId = project.id
  const tasks = useAppSelector(selectTasks(projectId))

  const [collapsed, setCollapsed] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)

  const section = location.pathname.split('/')[3] ?? 'basic'
  const activeTaskId = searchParams.get('task')

  const go = (key: string) => navigate(`/workspace/${projectId}/${key}`)
  const goTask = (taskId: string) =>
    navigate(`/workspace/${projectId}/execution?task=${taskId}`)

  const onCreateTask = (name: string) => {
    const taskId = `TASK-${Date.now().toString(36).toUpperCase()}`
    dispatch(
      addTask({
        projectId,
        task: { id: taskId, name, createdAt: dayjs().toISOString(), cases: [] },
      }),
    )
    message.success(`测试任务「${name}」已创建`)
    setCreateOpen(false)
    goTask(taskId)
  }

  const onRemoveTask = (taskId: string, name: string) => {
    dispatch(removeTask({ projectId, taskId }))
    message.success(`任务「${name}」已删除`)
    if (activeTaskId === taskId) {
      navigate(`/workspace/${projectId}/execution`, { replace: true })
    }
  }

  return (
    <aside className={`pd-side${collapsed ? ' pd-side--collapsed' : ''}`}>
      <div className="pd-side__menu">
        {MENU.map(({ key, label, Icon }) => (
          <div key={key}>
            <button
              type="button"
              className={`pd-side__item${section === key ? ' pd-side__item--active' : ''}`}
              onClick={() => go(key)}
              title={collapsed ? label : undefined}
            >
              <Icon size={18} weight={section === key ? 'fill' : 'regular'} />
              {!collapsed && <span>{label}</span>}
            </button>

            {/* 执行中心展开测试任务子列表 */}
            {key === 'execution' && section === 'execution' && !collapsed && (
              <div className="pd-side__tasks">
                {tasks.map((t) => (
                  <div
                    key={t.id}
                    className={`pd-side__task${
                      activeTaskId === t.id ? ' pd-side__task--active' : ''
                    }`}
                  >
                    <button
                      type="button"
                      className="pd-side__task-name"
                      onClick={() => goTask(t.id)}
                    >
                      {t.name}
                    </button>
                    <Popconfirm
                      title="删除测试任务"
                      description={`确定删除「${t.name}」及其全部用例吗？`}
                      okText="删除"
                      cancelText="取消"
                      okButtonProps={{ danger: true }}
                      onConfirm={() => onRemoveTask(t.id, t.name)}
                    >
                      <button
                        type="button"
                        className="pd-side__task-del"
                        aria-label={`删除 ${t.name}`}
                      >
                        <X size={12} weight="bold" />
                      </button>
                    </Popconfirm>
                  </div>
                ))}
                <Button
                  type="dashed"
                  size="small"
                  block
                  icon={<Plus size={13} weight="bold" />}
                  onClick={() => setCreateOpen(true)}
                >
                  创建任务
                </Button>
              </div>
            )}
          </div>
        ))}
      </div>

      <button
        type="button"
        className="pd-side__collapse"
        onClick={() => setCollapsed((v) => !v)}
        aria-label={collapsed ? '展开侧边栏' : '收起侧边栏'}
      >
        {collapsed ? (
          <CaretDoubleRight size={16} />
        ) : (
          <>
            <CaretDoubleLeft size={16} />
            <span>收起</span>
          </>
        )}
      </button>

      {createOpen && (
        <CreateTaskModal
          existingNames={tasks.map((t) => t.name)}
          onClose={() => setCreateOpen(false)}
          onSubmit={onCreateTask}
        />
      )}
    </aside>
  )
}
