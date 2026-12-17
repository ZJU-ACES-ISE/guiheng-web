import { App, Button, Empty, Popconfirm, Tag, Upload } from 'antd'
import {
  ArrowLeft,
  PencilSimple,
  Plus,
  Trash,
  UploadSimple,
} from '@phosphor-icons/react'
import { useState } from 'react'
import { Link, Navigate, useParams } from 'react-router'
import { AppHeader } from '@/pages/home/components/AppHeader'
import { useAppDispatch, useAppSelector } from '@/app/hooks'
import {
  importCases,
  removeCase,
  selectLib,
} from '@/features/knowledge/knowledgeSlice'
import type { RegulationCase } from '@/features/projectDetail/types'
import { CaseFormModal } from './components/CaseFormModal'

/**
 * 解析上传的用例文件（CSV：编号,名称,场景；JSON：[{code,name,scenario}]）
 */
function parseCaseFile(text: string, fileName: string) {
  if (fileName.endsWith('.json')) {
    const arr = JSON.parse(text) as Array<Partial<RegulationCase>>
    if (!Array.isArray(arr)) throw new Error('JSON 需为用例数组')
    return arr
      .filter((c) => c.code && c.name)
      .map((c) => ({
        code: String(c.code).trim(),
        name: String(c.name).trim(),
        scenario: String(c.scenario ?? '城市道路').trim(),
      }))
  }
  // CSV：首行可为表头
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.split(/[,，]/).map((s) => s.trim()))
    .filter(
      (cols) =>
        cols.length >= 2 && cols[0] && cols[1] && !/^(编号|code)$/i.test(cols[0]),
    )
    .map((cols) => ({
      code: cols[0],
      name: cols[1],
      scenario: cols[2] || '城市道路',
    }))
}

/**
 * 知识库用例列表页
 * 标准库只读；自定义库支持用例添加 / 编辑 / 删除 / 上传导入（CSV、JSON）
 */
export function KnowledgeLibPage() {
  const { message } = App.useApp()
  const { libId = '' } = useParams()
  const dispatch = useAppDispatch()
  const lib = useAppSelector(selectLib(libId))
  const [caseModal, setCaseModal] = useState<{
    open: boolean
    editing: RegulationCase | null
  }>({ open: false, editing: null })

  if (!lib) return <Navigate to="/knowledge" replace />
  const editable = lib.kind === 'custom'

  const onUpload = (file: File) => {
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const parsed = parseCaseFile(String(reader.result), file.name.toLowerCase())
        const existing = new Set(lib.cases.map((c) => c.code))
        const fresh = parsed.filter((c) => !existing.has(c.code))
        dispatch(
          importCases({
            libId: lib.id,
            cases: fresh.map((c) => ({
              ...c,
              id: `${lib.id}-${c.code}`,
              regulationId: lib.id,
              regulationName: lib.code || lib.name,
            })),
          }),
        )
        message.success(
          `导入完成：新增 ${fresh.length} 条${
            parsed.length - fresh.length > 0
              ? `，跳过重复编号 ${parsed.length - fresh.length} 条`
              : ''
          }`,
        )
      } catch (e) {
        message.error(`解析失败：${e instanceof Error ? e.message : '文件格式不正确'}`)
      }
    }
    reader.readAsText(file)
  }

  return (
    <div className="kb">
      <AppHeader />

      <div className="pd__head">
        <Link to="/knowledge" className="pd__back">
          <ArrowLeft size={14} weight="bold" />
          返回
        </Link>
        <h2 className="pd__title">{lib.name}</h2>
        <Tag>{lib.code}</Tag>
        <Tag color={editable ? 'blue' : 'default'}>
          {editable ? '自定义库 · 可编辑' : '标准库 · 只读'}
        </Tag>
      </div>

      <div className="kb__body">
        <section className="pd-card">
          <div className="pd-exec__head">
            <h3 className="pd-card__title" style={{ margin: 0 }}>
              测试用例
              <span className="pd-exec__count">{lib.cases.length} 条</span>
            </h3>
            {editable && (
              <div className="ws__actions">
                <Upload
                  accept=".csv,.json"
                  showUploadList={false}
                  beforeUpload={(file) => {
                    onUpload(file)
                    return Upload.LIST_IGNORE
                  }}
                >
                  <Button icon={<UploadSimple size={15} />}>上传用例</Button>
                </Upload>
                <Button
                  type="primary"
                  icon={<Plus size={15} weight="bold" />}
                  onClick={() => setCaseModal({ open: true, editing: null })}
                >
                  添加用例
                </Button>
              </div>
            )}
          </div>

          {lib.cases.length === 0 ? (
            <div className="pd-empty">
              <Empty
                description={
                  editable
                    ? '暂无用例，点击右上角「添加用例」或「上传用例」'
                    : '该标准库暂无用例'
                }
              />
            </div>
          ) : (
            <div className="pd-cases">
              {lib.cases.map((c) => (
                <div key={c.id} className="pd-case">
                  <span className="pd-case__code">{c.code}</span>
                  <div className="pd-case__main">
                    <div className="pd-case__name">{c.name}</div>
                  </div>
                  <Tag>{c.scenario}</Tag>
                  {editable && (
                    <>
                      <Button
                        type="text"
                        size="small"
                        aria-label={`编辑 ${c.code}`}
                        icon={<PencilSimple size={15} />}
                        onClick={() => setCaseModal({ open: true, editing: c })}
                      />
                      <Popconfirm
                        title="删除用例"
                        description={`确定删除用例 ${c.code}「${c.name}」吗？`}
                        okText="删除"
                        cancelText="取消"
                        okButtonProps={{ danger: true }}
                        onConfirm={() => {
                          dispatch(removeCase({ libId: lib.id, caseId: c.id }))
                          message.success(`用例 ${c.code} 已删除`)
                        }}
                      >
                        <Button
                          type="text"
                          size="small"
                          danger
                          aria-label={`删除 ${c.code}`}
                          icon={<Trash size={15} />}
                        />
                      </Popconfirm>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {caseModal.open && (
        <CaseFormModal
          lib={lib}
          editing={caseModal.editing}
          onClose={() => setCaseModal({ open: false, editing: null })}
        />
      )}
    </div>
  )
}
