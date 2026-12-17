import { useMemo, useState } from 'react'
import { Button, Empty, Input } from 'antd'
import { MagnifyingGlass, Plus } from '@phosphor-icons/react'
import { useNavigate } from 'react-router'
import { AppHeader } from '@/pages/home/components/AppHeader'
import { useAppSelector } from '@/app/hooks'
import { selectProjects } from '@/features/projects/projectsSlice'
import type { Project } from '@/features/projects/types'
import { ProjectCard } from './components/ProjectCard'
import { ProjectFormModal } from './components/ProjectFormModal'
import './workspace.css'

/**
 * 工作台：全部项目卡片列表
 * 能力：新建项目（自动生成 ID）、关键字检索、弹窗编辑
 */
export function WorkspacePage() {
  const navigate = useNavigate()
  const projects = useAppSelector(selectProjects)
  const [keyword, setKeyword] = useState('')
  const [editing, setEditing] = useState<Project | null>(null)
  const [modalOpen, setModalOpen] = useState(false)

  const filtered = useMemo(() => {
    const k = keyword.trim().toLowerCase()
    if (!k) return projects
    return projects.filter((p) => p.name.toLowerCase().includes(k))
  }, [projects, keyword])

  const openCreate = () => {
    setEditing(null)
    setModalOpen(true)
  }
  const openEdit = (p: Project) => {
    setEditing(p)
    setModalOpen(true)
  }

  return (
    <div className="ws">
      <AppHeader />

      <div className="ws__body">
        <div className="ws__toolbar">
          <h2 className="ws__title">
            全部项目
            <span className="ws__count">共 {projects.length} 个</span>
          </h2>
          <div className="ws__actions">
            <Input
              allowClear
              prefix={<MagnifyingGlass size={16} />}
              placeholder="搜索项目名称"
              style={{ width: 260 }}
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
            />
            <Button
              type="primary"
              icon={<Plus size={16} weight="bold" />}
              onClick={openCreate}
            >
              新建项目
            </Button>
          </div>
        </div>

        {filtered.length > 0 ? (
          <div className="ws__grid">
            {filtered.map((p) => (
              <ProjectCard
                key={p.id}
                project={p}
                onEdit={openEdit}
                onOpen={(proj) => navigate(`/workspace/${proj.id}`)}
              />
            ))}
          </div>
        ) : (
          <div className="ws-empty">
            <Empty
              description={
                keyword ? '未找到匹配的项目，换个关键字试试' : '暂无项目'
              }
            >
              {!keyword && (
                <Button
                  type="primary"
                  icon={<Plus size={16} weight="bold" />}
                  onClick={openCreate}
                >
                  新建项目
                </Button>
              )}
            </Empty>
          </div>
        )}
      </div>

      {modalOpen && (
        <ProjectFormModal editing={editing} onClose={() => setModalOpen(false)} />
      )}
    </div>
  )
}
