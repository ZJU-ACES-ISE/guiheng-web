import { useEffect, useState } from 'react'
import { App, Button, Segmented, Tag } from 'antd'
import { Camera, Play, VideoCamera } from '@phosphor-icons/react'
import { jitter, useRealtimeSeries } from '@/hooks/useRealtimeSeries'
import { RealtimeLineChart } from '@/components/biz/RealtimeLineChart'
import { LiveLogPanel } from '@/components/biz/LiveLogPanel'
import type { LogTemplate } from '@/components/biz/LiveLogPanel'

const SUB_CAMERAS = ['环视 · 左', '环视 · 右', '后视']

const LOG_TEMPLATES: LogTemplate[] = [
  { level: 'INFO', text: '[仿真] frame 2210 render ok (60Hz)' },
  { level: 'INFO', text: '[传感器] CAM-FRONT 30Hz / LiDAR 10Hz 同步正常' },
  { level: 'INFO', text: '[车辆] 车速 60.2 km/h，方向盘转角 -2.1°' },
  { level: 'INFO', text: '[录制] segment 12 saved (2.1 GB)' },
  { level: 'INFO', text: '[场景] 行人横穿触发，距离 42.5 m' },
  { level: 'WARN', text: '[传感器] CAM-LEFT 丢帧 1' },
  { level: 'WARN', text: '[仿真] 物理引擎步长抖动 3.2ms' },
  { level: 'ERROR', text: '[录制] segment 11 写入重试成功' },
]

const CHART_METRICS = [
  { key: 'speed', label: '车速', unit: ' km/h', base: 60, amp: 4, color: '#2E5BFF', precision: 1 },
  { key: 'accel', label: '加速度', unit: ' m/s²', base: 0, amp: 0.6, color: '#7C3AED', precision: 2 },
  { key: 'steer', label: '方向盘转角', unit: ' °', base: 0, amp: 8, color: '#059669', precision: 1 },
  { key: 'brake', label: '制动压力', unit: ' MPa', base: 0.4, amp: 0.3, color: '#D97706', precision: 2 },
]

interface Shot {
  id: number
  label: string
  time: string
}

let shotSeq = 3

function fmt(sec: number) {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

/** 单个可切换指标的曲线图面板（支持曲线图转换） */
function MetricChart({ title }: { title: string }) {
  const [active, setActive] = useState(CHART_METRICS[0].key)
  const metric = CHART_METRICS.find((x) => x.key === active)!
  const data = useRealtimeSeries(() => jitter(metric.base, metric.amp))

  return (
    <div className="cs-chart cs-chart--switch">
      <div className="cs-chart__head">
        <span className="cs-chart__title">{title}</span>
        <Segmented
          size="small"
          value={active}
          onChange={(v) => setActive(v as string)}
          options={CHART_METRICS.map((x) => ({ value: x.key, label: x.label }))}
        />
      </div>
      <RealtimeLineChart
        key={metric.key}
        data={data}
        unit={metric.unit}
        color={metric.color}
        precision={metric.precision}
      />
    </div>
  )
}

/**
 * 仿真监控：视频展示（1 主 + 3 子）+ 开始/中间/结尾截图 +
 * 可切换曲线图 + 实时日志
 */
export function SimulationSection() {
  const { message } = App.useApp()
  const [sec, setSec] = useState(0)
  const [shots, setShots] = useState<Shot[]>([
    { id: 1, label: '开始', time: '00:00' },
    { id: 2, label: '中间', time: '01:23' },
    { id: 3, label: '结尾', time: '02:46' },
  ])

  useEffect(() => {
    const id = window.setInterval(() => setSec((v) => v + 1), 1000)
    return () => window.clearInterval(id)
  }, [])

  const onCapture = () => {
    const shot: Shot = { id: ++shotSeq, label: '手动截图', time: fmt(sec) }
    setShots((prev) => [...prev, shot])
    message.success(`已截图（${shot.time}）`)
  }

  return (
    <div className="pd-section">
      {/* 视频区 */}
      <section className="pd-card">
        <div className="cs-infer__head">
          <h3 className="pd-card__title" style={{ margin: 0 }}>
            仿真视频
          </h3>
          <Tag color="red">LIVE</Tag>
        </div>
        <div className="cs-videos">
          <div className="cs-video cs-video--main">
            <div className="cs-video__tag">
              <span className="cs-video__live" />
              前置主摄
            </div>
            <Play size={44} weight="fill" className="cs-video__play" />
            <span className="cs-video__time">{fmt(sec)}</span>
          </div>
          {SUB_CAMERAS.map((name) => (
            <div key={name} className="cs-video">
              <div className="cs-video__tag">
                <span className="cs-video__live" />
                {name}
              </div>
              <VideoCamera size={26} className="cs-video__play" />
              <span className="cs-video__time">{fmt(sec)}</span>
            </div>
          ))}
        </div>
      </section>

      {/* 截图 */}
      <section className="pd-card">
        <div className="cs-infer__head">
          <h3 className="pd-card__title" style={{ margin: 0 }}>
            视频截图
          </h3>
          <Button icon={<Camera size={15} />} onClick={onCapture}>
            截图
          </Button>
        </div>
        <div className="cs-shots">
          {shots.map((s) => (
            <div key={s.id} className="cs-shot">
              <div className="cs-shot__thumb">
                <span className="cs-shot__label">{s.label}</span>
              </div>
              <div className="cs-shot__time">{s.time}</div>
            </div>
          ))}
        </div>
      </section>

      {/* 曲线图 + 日志 */}
      <div className="cs-infer__grid">
        <section className="pd-card">
          <h3 className="pd-card__title">车辆状态曲线</h3>
          <div className="cs-charts">
            <MetricChart title="曲线 A" />
            <MetricChart title="曲线 B" />
          </div>
        </section>
        <section className="pd-card cs-log-card">
          <LiveLogPanel templates={LOG_TEMPLATES} height={300} />
        </section>
      </div>
    </div>
  )
}
