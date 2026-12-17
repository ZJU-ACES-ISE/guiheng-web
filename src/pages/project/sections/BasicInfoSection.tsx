import { App, Avatar, Button, Popconfirm, Tooltip, Upload } from 'antd'
import {
  File,
  FileDoc,
  FilePdf,
  FileXls,
  FileZip,
  Trash,
  UploadSimple,
} from '@phosphor-icons/react'
import { useOutletContext } from 'react-router'
import dayjs from 'dayjs'
import { StatusTag } from '@/components/biz/StatusTag'
import { useAppDispatch, useAppSelector } from '@/app/hooks'
import {
  addFile,
  removeFile,
  selectFiles,
} from '@/features/projectDetail/projectDetailSlice'
import type { Project } from '@/features/projects/types'

const MAX_SIZE = 20 * 1024 * 1024 // 20MB
const ALLOWED_EXT = ['doc', 'docx', 'xls', 'xlsx', 'pdf', 'zip']

const EXT_ICON: Record<string, { Icon: typeof File; color: string }> = {
  doc: { Icon: FileDoc, color: '#2E5BFF' },
  docx: { Icon: FileDoc, color: '#2E5BFF' },
  xls: { Icon: FileXls, color: '#059669' },
  xlsx: { Icon: FileXls, color: '#059669' },
  pdf: { Icon: FilePdf, color: '#EF4444' },
  zip: { Icon: FileZip, color: '#D97706' },
}

function formatSize(bytes: number) {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${bytes} B`
}

const AVATAR_PALETTE = ['#2E5BFF', '#7C3AED', '#0EA5E9', '#059669', '#D97706', '#E11D48']
function avatarColor(name: string) {
  let hash = 0
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length]
}

/**
 * 基本信息：创建信息展示 + 项目文件上传（Word/Excel/PDF/ZIP，≤20MB）
 */
export function BasicInfoSection() {
  const { message } = App.useApp()
  const { project } = useOutletContext<{ project: Project }>()
  const dispatch = useAppDispatch()
  const files = useAppSelector(selectFiles(project.id))

  const infoItems = [
    { label: '项目名称', value: project.name },
    { label: '项目 ID', value: project.id, mono: true },
    { label: '项目负责人', value: project.owner },
    {
      label: '项目时间',
      value: `${project.startDate} ~ ${project.endDate}`,
    },
    {
      label: '项目状态',
      value: <StatusTag status={project.status} />,
    },
    {
      label: '创建时间',
      value: dayjs(project.createdAt).format('YYYY-MM-DD HH:mm'),
    },
  ]

  return (
    <div className="pd-section">
      {/* 创建信息 */}
      <section className="pd-card">
        <h3 className="pd-card__title">项目信息</h3>
        <div className="pd-info-grid">
          {infoItems.map((item) => (
            <div key={item.label} className="pd-info-item">
              <div className="pd-info-item__label">{item.label}</div>
              <div
                className={`pd-info-item__value${item.mono ? ' pd-info-item__value--mono' : ''}`}
              >
                {item.value}
              </div>
            </div>
          ))}
          <div className="pd-info-item">
            <div className="pd-info-item__label">项目成员</div>
            <Avatar.Group maxCount={6} size={28}>
              {project.members.map((m) => (
                <Tooltip key={m} title={m}>
                  <Avatar
                    size={28}
                    style={{ background: avatarColor(m), fontSize: 12 }}
                  >
                    {m[0]}
                  </Avatar>
                </Tooltip>
              ))}
            </Avatar.Group>
          </div>
        </div>
      </section>

      {/* 项目文件 */}
      <section className="pd-card">
        <h3 className="pd-card__title">项目文件</h3>
        <Upload.Dragger
          multiple
          showUploadList={false}
          accept=".doc,.docx,.xls,.xlsx,.pdf,.zip"
          beforeUpload={(file) => {
            const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
            if (!ALLOWED_EXT.includes(ext)) {
              message.error(`不支持 .${ext} 格式，仅支持 Word / Excel / PDF / ZIP`)
              return Upload.LIST_IGNORE
            }
            if (file.size > MAX_SIZE) {
              message.error(`「${file.name}」超过 20MB 限制`)
              return Upload.LIST_IGNORE
            }
            dispatch(
              addFile({
                projectId: project.id,
                file: {
                  id: `FILE-${Date.now().toString(36).toUpperCase()}`,
                  name: file.name,
                  size: file.size,
                  ext,
                  uploadedAt: dayjs().toISOString(),
                },
              }),
            )
            message.success(`「${file.name}」上传成功`)
            return Upload.LIST_IGNORE
          }}
        >
          <p className="pd-upload__icon">
            <UploadSimple size={36} />
          </p>
          <p className="pd-upload__text">点击或拖拽文件到此区域上传</p>
          <p className="pd-upload__hint">
            支持 Word / Excel / PDF / ZIP，单个文件不超过 20MB
          </p>
        </Upload.Dragger>

        {files.length > 0 && (
          <div className="pd-files">
            {files.map((f) => {
              const meta = EXT_ICON[f.ext] ?? { Icon: File, color: '#6B7280' }
              const Icon = meta.Icon
              return (
                <div key={f.id} className="pd-file">
                  <Icon size={22} color={meta.color} />
                  <div className="pd-file__main">
                    <div className="pd-file__name">{f.name}</div>
                    <div className="pd-file__sub">
                      {formatSize(f.size)} ·{' '}
                      {dayjs(f.uploadedAt).format('YYYY-MM-DD HH:mm')}
                    </div>
                  </div>
                  <Popconfirm
                    title="删除文件"
                    description={`确定删除「${f.name}」吗？`}
                    okText="删除"
                    cancelText="取消"
                    okButtonProps={{ danger: true }}
                    onConfirm={() =>
                      dispatch(removeFile({ projectId: project.id, fileId: f.id }))
                    }
                  >
                    <Button
                      type="text"
                      size="small"
                      danger
                      aria-label={`删除 ${f.name}`}
                      icon={<Trash size={15} />}
                    />
                  </Popconfirm>
                </div>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
