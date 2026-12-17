import { useEffect, useState } from 'react'
import { Button, Tag } from 'antd'
import {
  CaretRight,
  ChartBar,
  Cube,
  Database,
  Folder,
  ShieldCheck,
  SlidersHorizontal,
  Waveform,
} from '@phosphor-icons/react'
import { useOutletContext } from 'react-router'
import { jitter, useRealtimeSeries } from '@/hooks/useRealtimeSeries'
import { RealtimeLineChart } from '@/components/biz/RealtimeLineChart'
import { LiveLogPanel } from '@/components/biz/LiveLogPanel'
import type { LogTemplate } from '@/components/biz/LiveLogPanel'
import type { Project } from '@/features/projects/types'
import { MetricConfigModal } from '../components/MetricConfigModal'

const STEP_DEFS = [
  { Icon: Database, title: '数据加载' },
  { Icon: Waveform, title: '扰动生成' },
  { Icon: Cube, title: '模型推理' },
  { Icon: ChartBar, title: '指标计算' },
  { Icon: ShieldCheck, title: '阈值判定' },
  { Icon: Folder, title: '证据保存' },
]

const LOG_TEMPLATES: LogTemplate[] = [
  { level: 'INFO', text: '[数据加载] batch #367 loaded (12.4 samples/s)' },
  { level: 'INFO', text: '[扰动生成] 高斯噪声 σ=0.080 注入完成' },
  { level: 'INFO', text: '[模型推理] frame 8842 latency=27.9ms' },
  { level: 'INFO', text: '[指标计算] mAP@0.5=0.812 (window=200)' },
  { level: 'INFO', text: '[阈值判定] frame 8841 通过' },
  { level: 'INFO', text: '[证据保存] evidence #367 saved' },
  { level: 'WARN', text: '[指标计算] 单帧退化率 4.8%，接近阈值 5%' },
  { level: 'WARN', text: '[扰动生成] 强度 σ 达到上限 80%' },
  { level: 'ERROR', text: '[数据加载] 样本 1052 校验失败，已跳过' },
]

interface LiveMetrics {
  progress: number
  latency: number
  fps: number
  gpu: number
  mem: number
  storage: number
}

/**
 * 推理执行：六步流水线 + 实时监控指标 + 实时日志 + 指标值配置
 * 步骤可展示数据 / 各用例指标是否一致等待确认，当前按原型 mock
 */
export function InferenceSection() {
  const { project } = useOutletContext<{ project: Project }>()
  const [configOpen, setConfigOpen] = useState(false)
  const [m, setM] = useState<LiveMetrics>({
    progress: 367,
    latency: 28.6,
    fps: 35.0,
    gpu: 78,
    mem: 9.6,
    storage: 1.2,
  })

  // 模拟流水线实时推进（接 WebSocket 后由事件驱动）
  useEffect(() => {
    const id = window.setInterval(() => {
      setM((prev) => {
        const progress = Math.min(1000, prev.progress + Math.floor(jitter(2, 2)))
        return {
          progress,
          latency: Math.max(12, jitter(28.6, 3)),
          fps: Math.max(8, jitter(35, 2.5)),
          gpu: Math.min(99, Math.max(20, jitter(78, 8))),
          mem: Math.max(4, jitter(9.6, 0.4)),
          storage: 1.2 + progress * 0.0033,
        }
      })
    }, 1000)
    return () => window.clearInterval(id)
  }, [])

  const stepRows: Array<Array<[string, string]>> = [
    [
      ['状态', '运行中'],
      ['进度', `${m.progress} / 1,000`],
      ['速度', '12.4 样本/s'],
    ],
    [
      ['状态', '运行中'],
      ['当前扰动', '高斯噪声'],
      ['强度', 'σ = 0.080'],
    ],
    [
      ['状态', '运行中'],
      ['推理延迟', `${m.latency.toFixed(1)} ms`],
      ['吞吐', `${m.fps.toFixed(1)} FPS`],
    ],
    [
      ['状态', '运行中'],
      ['当前指标', 'mAP@0.5'],
      ['窗口', '最近 200 帧'],
    ],
    [
      ['状态', '运行中'],
      ['判定结果', '通过'],
      ['接近阈值', '否'],
    ],
    [
      ['状态', '运行中'],
      ['已保存', `${m.progress} 条`],
      ['存储', `${m.storage.toFixed(1)} GB`],
    ],
  ]

  const latencySeries = useRealtimeSeries(() => m.latency)
  const fpsSeries = useRealtimeSeries(() => m.fps)
  const gpuSeries = useRealtimeSeries(() => m.gpu)
  const memSeries = useRealtimeSeries(() => m.mem)

  return (
    <div className="pd-section">
      {/* 六步流水线 */}
      <section className="pd-card">
        <div className="cs-infer__head">
          <h3 className="pd-card__title" style={{ margin: 0 }}>
            推理执行流水线
          </h3>
          <Button
            icon={<SlidersHorizontal size={15} />}
            onClick={() => setConfigOpen(true)}
          >
            指标值配置
          </Button>
        </div>
        <div className="cs-steps">
          {STEP_DEFS.map(({ Icon, title }, i) => (
            <div key={title} className="cs-steps__wrap">
              <div className="cs-step">
                <div className="cs-step__head">
                  <Icon size={20} className="cs-step__icon" />
                  <span className="cs-step__no">{i + 1}</span>
                  <span className="cs-step__title">{title}</span>
                </div>
                <div className="cs-step__rows">
                  {stepRows[i].map(([label, value]) => (
                    <div key={label} className="cs-step__row">
                      <span className="cs-step__label">{label}：</span>
                      <span
                        className={`cs-step__value${
                          label === '状态' ? ' cs-step__value--ok' : ''
                        }`}
                      >
                        {value}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              {i < STEP_DEFS.length - 1 && (
                <CaretRight size={16} className="cs-steps__arrow" />
              )}
            </div>
          ))}
        </div>
      </section>

      {/* 实时监控 + 日志 */}
      <div className="cs-infer__grid">
        <section className="pd-card">
          <div className="cs-infer__head">
            <h3 className="pd-card__title" style={{ margin: 0 }}>
              实时监控指标
            </h3>
            <Tag color="blue">采样间隔 1s</Tag>
          </div>
          <div className="cs-charts">
            <div className="cs-chart">
              <div className="cs-chart__title">推理延迟</div>
              <RealtimeLineChart data={latencySeries} unit=" ms" />
            </div>
            <div className="cs-chart">
              <div className="cs-chart__title">吞吐</div>
              <RealtimeLineChart data={fpsSeries} unit=" FPS" color="#7C3AED" />
            </div>
            <div className="cs-chart">
              <div className="cs-chart__title">GPU 利用率</div>
              <RealtimeLineChart data={gpuSeries} unit=" %" color="#059669" />
            </div>
            <div className="cs-chart">
              <div className="cs-chart__title">显存占用</div>
              <RealtimeLineChart
                data={memSeries}
                unit=" GB"
                color="#D97706"
                precision={2}
              />
            </div>
          </div>
        </section>

        <section className="pd-card cs-log-card">
          <LiveLogPanel templates={LOG_TEMPLATES} height={392} />
        </section>
      </div>

      {configOpen && (
        <MetricConfigModal
          projectId={project.id}
          onClose={() => setConfigOpen(false)}
        />
      )}
    </div>
  )
}
