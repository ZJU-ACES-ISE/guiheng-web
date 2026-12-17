import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { Button, Descriptions, Empty, Modal } from "antd";
import type { ColumnsType } from "antd/es/table";
import { Plus } from "@phosphor-icons/react";
import { DataTable, StatusTag } from "@/components/platform/primitives";
import { can } from "@/features/platform/rules";
import { formatTime } from "@/features/platform/time";
import {
  projectCaseRows,
  projectCaseSummary,
  type ProjectCaseRow,
} from "@/features/platform/projectCases";
import type { Platform, Role, Task } from "@/features/platform/types";

export function ProjectCasesPanel({
  data,
  tasks,
  projectId,
  role,
}: {
  data: Platform;
  tasks: Task[];
  projectId: string;
  role: Role;
}) {
  const [archive, setArchive] = useState(false),
    navigate = useNavigate(),
    project = data.projects.find((p) => p.id === projectId),
    rows = projectCaseRows(tasks, data.knowledge),
    counts = projectCaseSummary(rows),
    configURL = (r: ProjectCaseRow, step = 4) =>
      "/configuration?" +
      new URLSearchParams({
        project: projectId,
        task: r.task.id,
        step: String(step),
      }),
    newConfiguration = () =>
      navigate("/configuration?project=" + encodeURIComponent(projectId));
  const columns: ColumnsType<ProjectCaseRow> = [
    {
      key: "case",
      title: "用例名称 / 版本",
      width: "15.7%",
      render: (_, r) => (
        <>
          <strong>{r.name}</strong>
          <span className="cell-sub mono">
            {r.caseId.toUpperCase()} / {r.version} · {r.type}
          </span>
        </>
      ),
    },
    {
      key: "task",
      title: "所在测试配置",
      width: "16.7%",
      render: (_, r) => (
        <>
          <strong>{r.taskName}</strong>
          <span className="cell-sub mono">{r.task.id}</span>
        </>
      ),
    },
    {
      key: "input",
      title: "输入范围与真值",
      width: "16.7%",
      render: (_, r) => (
        <>
          {r.scope}
          <span className="cell-sub">{r.annotation}</span>
        </>
      ),
    },
    {
      key: "rules",
      title: "方法与规则",
      width: "16.7%",
      render: (_, r) => (
        <>
          {r.method}
          <span className="cell-sub">{r.rule}</span>
        </>
      ),
    },
    {
      key: "status",
      title: "执行状态",
      width: "16.7%",
      render: (_, r) => (
        <>
          <StatusTag status={r.status} />
          <span className="cell-sub">
            {r.run ? "已生成运行快照" : "尚未启动运行"}
          </span>
        </>
      ),
    },
    {
      key: "actions",
      title: "操作",
      width: "17.5%",
      render: (_, r) => (
        <div className="native-project-case-actions">
          {r.run ? (
            <Link
              to={
                "/execution?" +
                new URLSearchParams({
                  run: r.run.snapshot.runId,
                  case: r.caseId,
                  from: "cases",
                })
              }
            >
              查看用例执行 ↗
            </Link>
          ) : (
            r.configured && (
              <Button
                type="primary"
                size="small"
                disabled={!can(role, "task.write")}
                onClick={() => navigate(configURL(r, 5))}
              >
                开始执行
              </Button>
            )
          )}
          <Link to={configURL(r)}>
            {r.configured ? "查看用例配置" : "继续配置"} ↗
          </Link>
        </div>
      ),
    },
  ];
  return (
    <>
      <section
        className="native-project-cases-summary"
        aria-label="项目用例概览"
      >
        {[
          ["已引用用例", counts.referenced, "当前项目的测试配置"],
          ["已完成配置", counts.configured, "可纳入下一次执行计划"],
          ["待完成配置", counts.pending, "需要补充输入或规则"],
          ["正在执行", counts.running, "运行快照已冻结"],
        ].map(([label, value, help]) => (
          <div className="native-project-case-metric" key={label}>
            <div>
              <span>{label}</span>
              <small>{help}</small>
            </div>
            <strong>{value}</strong>
          </div>
        ))}
      </section>
      <section
        className="native-project-cases-panel"
        aria-labelledby="project-cases-title"
      >
        <div className="native-project-cases-header">
          <div>
            <h2 id="project-cases-title">
              项目用例 <span>{rows.length}</span>
            </h2>
            <p>
              按测试配置展示已引用用例；已启动运行使用独立快照，不会被后续修改覆盖。
            </p>
          </div>
          <div className="native-project-cases-toolbar">
            <Button disabled={!project} onClick={() => setArchive(true)}>
              项目档案
            </Button>
            <Button
              type="primary"
              icon={<Plus size={14} weight="bold" aria-hidden />}
              disabled={!project || !can(role, "task.write")}
              onClick={newConfiguration}
            >
              新建测试配置
            </Button>
          </div>
        </div>
        {rows.length ? (
          <DataTable
            className="native-project-cases-table"
            columns={columns}
            dataSource={rows}
            pagination={false}
            scroll={{ x: 1100 }}
            tableLayout="fixed"
          />
        ) : (
          <Empty
            className="native-project-cases-empty"
            description={
              <>
                <strong>当前项目还没有已引用用例</strong>
                <p>
                  先在测试配置中选择已发布用例，再为每条用例保存输入范围、真值和执行规则。
                </p>
              </>
            }
          >
            <Button
              type="primary"
              disabled={!project || !can(role, "task.write")}
              onClick={newConfiguration}
            >
              新建测试配置
            </Button>
          </Empty>
        )}
      </section>
      <Modal
        title={"项目档案 · " + (project?.name || "")}
        open={archive}
        onCancel={() => setArchive(false)}
        footer={<Button onClick={() => setArchive(false)}>关闭</Button>}
        width={700}
      >
        <p>
          项目的基础信息与成员在此集中查看；测试配置、运行与报告均在项目范围内关联。
        </p>
        {project && (
          <Descriptions
            column={1}
            items={[
              { key: "tasks", label: "测试配置", children: tasks.length },
              {
                key: "runs",
                label: "历史运行",
                children: tasks.reduce((n, t) => n + t.runs.length, 0),
              },
              { key: "id", label: "项目编号", children: project.id },
              {
                key: "owner",
                label: "项目负责人",
                children: project.owner || "—",
              },
              {
                key: "members",
                label: "项目成员",
                children: project.members.join("、") || "—",
              },
              {
                key: "organization",
                label: "责任单位",
                children: project.organization || "—",
              },
              {
                key: "createdAt",
                label: "创建时间",
                children: formatTime(project.createdAt, "YYYY/MM/DD HH:mm"),
              },
              {
                key: "description",
                label: "项目说明",
                children: project.description || "暂未填写项目说明",
              },
            ]}
          />
        )}
      </Modal>
    </>
  );
}
