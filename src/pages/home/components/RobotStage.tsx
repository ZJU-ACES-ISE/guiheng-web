import type { CSSProperties } from 'react'
import { X } from '@phosphor-icons/react'

interface Hotspot {
  key: string
  title: string
  sub: string
  /** 标签位置（图像坐标系 %，左上角锚点） */
  chipStyle: CSSProperties
  /** 蓝点位置（图像坐标系 %，中心锚定，在机械臂关节上） */
  dotStyle: CSSProperties
  detailTitle: string
  detailRows: Array<[string, string]>
  popoverStyle: CSSProperties
}

/** ODD 大锚点与标签的位置（监测卡由页面层在右栏呈现） */
const ODD = {
  dotStyle: { left: '76%', top: '52%' } as CSSProperties,
  chipStyle: { left: '81%', top: '45%' } as CSSProperties,
}

const HOTSPOTS: Hotspot[] = [
  {
    key: 'lidar',
    title: 'LiDAR',
    sub: '128线',
    chipStyle: { left: '70%', top: '3%' },
    dotStyle: { left: '64%', top: '12%' },
    detailTitle: 'LiDAR · 128线激光雷达',
    detailRows: [
      ['线数', '128 线'],
      ['点云频率', '10 Hz'],
      ['点频', '1.53 M pts/s'],
      ['状态', '正常'],
    ],
    popoverStyle: { left: '60%', top: '14%' },
  },
  {
    key: 'cam',
    title: 'CAM',
    sub: '6 路相机',
    chipStyle: { left: '4%', top: '36%' },
    dotStyle: { left: '31%', top: '43%' },
    detailTitle: 'CAM · 6 路环视相机',
    detailRows: [
      ['路数', '6 路'],
      ['分辨率', '1920 × 1080'],
      ['帧率', '30 FPS'],
      ['状态', '正常'],
    ],
    popoverStyle: { left: '4%', top: '14%' },
  },
  {
    key: 'j2',
    title: 'J2',
    sub: '关节状态：正常',
    chipStyle: { left: '6%', top: '58%' },
    dotStyle: { left: '33%', top: '50%' },
    detailTitle: 'J2 · 腕部关节',
    detailRows: [
      ['关节角度', '-12.4°'],
      ['温度', '41.2 ℃'],
      ['力矩负载', '18%'],
      ['状态', '正常'],
    ],
    popoverStyle: { left: '28%', top: '64%' },
  },
  {
    key: 'env',
    title: '环境干扰',
    sub: '强光 75Klux',
    chipStyle: { left: '17%', bottom: '5%' },
    dotStyle: { left: '44%', top: '88%' },
    detailTitle: '环境干扰 · 强光',
    detailRows: [
      ['干扰类型', '强光'],
      ['强度', '75 Klux'],
      ['注入方式', '持续注入'],
      ['影响', '曝光补偿 +2EV'],
    ],
    popoverStyle: { left: '24%', bottom: '12%' },
  },
]

interface RobotStageProps {
  /** 当前选中点位（页面层托管）；'odd' 时右栏呈现鲁棒性监测卡 */
  selected: string | null
  onSelect: (key: string | null) => void
}

/**
 * 中间舞台：机械臂渲染图 + 可交互监测点位
 * 蓝点在机械臂关节上，标签框在旁（半透明玻璃底）；
 * 点标签/蓝点：蓝点放大变白心蓝环；普通点位弹详情气泡，
 * ODD 的鲁棒性监测卡在右栏呈现（仅选中 ODD 时）
 */
export function RobotStage({ selected, onSelect }: RobotStageProps) {
  const toggle = (key: string) => onSelect(selected === key ? null : key)
  const activeOdd = selected === 'odd'
  const activeCommon = HOTSPOTS.find((h) => h.key === selected) ?? null

  return (
    <div className="gh-stage">
      {/* inner 与图片同宽高比，所有锚点按图像坐标系定位 */}
      <div className="gh-stage__inner" onClick={() => onSelect(null)}>
        <img src="/robot.png" alt="测试机械臂" className="gh-robot__img" />

        {/* 关节蓝点（在机械臂上） */}
        {HOTSPOTS.map((h) => (
          <button
            key={`dot-${h.key}`}
            type="button"
            aria-label={`${h.title} 监测点`}
            className={`gh-stage__dot${selected === h.key ? ' gh-stage__dot--active' : ''}`}
            style={h.dotStyle}
            onClick={(e) => {
              e.stopPropagation()
              toggle(h.key)
            }}
          />
        ))}

        {/* ODD 大锚点（白心蓝环常驻，选中放大） */}
        <button
          type="button"
          aria-label="ODD 监测点"
          className={`gh-stage__marker${activeOdd ? ' gh-stage__marker--active' : ''}`}
          style={ODD.dotStyle}
          onClick={(e) => {
            e.stopPropagation()
            toggle('odd')
          }}
        />

        {/* 标签框（纯玻璃框，无内嵌点） */}
        {HOTSPOTS.map((h) => (
          <button
            key={`chip-${h.key}`}
            type="button"
            className={`gh-chip${selected === h.key ? ' gh-chip--active' : ''}`}
            style={h.chipStyle}
            onClick={(e) => {
              e.stopPropagation()
              toggle(h.key)
            }}
          >
            <span className="gh-chip__title">{h.title}</span>
            <span className="gh-chip__sub">{h.sub}</span>
          </button>
        ))}
        <button
          type="button"
          className={`gh-chip${activeOdd ? ' gh-chip--active' : ''}`}
          style={ODD.chipStyle}
          onClick={(e) => {
            e.stopPropagation()
            toggle('odd')
          }}
        >
          <span className="gh-chip__title">ODD</span>
          <span className="gh-chip__sub">2.8%</span>
        </button>

        {/* 普通点位详情气泡（ODD 的监测卡在右栏，不在此弹出） */}
        {activeCommon && (
          <div
            className="gh-pop"
            style={activeCommon.popoverStyle}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label={activeCommon.detailTitle}
          >
            <div className="gh-pop__head">
              <span className="gh-pop__title">{activeCommon.detailTitle}</span>
              <button
                type="button"
                className="gh-pop__close"
                aria-label="关闭"
                onClick={() => onSelect(null)}
              >
                <X size={14} weight="bold" />
              </button>
            </div>
            <div className="gh-pop__rows">
              {activeCommon.detailRows.map(([label, value]) => (
                <div key={label} className="gh-pop__row">
                  <span className="gh-pop__label">{label}</span>
                  <span
                    className={`gh-pop__value${
                      value === '正常' || value === '通过'
                        ? ' gh-pop__value--ok'
                        : ''
                    }`}
                  >
                    {value}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
