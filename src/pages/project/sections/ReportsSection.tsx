import { App, Button, Empty, Popconfirm } from 'antd'
import { DownloadSimple, FilePdf, FileText, Trash } from '@phosphor-icons/react'
import { useOutletContext } from 'react-router'
import dayjs from 'dayjs'
import { useAppDispatch, useAppSelector } from '@/app/hooks'
import {
  removeReport,
  selectReports,
} from '@/features/projectDetail/projectDetailSlice'
import type { TestReport } from '@/features/projectDetail/types'
import type { Project } from '@/features/projects/types'

function formatSize(bytes: number) {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${bytes} B`
}

/**
 * 前端生成占位报告文件（HTML，可直接打开/打印成 PDF）
 * TODO(backend): 报告服务就绪后替换为预签名 URL 下载真实 PDF
 */
function downloadReport(project: Project, report: TestReport) {
  const html = `<!doctype html>
<html lang="zh-CN">
<head><meta charset="utf-8"><title>${report.name}</title>
<style>
  body{font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;max-width:720px;margin:48px auto;padding:0 24px;color:#1a1d26}
  h1{font-size:24px} .meta{color:#6b7280;font-size:13px;margin-bottom:32px}
  table{width:100%;border-collapse:collapse;margin-top:16px}
  td,th{border:1px solid #ebedf0;padding:10px 14px;font-size:14px;text-align:left}
  th{background:#f7f8fb}
  .foot{margin-top:48px;font-size:12px;color:#9ca3af}
</style></head>
<body>
  <h1>${report.name}</h1>
  <div class="meta">项目：${project.name}（${project.id}） · 来源任务：${report.taskName} · 生成时间：${dayjs(report.createdAt).format('YYYY-MM-DD HH:mm')}</div>
  <h2>核心指标</h2>
  <table>
    <tr><th>指标</th><th>基准</th><th>扰动后</th><th>退化率</th><th>判定</th></tr>
    <tr><td>mAP@0.5</td><td>0.812</td><td>0.670</td><td>-17.53%</td><td>不通过</td></tr>
    <tr><td>OOD 检测率</td><td>—</td><td>2.8%</td><td>—</td><td>通过</td></tr>
    <tr><td>扰动强度 σ</td><td>—</td><td>0.080</td><td>—</td><td>通过</td></tr>
  </table>
  <p class="foot">规衡AI · 鲁棒性测试平台生成（前端占位文件，正式报告由后端生成）</p>
</body></html>`
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `${report.name}.html`
  a.click()
  URL.revokeObjectURL(url)
}

/**
 * 结果与报告中心：报告卡片网格
 * 支持下载、删除；不支持上传与在线编辑
 */
export function ReportsSection() {
  const { message } = App.useApp()
  const { project } = useOutletContext<{ project: Project }>()
  const dispatch = useAppDispatch()
  const reports = useAppSelector(selectReports(project.id))

  return (
    <section className="pd-card">
      <div className="pd-exec__head">
        <h3 className="pd-card__title" style={{ margin: 0 }}>
          测试报告
          <span className="pd-exec__count">{reports.length} 份</span>
        </h3>
      </div>

      {reports.length === 0 ? (
        <div className="pd-empty">
          <Empty description="暂无报告，任务执行完成后将自动生成" />
        </div>
      ) : (
        <div className="rp-grid">
          {reports.map((r) => (
            <div key={r.id} className="rp-card">
              <div className="rp-card__icon">
                {r.format === 'PDF' ? (
                  <FilePdf size={26} color="#EF4444" />
                ) : (
                  <FileText size={26} color="#2E5BFF" />
                )}
              </div>
              <div className="rp-card__name">{r.name}</div>
              <div className="rp-card__meta">
                {r.taskName} · {dayjs(r.createdAt).format('YYYY-MM-DD')} ·{' '}
                {formatSize(r.size)}
              </div>
              <div className="rp-card__actions">
                <Popconfirm
                  title="删除报告"
                  description={`确定删除「${r.name}」吗？删除后不可恢复。`}
                  okText="删除"
                  cancelText="取消"
                  okButtonProps={{ danger: true }}
                  onConfirm={() => {
                    dispatch(removeReport({ projectId: project.id, reportId: r.id }))
                    message.success(`报告「${r.name}」已删除`)
                  }}
                >
                  <Button
                    type="text"
                    size="small"
                    danger
                    aria-label={`删除 ${r.name}`}
                    icon={<Trash size={15} />}
                  />
                </Popconfirm>
                <Button
                  type="link"
                  size="small"
                  icon={<DownloadSimple size={15} />}
                  onClick={() => {
                    downloadReport(project, r)
                    message.success(`「${r.name}」开始下载`)
                  }}
                >
                  下载
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
