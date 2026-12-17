import { Line, LineChart, ResponsiveContainer, XAxis, YAxis } from 'recharts'
import type { SeriesPoint } from '@/hooks/useRealtimeSeries'

interface RealtimeLineChartProps {
  data: SeriesPoint[]
  color?: string
  unit?: string
  height?: number
  precision?: number
}

/**
 * 实时曲线图（隐藏坐标轴，左上角展示最新值）
 */
export function RealtimeLineChart({
  data,
  color = '#2E5BFF',
  unit,
  height = 88,
  precision = 1,
}: RealtimeLineChartProps) {
  const latest = data[data.length - 1]?.v
  return (
    <div className="rtc">
      <div className="rtc__value">
        {latest !== undefined ? latest.toFixed(precision) : '--'}
        {unit && <span className="rtc__unit">{unit}</span>}
      </div>
      <ResponsiveContainer width="100%" height={height}>
        <LineChart data={data} margin={{ top: 4, right: 2, bottom: 0, left: 2 }}>
          <XAxis hide dataKey="t" />
          <YAxis hide domain={['dataMin', 'dataMax']} />
          <Line
            type="monotone"
            dataKey="v"
            stroke={color}
            strokeWidth={1.8}
            dot={false}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
