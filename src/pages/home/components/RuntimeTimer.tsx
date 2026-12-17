import { dashboardMock } from "../mock";

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function split(seconds: number) {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return [
    { label: "天", value: pad(d) },
    { label: "小时", value: pad(h) },
    { label: "分钟", value: pad(m) },
    { label: "秒", value: pad(s) },
  ];
}

/**
 * 固定演示运行时长；真实计时应来自服务端运行时间
 * 原型：蓝色圆点标题 + 4 组大号等宽数字，右上角小单位
 */
export function RuntimeTimer() {
  const elapsed = dashboardMock.runtimeBaseSec;

  return (
    <section className="gh-timer" aria-label="演示运行时长">
      <h2 className="gh-section-title">
        <span className="gh-dot" />
        演示运行时长
      </h2>
      <div className="gh-timer__digits">
        {split(elapsed).map((unit) => (
          <div key={unit.label} className="gh-timer__unit">
            <span className="gh-timer__label">{unit.label}</span>
            <span className="gh-timer__num">{unit.value}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
