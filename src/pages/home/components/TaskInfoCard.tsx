import { Link } from "react-router";
import { Progress } from "antd";
import { CaretRight } from "@phosphor-icons/react";
import { dashboardMock } from "../mock";

/**
 * 任务执行信息卡片
 * 原型：任务名 + 运行状态、大百分比 + 线性进度 + 环形进度、底部三项统计
 */
export function TaskInfoCard() {
  const { task } = dashboardMock;

  return (
    <section className="gh-card gh-task" aria-label="任务执行信息">
      <header className="gh-card__header">
        <h3 className="gh-card__title">任务执行信息</h3>
        <Link to="/workspace" className="gh-card__more">
          查看详情
          <CaretRight size={12} />
        </Link>
      </header>

      <div className="gh-task__name-row">
        <div>
          <div className="gh-field-label">任务名称</div>
          <div className="gh-task__name">{task.name}</div>
        </div>
        <span className="gh-status">
          <span className="gh-dot" />
          {task.status}
        </span>
      </div>

      <div className="gh-task__progress">
        <div className="gh-task__progress-main">
          <div className="gh-field-label">任务进度</div>
          <div className="gh-task__percent">{task.progress}%</div>
          <Progress
            aria-label="演示任务进度"
            percent={task.progress}
            showInfo={false}
            strokeColor="var(--gh-primary)"
            trailColor="var(--gh-track)"
            strokeWidth={6}
          />
        </div>
        <Progress
          aria-label="演示任务进度"
          type="circle"
          percent={task.progress}
          showInfo={false}
          size={92}
          strokeWidth={7}
          strokeLinecap="round"
          strokeColor="var(--gh-primary)"
          trailColor="var(--gh-track)"
        />
      </div>

      <div className="gh-task__stats">
        <div>
          <div className="gh-field-label">已完成场景</div>
          <div className="gh-field-value">{task.done}</div>
        </div>
        <div>
          <div className="gh-field-label">预计剩余时间</div>
          <div className="gh-field-value">{task.eta}</div>
        </div>
        <div>
          <div className="gh-field-label">开始时间</div>
          <div className="gh-field-value">{task.startedAt}</div>
        </div>
      </div>
    </section>
  );
}
