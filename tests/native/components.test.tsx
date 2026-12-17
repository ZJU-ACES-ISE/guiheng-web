import React from "react";
import { it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "antd";
import {
  ExportDialog,
  EvidenceViewer,
} from "../../src/components/platform/exports";
import { readDemo } from "../../src/features/platform/demoRepository";
afterEach(cleanup);
it("导出对话框阻止空用途并传递固定脱敏格式", async () => {
  const onExport = vi.fn().mockResolvedValue(undefined),
    user = userEvent.setup();
  render(
    <App>
      <ExportDialog
        open
        title="导出报告"
        scope="REPORT-001 v2"
        onClose={() => {}}
        onExport={onExport}
      />
    </App>,
  );
  await user.click(screen.getByRole("button", { name: /确.*认.*导.*出/ }));
  expect(await screen.findByText("请填写导出用途")).toBeInTheDocument();
  expect(onExport).not.toHaveBeenCalled();
  await user.type(screen.getByLabelText("用途"), "项目验收");
  await user.click(screen.getByRole("button", { name: /确.*认.*导.*出/ }));
  expect(onExport).toHaveBeenCalledWith({
    format: "HTML",
    redacted: true,
    purpose: "项目验收",
  });
});

it("证据弹窗展示冻结引用，原件和未授权索引不能下载", async () => {
  localStorage.clear();
  const report = readDemo().reports.find((r) => r.kind === "diagnostic")!;
  const onDownload = vi.fn().mockResolvedValue(undefined);
  render(
    <App>
      <EvidenceViewer
        open
        report={report}
        onClose={() => {}}
        onDownload={onDownload}
      />
    </App>,
  );
  expect(
    await screen.findByRole("dialog", { name: "证据索引与下载权限" }),
  ).toBeInTheDocument();
  expect(screen.getByText("准确性 待复核 / 鲁棒性 待复核")).toBeInTheDocument();
  expect(screen.getByText("SNAP-DEMO-001")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "下载原始证据" })).toBeDisabled();
  const indexButton = screen.getByRole("button", { name: "下载演示索引 JSON" });
  expect(indexButton).toBeDisabled();
  await userEvent.click(indexButton);
  expect(onDownload).not.toHaveBeenCalled();
});

it("证据弹窗允许授权索引下载并可通过底部按钮关闭", async () => {
  localStorage.clear();
  const report = readDemo().reports.find((r) => r.kind === "diagnostic")!;
  const onDownload = vi.fn().mockResolvedValue(undefined),
    onClose = vi.fn();
  render(
    <App>
      <EvidenceViewer
        open
        report={report}
        onClose={onClose}
        onDownload={onDownload}
        downloadDisabled={false}
      />
    </App>,
  );
  await userEvent.click(
    screen.getByRole("button", { name: "下载演示索引 JSON" }),
  );
  expect(onDownload).toHaveBeenCalledTimes(1);
  await userEvent.click(
    screen.getByRole("button", { name: "关闭", exact: true }),
  );
  expect(onClose).toHaveBeenCalledTimes(1);
});
