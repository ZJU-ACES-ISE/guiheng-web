import { useEffect, useRef, useState } from 'react'

export interface SeriesPoint {
  t: number
  v: number
}

/**
 * 实时时序数据 Hook：按间隔追加数据点，保留最近 maxPoints 个
 * 一期前端模拟实时流；接 WebSocket 后替换为事件驱动
 */
export function useRealtimeSeries(
  gen: () => number,
  intervalMs = 1000,
  maxPoints = 30,
): SeriesPoint[] {
  const genRef = useRef(gen)
  genRef.current = gen

  const [data, setData] = useState<SeriesPoint[]>(() =>
    Array.from({ length: maxPoints }, (_, i) => ({
      t: Date.now() - (maxPoints - i) * intervalMs,
      v: gen(),
    })),
  )

  useEffect(() => {
    const id = window.setInterval(() => {
      setData((prev) => [
        ...prev.slice(-(maxPoints - 1)),
        { t: Date.now(), v: genRef.current() },
      ])
    }, intervalMs)
    return () => window.clearInterval(id)
  }, [intervalMs, maxPoints])

  return data
}

/** 以 base 为中心、±amp 抖动的随机数发生器 */
export function jitter(base: number, amp: number) {
  return base + (Math.random() - 0.5) * 2 * amp
}
