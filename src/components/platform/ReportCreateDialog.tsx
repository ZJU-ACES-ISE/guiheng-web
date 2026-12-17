import { useEffect, useRef, useState, type ComponentRef } from "react";
import { App, Button, Checkbox, Form, Input, Modal, Select } from "antd";
import { Check, X } from "@phosphor-icons/react";
import { Link, useNavigate } from "react-router";
import { usePlatform, errorMessage } from "@/features/platform/usePlatform";
import { can, resultOf, reportGate } from "@/features/platform/rules";
import { samples } from "@/features/platform/demoRepository";
import {
  reportCreateDraft,
  reportSourceSignature,
  reportTemplates,
  templateKey,
} from "@/features/platform/reportCreate";
import type { Platform, Report } from "@/features/platform/types";

function sourceFor(data: Platform, runId: string, project: string) {
  const run = data.tasks
    .filter((t) => !project || t.draft.project === project)
    .flatMap((t) => t.runs)
    .find((r) => r.snapshot.runId === runId);
  return run
    ? data.mode === "demo"
      ? resultOf(run, samples)
      : data.results?.[runId] || resultOf(run, {})
    : null;
}

export function ReportCreateDialog({
  data,
  project,
  previous,
  onClose,
}: {
  data: Platform;
  project: string;
  previous?: Report;
  onClose: () => void;
}) {
  const runs = data.tasks
    .filter((t) => !project || t.draft.project === project)
    .flatMap((t) => t.runs);
  const [draft, setDraft] = useState(() => reportCreateDraft(runs, previous));
  const [captured, setCaptured] = useState(() =>
    sourceFor(data, draft.runId, project),
  );
  const [refreshing, setRefreshing] = useState(false);
  const [submitBusy, setSubmitBusy] = useState(false);
  const [error, setError] = useState("");
  const [form] = Form.useForm();
  const [opener] = useState(() => document.activeElement as HTMLElement | null);
  useEffect(() => {
    // The dialog is portaled to body; keep the blurred page out of keyboard navigation.
    const background = document.querySelector<HTMLElement>("[data-native-ui]");
    if (!background) return;
    const wasInert = background.inert;
    background.inert = true;
    return () => {
      background.inert = wasInert;
    };
  }, []);
  function close() {
    onClose();
    requestAnimationFrame(() => {
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    });
  }
  const titleInput = useRef<ComponentRef<typeof Input>>(null);
  const submitting = useRef(false);
  const { execute, busy, role, refetch } = usePlatform();
  const { message } = App.useApp();
  const navigate = useNavigate();
  const latest = sourceFor(data, draft.runId, project);
  const stale =
    reportSourceSignature(latest) !== reportSourceSignature(captured);
  const range =
    draft.kind === "formal"
      ? captured?.config.cases.map((c) => c.id) || []
      : draft.range;
  const issues = captured
    ? reportGate(captured, draft.kind, range)
    : ["来源运行不可用，请重新选择或刷新生成条件"];
  if (stale) issues.push("来源结果或复核已变化，请刷新生成条件后确认");
  if (!["formal", "diagnostic"].includes(draft.kind))
    issues.push("请选择有效的报告类别");
  if (!reportTemplates.some((t) => templateKey(t) === draft.template))
    issues.push("所选模板版本不可用，请重新选择模板");
  if (!draft.formats.length) issues.push("至少选择一种目标格式");
  const locked = busy || submitBusy || refreshing;
  async function submit() {
    if (
      submitting.current ||
      locked ||
      issues.length ||
      !can(role, "report.export")
    )
      return;
    submitting.current = true;
    try {
      const values = await form.validateFields().catch(() => null);
      if (!values || !captured) return;
      setSubmitBusy(true);
      setError("");
      const result = await execute(
        "report.create",
        draft.runId,
        captured.config.projectId,
        {
          title: values.title.trim(),
          kind: draft.kind,
          template: draft.template,
          range,
          formats: draft.formats,
          previousId: previous?.id,
          sourceSignature: reportSourceSignature(captured),
        },
      );
      if (!result) {
        setError(
          "报告未生成，输入已保留。请检查提示，必要时刷新生成条件后重试。",
        );
        return;
      }
      message.success("报告固定版本已生成");
      close();
      navigate(
        "/reports?report=" + result.id + (project ? "&project=" + project : ""),
      );
    } finally {
      submitting.current = false;
      setSubmitBusy(false);
    }
  }
  return (
    <Modal
      open
      centered
      width={840}
      rootClassName="native-report-create-dialog"
      title={
        <div>
          <p>固定运行、结果与复核版本</p>
          <h2>{previous ? "生成报告新版本" : "生成报告"}</h2>
        </div>
      }
      closeIcon={<X size={18} aria-hidden />}
      maskClosable={false}
      closable={!locked}
      keyboard={!locked}
      onCancel={close}
      afterOpenChange={(visible) => {
        if (visible) titleInput.current?.focus({ preventScroll: true });
      }}
      footer={
        <>
          <Button autoInsertSpace={false} disabled={locked} onClick={close}>
            取消
          </Button>
          <Button
            type="primary"
            loading={submitBusy}
            disabled={locked || !!issues.length || !can(role, "report.export")}
            onClick={submit}
          >
            生成报告预览
          </Button>
        </>
      }
    >
      {previous && (
        <div className="native-report-create-banner">
          本次新增报告版本，旧版正文与引用的复核保持不变。
        </div>
      )}
      <Form
        form={form}
        layout="vertical"
        requiredMark={false}
        disabled={locked}
        initialValues={{ title: draft.title }}
        onFinish={submit}
      >
        <div className="native-report-create-grid">
          <Form.Item
            className="native-report-create-full"
            label="来源运行"
            htmlFor="report-create-run"
            extra="从列表明确选择运行，历史报告不会自动切换到最近一次运行。"
          >
            <Select
              id="report-create-run"
              aria-label="来源运行"
              disabled={!!previous || locked}
              value={draft.runId || undefined}
              placeholder="暂无已提交运行"
              onChange={(runId) => {
                const next = sourceFor(data, runId, project);
                setCaptured(next);
                setError("");
                const title = next ? next.config.taskName + " · 报告" : "";
                setDraft((d) => ({
                  ...d,
                  runId,
                  title,
                  range: next?.config.cases.map((c) => c.id) || [],
                }));
                form.setFieldValue("title", title);
              }}
              options={[
                ...(draft.runId &&
                !runs.some((r) => r.snapshot.runId === draft.runId)
                  ? [
                      {
                        value: draft.runId,
                        label: draft.runId + " · 所选运行不可用",
                      },
                    ]
                  : []),
                ...runs.map((r) => ({
                  value: r.snapshot.runId,
                  label: `${r.snapshot.projectName} / ${r.snapshot.runId} · ${r.snapshot.taskName} · ${r.runtime.run === "SUCCEEDED" ? "已结束" : r.runtime.run}`,
                })),
              ]}
            />
          </Form.Item>
          <Form.Item
            className="native-report-create-full"
            name="title"
            label="报告名称"
            rules={[
              { required: true, whitespace: true, message: "请填写报告名称" },
            ]}
          >
            <Input ref={titleInput} placeholder="填写便于检索的报告名称" />
          </Form.Item>
          <Form.Item label="报告类别" htmlFor="report-create-kind">
            <Select
              id="report-create-kind"
              aria-label="报告类别"
              value={draft.kind}
              onChange={(kind) => setDraft((d) => ({ ...d, kind }))}
              options={[
                { value: "formal", label: "完整正式报告" },
                { value: "diagnostic", label: "诊断材料" },
              ]}
            />
          </Form.Item>
          <Form.Item label="模板" htmlFor="report-create-template">
            <Select
              id="report-create-template"
              aria-label="模板"
              value={draft.template}
              onChange={(template) => setDraft((d) => ({ ...d, template }))}
              options={reportTemplates.map((t) => ({
                value: templateKey(t),
                label: t.name + " / " + t.version,
              }))}
            />
          </Form.Item>
          <fieldset className="native-report-create-full">
            <legend>
              报告范围{draft.kind === "formal" ? " · 完整运行固定全选" : ""}
            </legend>
            {captured ? (
              <Checkbox.Group
                value={range}
                disabled={draft.kind === "formal" || locked}
                onChange={(value) =>
                  setDraft((d) => ({ ...d, range: value.map(String) }))
                }
                options={captured.config.cases.map((c) => ({
                  label: c.name,
                  value: c.id,
                }))}
              />
            ) : (
              <p>来源运行不存在，无法选择范围。</p>
            )}
          </fieldset>
          <fieldset className="native-report-create-full">
            <legend>目标格式</legend>
            <Checkbox.Group
              value={draft.formats}
              disabled={locked}
              onChange={(value) =>
                setDraft((d) => ({ ...d, formats: value.map(String) }))
              }
              options={["PDF", "DOCX"]}
            />
            <p>
              当前生成可交互预览与 HTML 演示文件；PDF 可用浏览器打印另存，DOCX
              生成服务未接入。
            </p>
          </fieldset>
        </div>
      </Form>
      <section className="native-report-create-gate" aria-label="生成条件">
        <h3>生成条件</h3>
        {captured && (
          <p className="native-report-create-source">
            {captured.config.runId} · {captured.config.configId} ·{" "}
            {captured.resultId}
          </p>
        )}
        <div aria-live="polite">
          {issues.length ? (
            <div className="native-report-create-warning">
              <ul>
                {issues.map((issue) => (
                  <li key={issue}>{issue}</li>
                ))}
              </ul>
              {captured && (
                <Link
                  to={
                    "/execution?run=" + captured.config.runId + "&tab=results"
                  }
                  onClick={close}
                >
                  查看来源结果 / 完成复核 ↗
                </Link>
              )}
            </div>
          ) : (
            <p className="native-report-create-ready">
              <Check size={14} aria-hidden />
              当前范围满足生成条件；技术未通过不阻断完整报告。
            </p>
          )}
        </div>
        <Button
          type="link"
          size="small"
          loading={refreshing}
          disabled={busy || submitBusy}
          onClick={async () => {
            setRefreshing(true);
            setError("");
            try {
              const fresh = await refetch().unwrap();
              setCaptured(sourceFor(fresh, draft.runId, project));
              message.success("生成条件已刷新");
            } catch (e) {
              setError("刷新失败：" + errorMessage(e));
            } finally {
              setRefreshing(false);
            }
          }}
        >
          刷新生成条件
        </Button>
      </section>
      {error && (
        <p className="native-report-create-error" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}
