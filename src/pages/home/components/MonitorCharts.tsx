import { ArrowDown, ArrowUp } from '@phosphor-icons/react'
import {
  Bar,
  BarChart,
  Cell,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from 'recharts'
import { dashboardMock } from '../mock'

const METRICS = [
  dashboardMock.monitor.ood,
  dashboardMock.monitor.intensity,
  dashboardMock.monitor.degradation,
]

/**
 * 鲁棒性监测图表内容（三指标 + 趋势线 + 分布图）
 * 首页右侧静态卡与 ODD 点位气泡共用；compact 用于气泡内的紧凑布局
 */
export function MonitorCharts({ compact = false }: { compact?: boolean }) {
  const { trend, trendThreshold, dist, distAccentFrom } = dashboardMock

  return (
    <div className={`mc${compact ? ' mc--compact' : ''}`}>
      <div className="mc__metrics">
        {METRICS.map((m) => (
          <div key={m.label}>
            <div className="gh-field-label">{m.label}</div>
            <div className="mc__value">{m.value}</div>
            <div
              className={`mc__delta${m.tone === 'danger' ? ' mc__delta--danger' : ''}`}
            >
              {m.dir === 'down' ? (
                <ArrowDown size={11} weight="bold" />
              ) : (
                <ArrowUp size={11} weight="bold" />
              )}
              {m.delta}
            </div>
          </div>
        ))}
      </div>

      <div className="mc__charts">
        <div className="mc__chart">
          <div className="mc__chart-title">性能退化趋势</div>
          <ResponsiveContainer width="100%" height={compact ? 64 : 96}>
            <LineChart data={trend} margin={{ top: 6, right: 4, bottom: 0, left: 4 }}>
              <XAxis hide dataKey="name" />
              <YAxis hide domain={[-20, 0]} />
              <ReferenceLine
                y={trendThreshold}
                stroke="var(--gh-chart-accent)"
                strokeDasharray="4 3"
                strokeWidth={1}
              />
              <Line
                type="monotone"
                dataKey="v"
                stroke="#1A1D26"
                strokeWidth={1.6}
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>

        <div className="mc__chart">
          <div className="mc__chart-title">扰动强度分布</div>
          <ResponsiveContainer width="100%" height={compact ? 64 : 96}>
            <BarChart data={dist} margin={{ top: 6, right: 4, bottom: 0, left: 4 }}>
              <XAxis hide dataKey="name" />
              <YAxis hide />
              <Bar dataKey="v" radius={[3, 3, 0, 0]} isAnimationActive={false}>
                {dist.map((_, i) => (
                  <Cell
                    key={i}
                    fill={
                      i >= distAccentFrom
                        ? 'var(--gh-chart-accent)'
                        : 'var(--gh-chart-light)'
                    }
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          <div className="mc__axis">
            <span>0</span>
            <span>0.10</span>
            <span>&gt;0.20</span>
          </div>
        </div>
      </div>
    </div>
  )
}
