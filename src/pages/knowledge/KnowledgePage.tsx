import { useState } from 'react'
import { App, Button, Popconfirm, Tag } from 'antd'
import { BookOpen, Plus, X } from '@phosphor-icons/react'
import { useNavigate } from 'react-router'
import { AppHeader } from '@/pages/home/components/AppHeader'
import { useAppDispatch, useAppSelector } from '@/app/hooks'
import { removeLib, selectLibs } from '@/features/knowledge/knowledgeSlice'
import { LibFormModal } from './components/LibFormModal'
import './knowledge.css'

const LOGO_PALETTE = ['#2E5BFF', '#7C3AED', '#0EA5E9', '#059669', '#D97706', '#E11D48']

function logoColor(id: string) {
  let hash = 0
  for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0
  return LOGO_PALETTE[hash % LOGO_PALETTE.length]
}

/**
 * 知识库首页：测试类卡片网格（logo + 名称），支持新建知识库
 * 内置标准库只读；自定义库支持用例增删改与上传
 */
export function KnowledgePage() {
  const { message } = App.useApp()
  const navigate = useNavigate()
  const dispatch = useAppDispatch()
  const libs = useAppSelector(selectLibs)
  const [createOpen, setCreateOpen] = useState(false)

  return (
    <div className="kb">
      <AppHeader />

      <div className="kb__body">
        <div className="kb__toolbar">
          <h2 className="kb__title">
            知识库
            <span className="kb__count">共 {libs.length} 个</span>
          </h2>
          <Button
            type="primary"
            icon={<Plus size={16} weight="bold" />}
            onClick={() => setCreateOpen(true)}
          >
            新建知识库
          </Button>
        </div>

        <div className="kb__grid">
          {libs.map((lib) => (
            <div
              key={lib.id}
              className="kb-card"
              role="button"
              tabIndex={0}
              onClick={() => navigate(`/knowledge/${lib.id}`)}
              onKeyDown={(e) => e.key === 'Enter' && navigate(`/knowledge/${lib.id}`)}
            >
              {lib.deletable && (
                <Popconfirm
                  title="删除知识库"
                  description={`确定删除「${lib.name}」及其全部用例吗？`}
                  okText="删除"
                  cancelText="取消"
                  okButtonProps={{ danger: true }}
                  onConfirm={() => {
                    dispatch(removeLib({ libId: lib.id }))
                    message.success(`知识库「${lib.name}」已删除`)
                  }}
                >
                  <button
                    type="button"
                    className="kb-card__del"
                    aria-label={`删除 ${lib.name}`}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <X size={12} weight="bold" />
                  </button>
                </Popconfirm>
              )}

              <div className="kb-card__logo">
                {lib.logo ? (
                  <img src={lib.logo} alt={`${lib.name} logo`} />
                ) : (
                  <span
                    className="kb-card__logo-tile"
                    style={{ background: logoColor(lib.id) }}
                  >
                    <BookOpen size={20} weight="bold" />
                  </span>
                )}
              </div>
              <div className="kb-card__name">{lib.name}</div>
              <div className="kb-card__sub">
                {lib.code} · {lib.cases.length} 条用例
              </div>
              <Tag
                className="kb-card__tag"
                color={lib.kind === 'custom' ? 'blue' : 'default'}
              >
                {lib.kind === 'custom' ? '自定义' : '标准库'}
              </Tag>
            </div>
          ))}
        </div>
      </div>

      {createOpen && <LibFormModal onClose={() => setCreateOpen(false)} />}
    </div>
  )
}
