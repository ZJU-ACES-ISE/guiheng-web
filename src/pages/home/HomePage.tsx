import { isDemo } from "@/features/platform/types";
import { Navigate } from "react-router";
import { useState } from "react";
import { AppHeader } from "./components/AppHeader";
import { RuntimeTimer } from "./components/RuntimeTimer";
import { TaskInfoCard } from "./components/TaskInfoCard";
import { RobotStage } from "./components/RobotStage";
import { MonitorCard } from "./components/MonitorCard";
import { ScenarioBar } from "./components/ScenarioBar";
import { dashboardMock } from "./mock";
import "./home.css";

const MODEL_FIELDS = [
  { label: "当前模型", value: dashboardMock.model.name },
  { label: "模型版本", value: dashboardMock.model.version },
  { label: "训练框架", value: dashboardMock.model.framework },
  { label: "数据集", value: dashboardMock.model.dataset },
  { label: "场景覆盖", value: dashboardMock.model.coverage },
];

/**
 * 首页：测试运行监控大屏（1:1 原型实现）
 * 布局：顶栏 / 左列（计时器+模型信息+任务卡）+ 机械臂舞台（点位可交互）+
 * 右栏鲁棒性监测卡（仅选中 ODD 点位时呈现）/ 底部场景条
 */
export function HomePage() {
  // 监测点位选中态：默认 ODD（首屏即呈现监测卡，与原型构图一致）
  const [selected, setSelected] = useState<string | null>("odd");

  if (!isDemo) return <Navigate to="/workspace" replace />;
  return (
    <div className="gh-home">
      <AppHeader />

      <main className="gh-main">
        {/* 左列 */}
        <div className="gh-main__left">
          <RuntimeTimer />

          <div className="gh-model-grid">
            {MODEL_FIELDS.map((f) => (
              <div key={f.label}>
                <div className="gh-field-label">{f.label}</div>
                <div className="gh-field-value">{f.value}</div>
              </div>
            ))}
            <div>
              <div className="gh-field-label">连接状态</div>
              <div className="gh-field-value gh-field-value--link">
                <span className="gh-dot" />
                演示场景
              </div>
            </div>
          </div>

          <TaskInfoCard />
        </div>

        {/* 机械臂舞台 */}
        <RobotStage selected={selected} onSelect={setSelected} />

        {/* 右侧鲁棒性监测卡：仅 ODD 选中时呈现 */}
        <div className="gh-main__right">
          {selected === "odd" && <MonitorCard />}
        </div>
      </main>

      <ScenarioBar />
      <div className="gh-demo-label" role="note">
        原型静态演示 · 页面数据不代表真实执行结果
      </div>
    </div>
  );
}
