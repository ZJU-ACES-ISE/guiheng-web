import { useState } from 'react'
import { App, Button, Descriptions, Drawer, Steps, Tag, Upload } from 'antd'
import {
  CheckCircle,
  Cube,
  DownloadSimple,
  UploadSimple,
} from '@phosphor-icons/react'
import { useOutletContext } from 'react-router'
import { useAppDispatch, useAppSelector } from '@/app/hooks'
import {
  selectAdaptation,
  setAdaptation,
} from '@/features/projectDetail/projectDetailSlice'
import { MOCK_MODELS } from '@/features/projectDetail/mock'
import type { ModelItem } from '@/features/projectDetail/types'
import type { Project } from '@/features/projects/types'

const STEP_ITEMS = [
  { title: '上传适配清单' },
  { title: '解析校验' },
  { title: '沙箱预运行' },
  { title: '适配通过' },
]

/**
 * 模型与适配：四步适配流程 + 配置规则下载/上传 + 模型卡片
 */
export function ModelsSection() {
  const { message } = App.useApp()
  const { project } = useOutletContext<{ project: Project }>()
  const dispatch = useAppDispatch()
  const adaptation = useAppSelector(selectAdaptation(project.id))
  const [activeModel, setActiveModel] = useState<ModelItem | null>(null)

  /** 下载配置规则模板（前端生成 YAML，无需后端） */
  const onDownloadRule = () => {
    const content = [
      '# 规衡AI 模型适配规则配置（模板）',
      `# 项目：${project.name}（${project.id}）`,
      'version: "1.0"',
      'adapters:',
      ...MOCK_MODELS.map(
        (m) => `  - model: ${m.name}\n    task: ${m.task}\n    input_shape: "${m.inputShape}"\n    dtype: float32`,
      ),
      'sandbox:',
      '  pre_run: true',
      '  timeout_sec: 300',
    ].join('\n')
    const url = URL.createObjectURL(
      new Blob([content], { type: 'text/yaml;charset=utf-8' }),
    )
    const a = document.createElement('a')
    a.href = url
    a.download = '适配规则模板.yaml'
    a.click()
    URL.revokeObjectURL(url)
    message.success('配置规则模板已开始下载')
  }

  /** 上传配置规则：驱动四步流程（解析校验 → 沙箱预运行 → 适配通过） */
  const onRuleUploaded = (fileName: string) => {
    dispatch(setAdaptation({ projectId: project.id, step: 1, ruleFile: fileName }))
    window.setTimeout(
      () => dispatch(setAdaptation({ projectId: project.id, step: 2, ruleFile: fileName })),
      1200,
    )
    window.setTimeout(
      () => dispatch(setAdaptation({ projectId: project.id, step: 3, ruleFile: fileName })),
      2600,
    )
    window.setTimeout(() => {
      dispatch(setAdaptation({ projectId: project.id, step: 4, ruleFile: fileName }))
      message.success('适配通过，模型已就绪')
    }, 4200)
  }

  return (
    <div className="pd-section">
      {/* 适配流程 */}
      <section className="pd-card">
        <div className="pd-adapt__head">
          <Steps
            className="pd-adapt__steps"
            current={adaptation.step}
            items={STEP_ITEMS}
            labelPlacement="vertical"
          />
          <div className="pd-adapt__actions">
            <Button icon={<DownloadSimple size={16} />} onClick={onDownloadRule}>
              下载配置规则
            </Button>
            <Upload
              showUploadList={false}
              accept=".yaml,.yml,.json"
              beforeUpload={(file) => {
                onRuleUploaded(file.name)
                message.success(`配置规则「${file.name}」已上传，开始解析校验`)
                return Upload.LIST_IGNORE
              }}
            >
              <Button type="primary" icon={<UploadSimple size={16} />}>
                上传配置规则
              </Button>
            </Upload>
          </div>
        </div>
        {adaptation.ruleFile && (
          <div className="pd-adapt__rule">
            当前规则：{adaptation.ruleFile}
            {adaptation.step >= 4 && (
              <Tag color="success" style={{ marginLeft: 8 }}>
                适配通过
              </Tag>
            )}
          </div>
        )}
      </section>

      {/* 模型卡片 */}
      <section className="pd-card">
        <h3 className="pd-card__title">模型列表（{MOCK_MODELS.length}）</h3>
        <div className="pd-models">
          {MOCK_MODELS.map((m) => (
            <button
              key={m.id}
              type="button"
              className="pd-model"
              onClick={() => setActiveModel(m)}
            >
              <Cube size={26} className="pd-model__icon" />
              <div className="pd-model__name">{m.name}</div>
              <div className="pd-model__task">{m.task}</div>
              <div
                className={`pd-model__adapt${m.adapted ? ' pd-model__adapt--ok' : ''}`}
              >
                {m.adapted ? (
                  <>
                    <CheckCircle size={12} weight="fill" /> 已适配
                  </>
                ) : (
                  '待适配'
                )}
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 模型详情 */}
      <Drawer
        title={activeModel ? `${activeModel.name} · ${activeModel.task}` : ''}
        open={Boolean(activeModel)}
        onClose={() => setActiveModel(null)}
        width={420}
      >
        {activeModel && (
          <>
            <Descriptions
              column={1}
              size="small"
              items={[
                { key: 'v', label: '模型版本', children: activeModel.version },
                { key: 'f', label: '训练框架', children: activeModel.framework },
                { key: 'i', label: '输入规格', children: activeModel.inputShape },
                { key: 'p', label: '参数量', children: activeModel.params },
                {
                  key: 'a',
                  label: '适配状态',
                  children: activeModel.adapted ? (
                    <Tag color="success">已适配</Tag>
                  ) : (
                    <Tag>待适配</Tag>
                  ),
                },
              ]}
            />
            <p className="pd-model__desc">{activeModel.description}</p>
          </>
        )}
      </Drawer>
    </div>
  )
}
