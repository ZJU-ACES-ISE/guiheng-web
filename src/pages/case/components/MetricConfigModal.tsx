import { useState } from 'react'
import { App, InputNumber, Modal, Select, Switch } from 'antd'
import { useAppDispatch, useAppSelector } from '@/app/hooks'
import {
  selectMetricConfig,
  setMetricConfig,
} from '@/features/projectDetail/projectDetailSlice'

interface MetricConfigModalProps {
  projectId: string
  onClose: () => void
}

/**
 * 模型指标值配置弹窗
 * 指标全集待梳理；当前支持阈值、比较符与启用开关编辑
 */
export function MetricConfigModal({ projectId, onClose }: MetricConfigModalProps) {
  const { message } = App.useApp()
  const dispatch = useAppDispatch()
  const current = useAppSelector(selectMetricConfig(projectId))
  const [draft, setDraft] = useState(current.map((m) => ({ ...m })))

  const patch = (key: string, part: Partial<(typeof draft)[number]>) => {
    setDraft((prev) => prev.map((m) => (m.key === key ? { ...m, ...part } : m)))
  }

  const onSave = () => {
    dispatch(setMetricConfig({ projectId, metrics: draft }))
    message.success('指标配置已保存')
    onClose()
  }

  return (
    <Modal
      title="指标值配置"
      open
      onCancel={onClose}
      onOk={onSave}
      okText="保存"
      cancelText="取消"
      width={620}
      destroyOnHidden
    >
      <div className="mcm">
        <div className="mcm__row mcm__row--head">
          <span>指标</span>
          <span>判定</span>
          <span>阈值</span>
          <span>单位</span>
          <span>启用</span>
        </div>
        {draft.map((m) => (
          <div key={m.key} className="mcm__row">
            <span className="mcm__name">{m.name}</span>
            <Select
              size="small"
              value={m.comparator}
              style={{ width: 64 }}
              onChange={(v) => patch(m.key, { comparator: v })}
              options={[
                { value: 'gte', label: '≥' },
                { value: 'lte', label: '≤' },
              ]}
            />
            <InputNumber
              size="small"
              value={m.value}
              style={{ width: 96 }}
              onChange={(v) => patch(m.key, { value: v ?? 0 })}
            />
            <span className="mcm__unit">{m.unit || '—'}</span>
            <Switch
              size="small"
              checked={m.enabled}
              onChange={(v) => patch(m.key, { enabled: v })}
            />
          </div>
        ))}
      </div>
    </Modal>
  )
}
