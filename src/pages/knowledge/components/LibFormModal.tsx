import { App, Form, Input, Modal, Upload } from 'antd'
import { UploadSimple } from '@phosphor-icons/react'
import dayjs from 'dayjs'
import { useAppDispatch } from '@/app/hooks'
import { addLib } from '@/features/knowledge/knowledgeSlice'

interface LibFormValues {
  name: string
  code?: string
  /** logo 图片 dataURL（选填） */
  logo?: string
}

const MAX_LOGO_SIZE = 1024 * 1024 // logo 限制 1MB

/**
 * 新建知识库弹窗
 * 名称必填且不超过 20 字；logo 可选（图片转 dataURL 本地保存）
 */
export function LibFormModal({ onClose }: { onClose: () => void }) {
  const { message } = App.useApp()
  const dispatch = useAppDispatch()
  const [form] = Form.useForm<LibFormValues>()
  const logo = Form.useWatch('logo', { form, preserve: true }) as string | undefined

  const onFinish = (values: LibFormValues) => {
    dispatch(
      addLib({
        id: `lib-${Date.now().toString(36).toUpperCase()}`,
        name: values.name.trim(),
        code: values.code?.trim() || 'CUSTOM',
        logo,
        kind: 'custom',
        deletable: true,
        createdAt: dayjs().toISOString(),
        cases: [],
      }),
    )
    message.success(`知识库「${values.name.trim()}」已创建`)
    onClose()
  }

  return (
    <Modal
      title="新建知识库"
      open
      width={480}
      okText="创建"
      cancelText="取消"
      onCancel={onClose}
      onOk={() => form.submit()}
      destroyOnHidden
    >
      <Form<LibFormValues>
        form={form}
        layout="vertical"
        requiredMark={false}
        preserve={false}
        onFinish={onFinish}
      >
        <Form.Item
          name="name"
          label="知识库名称"
          rules={[
            { required: true, message: '请输入知识库名称' },
            { max: 20, message: '名称不超过 20 个字' },
          ]}
        >
          <Input
            placeholder="例如：企业自定义场景库"
            showCount
            maxLength={20}
            autoFocus
          />
        </Form.Item>

        <Form.Item name="code" label="标准代号（选填）">
          <Input placeholder="例如：Q/XXX 001-2026" />
        </Form.Item>

        <Form.Item label="Logo（选填，≤1MB）">
          <div className="kb-logo-upload">
            {logo && <img src={logo} alt="logo 预览" className="kb-logo-upload__preview" />}
            <Upload
              accept="image/*"
              showUploadList={false}
              beforeUpload={(file) => {
                if (file.size > MAX_LOGO_SIZE) {
                  message.error('Logo 图片不能超过 1MB')
                  return Upload.LIST_IGNORE
                }
                const reader = new FileReader()
                reader.onload = () =>
                  form.setFieldValue('logo', reader.result as string)
                reader.readAsDataURL(file)
                return Upload.LIST_IGNORE
              }}
            >
              <button type="button" className="kb-logo-upload__btn">
                <UploadSimple size={16} />
                {logo ? '更换图片' : '上传图片'}
              </button>
            </Upload>
          </div>
        </Form.Item>
      </Form>
    </Modal>
  )
}
