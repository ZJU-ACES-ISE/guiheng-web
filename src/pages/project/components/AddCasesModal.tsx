import { useState } from 'react'
import { App, Button, Checkbox, Modal, Tag } from 'antd'
import { BookOpen } from '@phosphor-icons/react'
import { useAppDispatch, useAppSelector } from '@/app/hooks'
import { addCases } from '@/features/projectDetail/projectDetailSlice'
import { selectLibs } from '@/features/knowledge/knowledgeSlice'
import type { TestTask } from '@/features/projectDetail/types'

interface AddCasesModalProps {
  projectId: string
  task: TestTask
  onClose: () => void
}

/**
 * 添加用例弹窗：法规卡片 → 法规用例 的级联选择，支持多选
 * 数据源为知识库（Redux），与知识库模块共用一份数据
 * 已存在于任务中的用例置灰标注「已添加」
 */
export function AddCasesModal({ projectId, task, onClose }: AddCasesModalProps) {
  const { message } = App.useApp()
  const dispatch = useAppDispatch()
  const libs = useAppSelector(selectLibs)
  const [regId, setRegId] = useState(libs[0]?.id ?? '')
  const [checked, setChecked] = useState<Set<string>>(new Set())

  const activeReg = libs.find((r) => r.id === regId) ?? libs[0]
  const existingIds = new Set(task.cases.map((c) => c.id))

  const toggle = (caseId: string) => {
    setChecked((prev) => {
      const next = new Set(prev)
      if (next.has(caseId)) {
        next.delete(caseId)
      } else {
        next.add(caseId)
      }
      return next
    })
  }

  const onOk = () => {
    const picked = libs
      .flatMap((r) => r.cases)
      .filter((c) => checked.has(c.id))
    dispatch(addCases({ projectId, taskId: task.id, cases: picked }))
    message.success(`已向「${task.name}」添加 ${picked.length} 条用例`)
    onClose()
  }

  return (
    <Modal
      title="添加用例"
      open
      onCancel={onClose}
      width={780}
      destroyOnHidden
      footer={[
        <span key="count" className="pd-cascade__count">
          已选 {checked.size} 条
        </span>,
        <Button key="cancel" onClick={onClose}>
          取消
        </Button>,
        <Button
          key="ok"
          type="primary"
          disabled={checked.size === 0}
          onClick={onOk}
        >
          确定添加
        </Button>,
      ]}
    >
      <div className="pd-cascade">
        {/* 第一级：法规卡片 */}
        <div className="pd-cascade__regs">
          {libs.map((r) => (
            <button
              key={r.id}
              type="button"
              className={`pd-cascade__reg${
                r.id === regId ? ' pd-cascade__reg--active' : ''
              }`}
              onClick={() => setRegId(r.id)}
            >
              <BookOpen size={18} />
              <div className="pd-cascade__reg-name">{r.name}</div>
              <div className="pd-cascade__reg-code">
                {r.code} · {r.cases.length} 条用例
              </div>
            </button>
          ))}
        </div>

        {/* 第二级：法规下的用例（多选） */}
        <div className="pd-cascade__cases">
          {activeReg?.cases.map((c) => {
            const existed = existingIds.has(c.id)
            return (
              <label
                key={c.id}
                className={`pd-cascade__case${existed ? ' pd-cascade__case--disabled' : ''}`}
              >
                <Checkbox
                  checked={existed || checked.has(c.id)}
                  disabled={existed}
                  onChange={() => toggle(c.id)}
                />
                <span className="pd-cascade__case-code">{c.code}</span>
                <span className="pd-cascade__case-name">{c.name}</span>
                <Tag>{c.scenario}</Tag>
                {existed && <Tag color="blue">已添加</Tag>}
              </label>
            )
          })}
        </div>
      </div>
    </Modal>
  )
}
