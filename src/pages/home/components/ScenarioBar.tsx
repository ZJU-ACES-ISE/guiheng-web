import {
  City,
  CloudLightning,
  MoonStars,
  Mountains,
  RoadHorizon,
} from '@phosphor-icons/react'
import { dashboardMock } from '../mock'

const SCENARIO_ICONS: Record<string, typeof City> = {
  city: City,
  highway: RoadHorizon,
  rural: Mountains,
  weather: CloudLightning,
  night: MoonStars,
  highway2: RoadHorizon,
}

/**
 * 底部场景标签条
 * 原型：一排白色圆角胶囊卡，线性图标 + 场景名 + 占比
 */
export function ScenarioBar() {
  return (
    <div className="gh-scenarios">
      {dashboardMock.scenarios.map((s) => {
        const Icon = SCENARIO_ICONS[s.key] ?? City
        return (
          <div key={s.key} className="gh-scenario">
            <Icon size={26} weight="regular" className="gh-scenario__icon" />
            <div>
              <div className="gh-scenario__name">{s.name}</div>
              <div className="gh-scenario__value">{s.value}</div>
            </div>
          </div>
        )
      })}
    </div>
  )
}
