import { Link } from "react-router";
import { CaretRight } from "@phosphor-icons/react";
import { MonitorCharts } from "./MonitorCharts";

/**
 * 鲁棒性监测卡片（首页右栏静态卡）
 * 图表内容抽至 MonitorCharts，与 ODD 点位气泡共用
 */
export function MonitorCard() {
  return (
    <section className="gh-card gh-monitor" aria-label="鲁棒性监测">
      <header className="gh-card__header">
        <h3 className="gh-card__title">鲁棒性监测</h3>
        <Link to="/workspace" className="gh-card__more">
          查看详情
          <CaretRight size={12} />
        </Link>
      </header>
      <MonitorCharts />
    </section>
  );
}
