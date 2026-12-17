import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Button,
  Checkbox,
  Descriptions,
  Form,
  Input,
  Modal,
  Select,
  Space,
} from "antd";
import type { Report } from "@/features/platform/types";
import { reportReviewSummary } from "@/features/platform/reportList";
export function downloadText(
  name: string,
  text: string,
  type = "text/plain;charset=utf-8",
) {
  const url = URL.createObjectURL(new Blob([text], { type })),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function downloadCSV(name: string, rows: unknown[][]) {
  const cell = (v: unknown) =>
    '"' +
    String(v ?? "")
      .replace(/^[=+@-]/, "'" + "$&")
      .replace(/"/g, '""') +
    '"';
  downloadText(
    name,
    "\ufeff" + rows.map((row) => row.map(cell).join(",")).join("\r\n"),
    "text/csv;charset=utf-8",
  );
}
export function ExportDialog({
  open,
  onClose,
  onExport,
  title,
  scope,
  formats = ["HTML"],
  busy = false,
}: {
  open: boolean;
  onClose: () => void;
  onExport: (values: {
    purpose: string;
    format: string;
    redacted: boolean;
  }) => Promise<void>;
  title: string;
  scope: string;
  formats?: string[];
  busy?: boolean;
}) {
  const [form] = Form.useForm();
  return (
    <Modal
      open={open}
      title={title}
      onCancel={onClose}
      okText="确认导出"
      confirmLoading={busy}
      onOk={async () => {
        const values = await form.validateFields().catch(() => null);
        if (!values) return;
        await onExport(values);
      }}
      destroyOnHidden
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={{ format: formats[0], redacted: true }}
      >
        <Descriptions
          column={1}
          items={[{ key: "scope", label: "固定范围", children: scope }]}
        />
        <Form.Item label="导出格式" name="format">
          <Select options={formats.map((value) => ({ value, label: value }))} />
        </Form.Item>
        <Form.Item
          label="用途"
          name="purpose"
          rules={[
            { required: true, whitespace: true, message: "请填写导出用途" },
          ]}
        >
          <Input.TextArea rows={3} maxLength={300} />
        </Form.Item>
        <Form.Item name="redacted" valuePropName="checked">
          <Checkbox disabled>默认脱敏，保留来源和固定版本</Checkbox>
        </Form.Item>
        <Alert
          type="info"
          showIcon
          message="导出操作记录操作者、范围、用途和文件标识；演示材料保留演示标识。"
        />
      </Form>
    </Modal>
  );
}
export function EvidenceViewer({
  open,
  onClose,
  report,
  onDownload,
  downloadDisabled = true,
  busy = false,
}: {
  open: boolean;
  onClose: () => void;
  report: Report;
  onDownload?: () => Promise<void>;
  downloadDisabled?: boolean;
  busy?: boolean;
}) {
  const source = report.source;
  const items = [
    [
      "配置快照",
      source.config.configId,
      "已保留" + (source.config.demo ? "本机" : "") + "冻结配置",
    ],
    [
      "指标明细",
      source.resultId,
      "仅含报告冻结范围内的" + (source.config.demo ? "演示" : "") + "指标",
    ],
    [
      "复核记录",
      reportReviewSummary(report) || "待复核",
      "固定生成时的复核内容",
    ],
    [
      "原始输出 / 日志",
      "原件未接入",
      "无原件下载权限；与报告查看、下载权限分开",
    ],
  ];
  return (
    <Modal
      rootClassName="native-evidence-dialog"
      open={open}
      onCancel={onClose}
      title="证据索引与下载权限"
      centered
      width={820}
      style={{ maxWidth: "calc(100vw - 32px)" }}
      destroyOnHidden
      footer={[
        <Button key="close" autoInsertSpace={false} onClick={onClose}>
          关闭
        </Button>,
        <Button key="raw" disabled title="原始证据文件服务未接入">
          下载原始证据
        </Button>,
        <Button
          key="index"
          disabled={downloadDisabled || !onDownload}
          loading={busy}
          onClick={onDownload}
        >
          下载{source.config.demo ? "演示" : "证据"}索引 JSON
        </Button>,
      ]}
    >
      <p className="native-evidence-report-title">
        {report.title} · v{report.version}
      </p>
      <div className="native-evidence-items">
        {items.map(([label, value, description]) => (
          <div className="native-evidence-item" key={label}>
            <div className="native-evidence-item-heading">
              <strong>{label}</strong>
              <span>{value}</span>
            </div>
            <p>{description}</p>
          </div>
        ))}
      </div>
      <p className="native-evidence-note">
        校验摘要未提供，未显示虚构的完整性验证结果。
      </p>
    </Modal>
  );
}
export function PdfPreview({ url }: { url: string }) {
  const canvas = useRef<HTMLCanvasElement>(null),
    [error, setError] = useState(""),
    [page, setPage] = useState(1),
    [total, setTotal] = useState(1);
  useEffect(() => {
    let disposed = false;
    let cleanup = () => {};
    void (async () => {
      try {
        const pdf = await import("pdfjs-dist");
        pdf.GlobalWorkerOptions.workerSrc = new URL(
          "pdfjs-dist/build/pdf.worker.min.mjs",
          import.meta.url,
        ).toString();
        const task = pdf.getDocument({ url, withCredentials: true });
        cleanup = () => {
          void task.destroy();
        };
        const doc = await task.promise;
        if (disposed) return;
        setTotal(doc.numPages);
        const pdfPage = await doc.getPage(page),
          viewport = pdfPage.getViewport({ scale: 1.25 }),
          element = canvas.current;
        if (!element) return;
        element.width = viewport.width;
        element.height = viewport.height;
        const context = element.getContext("2d");
        if (context)
          await pdfPage.render({ canvasContext: context, viewport }).promise;
      } catch (e) {
        if (!disposed)
          setError(e instanceof Error ? e.message : "PDF 预览失败");
      }
    })();
    return () => {
      disposed = true;
      cleanup();
    };
  }, [url, page]);
  return (
    <section>
      {error ? (
        <Alert type="error" message={error} />
      ) : (
        <canvas ref={canvas} aria-label={"报告 PDF 第 " + page + " 页"} />
      )}
      <Space>
        <Button disabled={page <= 1} onClick={() => setPage(page - 1)}>
          上一页
        </Button>
        {page} / {total}
        <Button disabled={page >= total} onClick={() => setPage(page + 1)}>
          下一页
        </Button>
      </Space>
    </section>
  );
}
