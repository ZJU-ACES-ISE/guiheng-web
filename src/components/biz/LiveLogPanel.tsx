import { useEffect, useRef, useState } from 'react'
import { Button, Segmented } from 'antd'
import { Pause, Play } from '@phosphor-icons/react'
import dayjs from 'dayjs'

export type LogLevel = 'INFO' | 'WARN' | 'ERROR'

export interface LogTemplate {
  level: LogLevel
  text: string
}

interface LogLine extends LogTemplate {
  id: number
  time: string
}

let logSeq = 0

interface LiveLogPanelProps {
  title?: string
  templates: LogTemplate[]
  height?: number
  intervalMs?: number
}

/**
 * 实时日志面板（必建组件 LiveLogViewer 一期形态）
 * 级别过滤 / 暂停滚动 / 自动滚底；游标补拉与脱敏下载待接后端
 */
export function LiveLogPanel({
  title = '实时日志',
  templates,
  height = 300,
  intervalMs = 900,
}: LiveLogPanelProps) {
  const [lines, setLines] = useState<LogLine[]>([])
  const [paused, setPaused] = useState(false)
  const [filter, setFilter] = useState<string>('全部')
  const bodyRef = useRef<HTMLDivElement>(null)
  const tplRef = useRef(templates)
  tplRef.current = templates

  useEffect(() => {
    const id = window.setInterval(() => {
      const tpl = tplRef.current[Math.floor(Math.random() * tplRef.current.length)]
      setLines((prev) => [
        ...prev.slice(-199),
        { id: ++logSeq, time: dayjs().format('HH:mm:ss.SSS'), ...tpl },
      ])
    }, intervalMs)
    return () => window.clearInterval(id)
  }, [intervalMs])

  useEffect(() => {
    if (!paused && bodyRef.current) {
      bodyRef.current.scrollTop = bodyRef.current.scrollHeight
    }
  }, [lines, paused])

  const visible =
    filter === '全部' ? lines : lines.filter((l) => l.level === filter)

  return (
    <div className="llv">
      <div className="llv__head">
        <span className="llv__title">{title}</span>
        <Segmented
          size="small"
          value={filter}
          onChange={(v) => setFilter(v as string)}
          options={['全部', 'INFO', 'WARN', 'ERROR']}
        />
        <Button
          type="text"
          size="small"
          aria-label={paused ? '继续滚动' : '暂停滚动'}
          icon={paused ? <Play size={14} /> : <Pause size={14} />}
          onClick={() => setPaused((v) => !v)}
        />
      </div>
      <div className="llv__body" style={{ height }} ref={bodyRef}>
        {visible.map((l) => (
          <div key={l.id} className="llv__line">
            <span className="llv__time">{l.time}</span>
            <span className={`llv__level llv__level--${l.level.toLowerCase()}`}>
              {l.level}
            </span>
            <span className="llv__text">{l.text}</span>
          </div>
        ))}
        {visible.length === 0 && (
          <div className="llv__empty">等待日志输出…</div>
        )}
      </div>
    </div>
  )
}
