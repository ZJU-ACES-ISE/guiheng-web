import { useEffect, useState } from 'react'
import { App, Button, Empty, Popconfirm, Tag } from 'antd'
import { Plus, Trash } from '@phosphor-icons/react'
import { useNavigate, useOutletContext, useSearchParams } from 'react-router'
import { useAppDispatch, useAppSelector } from '@/app/hooks'
import {
  removeCase,
  selectTasks,
} from '@/features/projectDetail/projectDetailSlice'
import type { Project } from '@/features/projects/types'
import { AddCasesModal } from '../components/AddCasesModal'

/**
 * 执行中心：当前测试任务的用例列表（增 / 删）
 * 任务在左侧边栏创建与切换
 */
export function ExecutionSection() {
  const { message } = App.useApp()
  const { project } = useOutletContext<{ project: Project }>()
  const navigate = useNavigate()
  const dispatch = useAppDispatch()
  const tasks = useAppSelector(selectTasks(project.id))
  const [searchParams, setSearchParams] = useSearchParams()
  const [addOpen, setAddOpen] = useState(false)

  const taskId = searchParams.get('task')
  const task = tasks.find((t) => t.id === taskId) ?? null

  // 未选中或任务被删除时，回退到第一个任务
  useEffect(() => {
    if (tasks.length > 0 && !tasks.find((t) => t.id === taskId)) {
      setSearchParams({ task: tasks[0].id }, { replace: true })
    }
  }, [tasks, taskId, setSearchParams])

  if (tasks.length === 0) {
    return (
      <section className="pd-card pd-empty">
        <Empty description="暂无测试任务，请在左侧边栏点击「创建任务」" />
      </section>
    )
  }

  return (
    <div className="pd-section">
      <section className="pd-card">
        <div className="pd-exec__head">
          <h3 className="pd-card__title">
            {task?.name ?? ''}
            <span className="pd-exec__count">{task?.cases.length ?? 0} 条用例</span>
          </h3>
          <Button
            type="primary"
            icon={<Plus size={15} weight="bold" />}
            onClick={() => setAddOpen(true)}
            disabled={!task}
          >
            添加用例
          </Button>
        </div>

        {task && task.cases.length === 0 && (
          <Empty
            className="pd-empty"
            description="该任务还没有测试用例，点击右上角「添加用例」"
          />
        )}

        <div className="pd-cases">
          {task?.cases.map((c) => (
            <div
              key={c.id}
              className="pd-case pd-case--clickable"
              onClick={() =>
                navigate(
                  `/workspace/${project.id}/execution/${task.id}/case/${c.id}`,
                )
              }
              role="button"
              tabIndex={0}
              onKeyDown={(e) =>
                e.key === 'Enter' &&
                navigate(
                  `/workspace/${project.id}/execution/${task.id}/case/${c.id}`,
                )
              }
            >
              <span className="pd-case__code">{c.code}</span>
              <div className="pd-case__main">
                <div className="pd-case__name">{c.name}</div>
                <div className="pd-case__sub">来源：{c.regulationName}</div>
              </div>
              <Tag>{c.scenario}</Tag>
              <Popconfirm
                title="删除用例"
                description={`确定从「${task.name}」删除 ${c.code} 吗？`}
                okText="删除"
                cancelText="取消"
                okButtonProps={{ danger: true }}
                onConfirm={() => {
                  dispatch(
                    removeCase({ projectId: project.id, taskId: task.id, caseId: c.id }),
                  )
                  message.success(`用例 ${c.code} 已删除`)
                }}
              >
                <Button
                  type="text"
                  size="small"
                  danger
                  aria-label={`删除 ${c.code}`}
                  icon={<Trash size={15} />}
                  onClick={(e) => e.stopPropagation()}
                />
              </Popconfirm>
            </div>
          ))}
        </div>
      </section>

      {addOpen && task && (
        <AddCasesModal
          projectId={project.id}
          task={task}
          onClose={() => setAddOpen(false)}
        />
      )}
    </div>
  )
}
