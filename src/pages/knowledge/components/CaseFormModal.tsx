import { App, Form, Input, Modal, Select } from 'antd'
import { useAppDispatch } from '@/app/hooks'
import { addCase, updateCase } from '@/features/knowledge/knowledgeSlice'
import type { KnowledgeLib } from '@/features/knowledge/types'
import type { RegulationCase } from '@/features/projectDetail/types'

const SCENARIOS = [
  '城市道路',
  '高速公路',
  '乡村公路',
  '极端天气',
  '夜间场景',
  '台架场景',
]

interface CaseFormValues {
  code: string
  name: string
  scenario: string
}

interface CaseFormModalProps {
  lib: KnowledgeLib
  /** 传入则为编辑模式 */
  editing: RegulationCase | null
  onClose: () => void
}

/**
 * 添加/编辑用例弹窗（仅自定义库可用）
 * 编号必填且库内唯一
 */
export function CaseFormModal({ lib, editing, onClose }: CaseFormModalProps) {
  const { message } = App.useApp()
  const dispatch = useAppDispatch()
  const [form] = Form.useForm<CaseFormValues>()
  const isEdit = Boolean(editing)

  const onFinish = (values: CaseFormValues) => {
    const code = values.code.trim()
    if (editing) {
      dispatch(
        updateCase({
          libId: lib.id,
          caze: { ...editing, code, name: values.name.trim(), scenario: values.scenario },
        }),
      )
      message.success(`用例 ${code} 已更新`)
    } else {
      dispatch(
        addCase({
          libId: lib.id,
          caze: {
            id: `${lib.id}-${code}`,
            code,
            name: values.name.trim(),
            scenario: values.scenario,
            regulationId: lib.id,
            regulationName: lib.code || lib.name,
          },
        }),
      )
      message.success(`用例 ${code} 已添加`)
    }
    onClose()
  }

  return (
    <Modal
      title={isEdit ? '编辑用例' : '添加用例'}
      open
      width={480}
      okText={isEdit ? '保存' : '添加'}
      cancelText="取消"
      onCancel={onClose}
      onOk={() => form.submit()}
      destroyOnHidden
    >
      <Form<CaseFormValues>
        form={form}
        layout="vertical"
        requiredMark={false}
        preserve={false}
        onFinish={onFinish}
        initialValues={
          editing
            ? { code: editing.code, name: editing.name, scenario: editing.scenario }
            : { scenario: '城市道路' }
        }
      >
        <Form.Item
          name="code"
          label="用例编号"
          rules={[
            { required: true, message: '请输入用例编号' },
            { max: 20, message: '编号不超过 20 个字符' },
            {
              validator: (_, value: string) => {
                const code = (value ?? '').trim()
                const dup = lib.cases.some(
                  (c) => c.code === code && c.id !== editing?.id,
                )
                return dup
                  ? Promise.reject(new Error('该编号在本库中已存在'))
                  : Promise.resolve()
              },
            },
          ]}
        >
          <Input placeholder="例如：CUS-001" autoFocus />
        </Form.Item>

        <Form.Item
          name="name"
          label="用例名称"
          rules={[
            { required: true, message: '请输入用例名称' },
            { max: 50, message: '名称不超过 50 字' },
          ]}
        >
          <Input placeholder="例如：施工路段锥桶识别" />
        </Form.Item>

        <Form.Item
          name="scenario"
          label="所属场景"
          rules={[{ required: true, message: '请选择场景' }]}
          style={{ marginBottom: 0 }}
        >
          <Select options={SCENARIOS.map((s) => ({ value: s, label: s }))} />
        </Form.Item>
      </Form>
    </Modal>
  )
}
