import { useEffect, useRef, useState } from "react";
import { Alert, Button, Descriptions, Input, Select } from "antd";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip as ChartTooltip,
} from "recharts";
import { Graph } from "@antv/x6";
import { MetricCard, StatusTag } from "./primitives";
import { redact } from "@/features/platform/rules";
import type { UnitResult } from "@/features/platform/types";
export interface ExecutionNode {
  id: string;
  name: string;
  state: string;
  detail: string;
}
export function ExecutionGraph({
  nodes,
  edges,
  onSelect,
}: {
  nodes: ExecutionNode[];
  edges?: { source: string; target: string }[];
  onSelect: (id: string) => void;
}) {
  const element = useRef<HTMLDivElement>(null),
    select = useRef(onSelect);
  select.current = onSelect;
  useEffect(() => {
    if (!element.current) return;
    const width = element.current.clientWidth,
      graph = new Graph({
        container: element.current,
        width,
        height: 170,
        interacting: false,
        panning: true,
        mousewheel: { enabled: true, modifiers: ["ctrl"] },
        background: { color: "#f7f8fa" },
      });
    const colors: Record<string, string> = {
      SUCCEEDED: "#16805a",
      RUNNING: "#0668ee",
      FAILED: "#c93636",
      PAUSED: "#d97706",
      PENDING: "#7b8795",
      SKIPPED: "#9aa0aa",
    };
    const size = 170,
      gap = 24;
    nodes.forEach((node, index) => {
      graph.addNode({
        id: node.id,
        shape: "rect",
        x: 20 + index * (size + gap),
        y: 42,
        width: size,
        height: 80,
        attrs: {
          body: {
            fill: "#fff",
            stroke: colors[node.state] || "#7b8795",
            rx: 12,
            ry: 12,
          },
          label: {
            text: node.name + "\n" + node.detail,
            fill: "#283343",
            fontSize: 12,
            textWrap: { width: 150, height: 60 },
          },
        },
      });
      if (index && !edges)
        graph.addEdge({
          source: nodes[index - 1].id,
          target: node.id,
          attrs: {
            line: {
              stroke: "#a7b3c5",
              strokeWidth: 1.5,
              targetMarker: "classic",
            },
          },
        });
    });
    edges?.forEach((edge) =>
      graph.addEdge({
        ...edge,
        attrs: {
          line: {
            stroke: "#a7b3c5",
            strokeWidth: 1.5,
            targetMarker: "classic",
          },
        },
      }),
    );
    graph.on("node:click", ({ node }) => select.current(node.id));
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (width) graph.resize(width, 170);
    });
    observer.observe(element.current);
    return () => {
      observer.disconnect();
      graph.dispose();
    };
  }, [nodes, edges]);
  return (
    <div
      className="native-execution-graph"
      role="img"
      aria-label={
        "执行拓扑：" + nodes.map((n) => n.name + " " + n.detail).join("，")
      }
      ref={element}
    />
  );
}
export function ResourceMonitor({
  samples,
  node,
}: {
  samples: {
    at: string;
    cpu: number | null;
    memory: number | null;
    gpu: number | null;
  }[];
  node: string;
}) {
  const latest = samples.at(-1);
  return (
    <section className="native-resource-monitor">
      <div className="section-heading">
        <h3>资源监控</h3>
        <small>
          {node} · {latest?.at || "无采样时间"}
        </small>
      </div>
      <div className="native-metric-grid">
        <MetricCard
          title="CPU"
          value={latest?.cpu ?? "未知"}
          unit={latest?.cpu == null ? "" : "%"}
        />
        <MetricCard
          title="内存"
          value={latest?.memory ?? "未知"}
          unit={latest?.memory == null ? "" : "%"}
        />
        <MetricCard
          title="GPU 占用"
          value={latest?.gpu ?? "未知"}
          unit={latest?.gpu == null ? "" : "张"}
        />
      </div>
      {samples.length > 1 ? (
        <ResponsiveContainer width="100%" height={160}>
          <LineChart data={samples}>
            <XAxis dataKey="at" />
            <YAxis domain={[0, 100]} />
            <ChartTooltip />
            <Line
              dataKey="cpu"
              name="CPU %"
              stroke="#0668ee"
              isAnimationActive={false}
            />
            <Line
              dataKey="memory"
              name="内存 %"
              stroke="#9254de"
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      ) : (
        <p className="muted">当前仅有单次采样，未生成虚构趋势。</p>
      )}
    </section>
  );
}
export interface LogRecord {
  id: string;
  at: string;
  level: string;
  message: string;
}
export function LiveLogViewer({
  records,
  cursor,
  onReload,
  onExport,
}: {
  records: LogRecord[];
  cursor?: string;
  onReload?: () => void;
  onExport?: (records: LogRecord[]) => void;
}) {
  const [search, setSearch] = useState(""),
    [level, setLevel] = useState("all"),
    [paused, setPaused] = useState(false),
    viewport = useRef<HTMLDivElement>(null);
  const rows = records.filter(
    (r) => (level === "all" || r.level === level) && r.message.includes(search),
  );
  useEffect(() => {
    if (!paused)
      viewport.current?.scrollTo({ top: viewport.current.scrollHeight });
  }, [records, paused]);
  return (
    <section className="native-log-viewer">
      <div className="native-filter-bar">
        <h3>运行记录</h3>
        <Input
          aria-label="搜索日志"
          placeholder="搜索日志"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Select
          aria-label="日志级别"
          value={level}
          onChange={setLevel}
          options={["all", "INFO", "WARN", "ERROR"].map((value) => ({
            value,
            label: value === "all" ? "全部级别" : value,
          }))}
        />
        <Button onClick={() => setPaused(!paused)}>
          {paused ? "继续滚动" : "暂停滚动"}
        </Button>
        {onReload && <Button onClick={onReload}>按游标补拉</Button>}
        <Button disabled={!onExport} onClick={() => onExport?.(rows)}>
          下载脱敏日志
        </Button>
      </div>
      <div
        ref={viewport}
        className="native-log-lines"
        role="log"
        aria-live="polite"
      >
        {rows.length ? (
          rows.map((r) => (
            <div key={r.id}>
              <time>{r.at}</time> <strong>{r.level}</strong> {redact(r.message)}
            </div>
          ))
        ) : (
          <p>当前没有可用的执行日志。原始日志服务尚未接入。</p>
        )}
      </div>
      <small>最后游标：{cursor || "未提供"} · 暂停滚动不会停止任务</small>
    </section>
  );
}
export function JudgmentExplainPanel({ unit }: { unit: UnitResult }) {
  const reasons = [
    unit.value === null
      ? "必要指标未提供"
      : unit.value >= unit.m
        ? "绝对指标达到门槛"
        : "绝对指标未达到门槛",
    unit.method === "baseline"
      ? "基准不适用退化门槛"
      : unit.actualDecay === null
        ? "匹配基准缺失，退化无法计算"
        : unit.actualDecay <= (unit.decay ?? 0)
          ? "相对退化未越界"
          : "相对退化超过门槛",
  ];
  return (
    <>
      <Descriptions
        column={1}
        bordered
        items={[
          { key: "rule", label: "规则版本", children: unit.rule },
          {
            key: "map",
            label: "绝对指标门槛",
            children: (unit.value ?? "未提供") + " ≥ " + unit.m,
          },
          {
            key: "decay",
            label: "相对退化公式",
            children: "（匹配基准 − 当前单元）÷ 匹配基准 × 100%",
          },
          {
            key: "input",
            label: "输入范围",
            children: unit.n + " 个样本 · 第 " + unit.repeat + " 次重复",
          },
          {
            key: "value",
            label: "自动判定",
            children: <StatusTag status={unit.verdict} />,
          },
        ]}
      />
      <Alert
        type={unit.verdict === "通过" ? "success" : "warning"}
        message={reasons.join("；")}
        description="人工复核只能追加意见和结论，不能覆盖原始指标或自动判定。"
      />
    </>
  );
}
