import { App, DatePicker, Form, Input, Modal, Radio, Select } from 'antd'
import dayjs from 'dayjs'
import type { Dayjs } from 'dayjs'
import { useAppDispatch } from '@/app/hooks'
import {
  addProject,
  MEMBER_CANDIDATES,
  updateProject,
} from '@/features/projects/projectsSlice'
import { PROJECT_STATUS_OPTIONS } from '@/components/biz/StatusTag'
import type { Project, ProjectStatus } from '@/features/projects/types'

const { RangePicker } = DatePicker

interface ProjectFormValues {
  name: string
  range: [Dayjs, Dayjs]
  owner: string
  members: string[]
  status: ProjectStatus
}

interface ProjectFormModalProps {
  /** 传入则为编辑模式，null 为新建模式 */
  editing: Project | null
  onClose: () => void
}

/** 创建完成后自动生成项目 ID：PRJ-年份-4位随机码 */
function genProjectId() {
  return `PRJ-${dayjs().format('YYYY')}-${Math.random()
    .toString(36)
    .slice(2, 6)
    .toUpperCase()}`
}

const MEMBER_OPTIONS = MEMBER_CANDIDATES.map((m) => ({ value: m, label: m }))

/**
 * 新建/编辑项目弹窗（同一表单复用）
 * 字段：项目名称、项目时间（时间段）、项目负责人、项目成员、项目状态
 */
export function ProjectFormModal({ editing, onClose }: ProjectFormModalProps) {
  const { message } = App.useApp()
  const dispatch = useAppDispatch()
  const [form] = Form.useForm<ProjectFormValues>()
  const isEdit = Boolean(editing)

  const onFinish = (values: ProjectFormValues) => {
    const [start, end] = values.range
    const base = {
      name: values.name.trim(),
      startDate: start.format('YYYY-MM-DD'),
      endDate: end.format('YYYY-MM-DD'),
      owner: values.owner,
      members: values.members,
      status: values.status,
    }
    if (editing) {
      dispatch(updateProject({ ...editing, ...base }))
      message.success('项目信息已更新')
    } else {
      const project: Project = {
        ...base,
        id: genProjectId(),
        createdAt: dayjs().toISOString(),
      }
      dispatch(addProject(project))
      message.success(`项目创建成功，项目 ID：${project.id}`)
    }
    onClose()
  }

  return (
    <Modal
      title={isEdit ? '编辑项目' : '新建项目'}
      open
      onCancel={onClose}
      onOk={() => form.submit()}
      okText={isEdit ? '保存' : '创建'}
      cancelText="取消"
      width={520}
      destroyOnHidden
    >
      <Form<ProjectFormValues>
        form={form}
        layout="vertical"
        requiredMark={false}
        preserve={false}
        onFinish={onFinish}
        initialValues={
          editing
            ? {
                name: editing.name,
                range: [dayjs(editing.startDate), dayjs(editing.endDate)],
                owner: editing.owner,
                members: editing.members,
                status: editing.status,
              }
            : { status: 'in_progress', members: [] }
        }
      >
        <Form.Item
          name="name"
          label="项目名称"
          rules={[
            { required: true, message: '请输入项目名称' },
            { max: 50, message: '项目名称不超过 50 字' },
          ]}
        >
          <Input
            placeholder="例如：自动驾驶感知模型鲁棒性测试"
            showCount
            maxLength={50}
          />
        </Form.Item>

        <Form.Item
          name="range"
          label="项目时间"
          rules={[{ required: true, message: '请选择项目起止时间' }]}
        >
          <RangePicker
            style={{ width: '100%' }}
            placeholder={['开始日期', '结束日期']}
          />
        </Form.Item>

        <Form.Item
          name="owner"
          label="项目负责人"
          rules={[{ required: true, message: '请选择项目负责人' }]}
        >
          <Select
            placeholder="选择负责人"
            options={MEMBER_OPTIONS}
            showSearch
          />
        </Form.Item>

        <Form.Item
          name="members"
          label="项目成员"
          rules={[{ required: true, message: '请选择项目成员' }]}
        >
          <Select
            mode="multiple"
            placeholder="选择成员，可多选"
            options={MEMBER_OPTIONS}
          />
        </Form.Item>

        <Form.Item
          name="status"
          label="项目状态"
          rules={[{ required: true, message: '请选择项目状态' }]}
          style={{ marginBottom: 0 }}
        >
          <Radio.Group
            optionType="button"
            buttonStyle="solid"
            options={PROJECT_STATUS_OPTIONS}
          />
        </Form.Item>
      </Form>
    </Modal>
  )
}
