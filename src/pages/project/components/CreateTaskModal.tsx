import { Form, Input, Modal } from 'antd'

interface CreateTaskModalProps {
  existingNames: string[]
  onClose: () => void
  onSubmit: (name: string) => void
}

/**
 * 创建测试任务弹窗：名称必填 + 重命名校验
 */
export function CreateTaskModal({
  existingNames,
  onClose,
  onSubmit,
}: CreateTaskModalProps) {
  const [form] = Form.useForm<{ name: string }>()

  return (
    <Modal
      title="创建测试任务"
      open
      width={440}
      okText="创建"
      cancelText="取消"
      onCancel={onClose}
      onOk={() => form.submit()}
      destroyOnHidden
    >
      <Form
        form={form}
        layout="vertical"
        requiredMark={false}
        preserve={false}
        onFinish={(values) => onSubmit(values.name.trim())}
      >
        <Form.Item
          name="name"
          label="任务名称"
          rules={[
            { required: true, message: '请输入任务名称' },
            { max: 30, message: '任务名称不超过 30 字' },
            {
              validator: (_, value: string) => {
                const name = (value ?? '').trim()
                if (name && existingNames.includes(name)) {
                  return Promise.reject(
                    new Error('任务名称已存在，请换一个名称'),
                  )
                }
                return Promise.resolve()
              },
            },
          ]}
        >
          <Input placeholder="例如：夜间场景鲁棒性测试" autoFocus />
        </Form.Item>
      </Form>
    </Modal>
  )
}
