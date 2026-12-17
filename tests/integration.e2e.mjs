// Isolated browser contract tests with recorded fixtures. This does not claim live model execution.
import assert from "node:assert/strict";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { chromium } from "playwright";

const fixture = async (name) =>
  JSON.parse(
    await readFile(
      new URL(`./integration-fixtures/${name}.json`, import.meta.url),
      "utf8",
    ),
  );
const recorded = Object.fromEntries(
  await Promise.all(
    [
      "bootstrap",
      "draft",
      "input",
      "parameters",
      "metrics",
      "receipt",
      "run",
    ].map(async (name) => [name, await fixture(name)]),
  ),
);
const base = process.env.BASE_URL || "http://127.0.0.1:5174";
const output = process.env.QA_OUTPUT || "/tmp/guiheng-integration-qa";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox"],
  ...(process.env.CHROMIUM_PATH
    ? { executablePath: process.env.CHROMIUM_PATH }
    : {}),
});
const report = { mode: "recorded-contract-fixtures", passed: [], failed: [] };
const clone = (value) => structuredClone(value);
const downloadBody = Buffer.from('{"fixture":true}');
const downloadSha = createHash("sha256").update(downloadBody).digest("hex");
const wait = (milliseconds) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

async function harness(options = {}) {
  const context = await browser.newContext({
    viewport: options.mobile
      ? { width: 390, height: 844 }
      : { width: 1440, height: 1000 },
    locale: "zh-CN",
    timezoneId: "Asia/Shanghai",
    acceptDownloads: true,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const state = {
    draft: clone(recorded.draft),
    profile: options.profile || "owner",
    authenticated: !options.session,
    runs: [],
    startBodies: [],
    writes: [],
    polls: new Map(),
    errors: [],
    conflict: false,
  };
  if (options.formalDraft) state.draft.executionPurpose = "formal";
  const respond = (route, data, status = 200, headers = {}) =>
    route.fulfill({
      status,
      contentType: "application/json",
      body: JSON.stringify(data),
      headers,
    });
  page.on("pageerror", (error) => state.errors.push(error.message));
  const handle = async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname,
      method = req.method();
    const body = req.postDataJSON();
    if (path === "/integration/session" && method === "POST") {
      assert.equal(body.accessKey, "test-only-development-key");
      state.authenticated = true;
      state.profile = body.profile;
      return respond(route, { profile: state.profile }, 200, {
        "Set-Cookie":
          "integration_test=session; Path=/; HttpOnly; SameSite=Lax",
      });
    }
    if (path === "/integration/session" && method === "DELETE") {
      state.authenticated = false;
      return route.fulfill({ status: 204 });
    }
    if (!state.authenticated)
      return respond(
        route,
        { code: "SESSION_REQUIRED", message: "session required" },
        401,
      );
    if (method !== "GET") {
      if (state.profile === "viewer")
        return respond(
          route,
          { code: "PERMISSION_DENIED", message: "viewer is read only" },
          403,
        );
      state.writes.push({ path, method, body });
    }
    if (path === "/integration/bootstrap")
      return respond(route, { ...recorded.bootstrap, profile: state.profile });
    if (path === `/api/v1/drafts/${state.draft.draftId}`) {
      if (method === "GET") return respond(route, state.draft);
      if (method === "PATCH") {
        if (state.conflict) {
          state.draft.revision++;
          state.draft.notes = "另一个标签页的修改";
          state.conflict = false;
        }
        if (body.expectedRevision !== state.draft.revision)
          return respond(
            route,
            {
              code: "REVISION_CONFLICT",
              message: "revision conflict",
              traceId: "fixture-conflict",
              details: { currentRevision: state.draft.revision },
            },
            412,
          );
        assert.deepEqual(Object.keys(body).sort(), [
          "expectedRevision",
          "name",
          "notes",
        ]);
        state.draft = {
          ...state.draft,
          name: body.name,
          notes: body.notes,
          revision: state.draft.revision + 1,
        };
        return respond(route, state.draft);
      }
    }
    if (path.endsWith("/cases/TC-ACC-02")) {
      if (body.expectedRevision !== state.draft.revision)
        return respond(
          route,
          { code: "REVISION_CONFLICT", message: "revision conflict" },
          412,
        );
      const { expectedRevision, ...config } = body;
      assert.equal(
        config.fields.iou_threshold > 0 && config.fields.iou_threshold <= 1,
        true,
      );
      assert.equal(config.metricVersion, recorded.metrics.version);
      assert.equal(config.templateVersion, recorded.parameters.version);
      state.draft.caseConfigs["TC-ACC-02"] = config;
      state.draft.revision++;
      return respond(route, state.draft);
    }
    if (path.endsWith("/parameter-schema"))
      return respond(route, recorded.parameters);
    if (path.endsWith("/metric-definitions"))
      return respond(route, recorded.metrics);
    if (path.endsWith("/input-checks/latest") || path.endsWith("/input-checks"))
      return respond(route, {
        ...recorded.input,
        revision: state.draft.revision,
      });
    if (path.endsWith("/preflight"))
      return respond(route, {
        valid: !options.invalidPreflight,
        fingerprint: "a".repeat(64),
        errors: options.invalidPreflight
          ? [
              {
                step: 3,
                field: "dataset.id",
                code: "INPUT_REQUIRED",
                message: "请重新检查输入",
              },
            ]
          : [],
        plan: { executionPurpose: "engineering-validation" },
        at: new Date().toISOString(),
      });
    if (path.endsWith("/runs") && path.startsWith("/api/v1/drafts/")) {
      if (method === "GET")
        return respond(route, {
          draftId: state.draft.draftId,
          items: state.runs,
        });
      state.startBodies.push(body);
      const prior = state.runs.find(
        (run) => run.testRequestId === body.requestId,
      );
      if (prior)
        return respond(
          route,
          {
            ...recorded.receipt,
            requestId: body.requestId,
            runId: prior.runId,
          },
          202,
        );
      assert.equal(body.expectedRevision, state.draft.revision);
      const runId = randomUUID(),
        run = {
          ...clone(recorded.run),
          runId,
          snapshotId: randomUUID(),
          runNo: state.runs.length + 1,
          testRequestId: body.requestId,
        };
      run.snapshot.configuration = clone(state.draft);
      run.artifacts = run.artifacts.map((item) => ({
        ...item,
        downloadUrl: `/api/v1/runs/${runId}/artifacts/${item.role}`,
        sizeBytes: downloadBody.length,
        sha256: downloadSha,
      }));
      if (options.failed) {
        run.status = "failed";
        run.failureCode = "INFERENCE_FAILED";
        run.failureMessage = "模型执行失败";
        run.metrics = [];
        run.artifacts = [];
        run.sampleCount = null;
      }
      state.runs.push(run);
      state.draft.revision++;
      await wait(80);
      return respond(
        route,
        {
          ...recorded.receipt,
          requestId: body.requestId,
          runId,
          nextDraftRevision: state.draft.revision,
        },
        202,
      );
    }
    if (path.startsWith("/api/v1/commands/")) {
      const run = state.runs.find((item) => path.endsWith(item.testRequestId));
      return run
        ? respond(route, {
            ...recorded.receipt,
            requestId: run.testRequestId,
            runId: run.runId,
          })
        : respond(
            route,
            { code: "NOT_FOUND", message: "receipt missing" },
            404,
          );
    }
    if (path.includes("/artifacts/"))
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        headers: { "Content-Disposition": "attachment; filename=report.json" },
        body: '{"fixture":true}',
      });
    if (path.startsWith("/api/v1/runs/")) {
      const run = state.runs.find((item) => path.endsWith(item.runId));
      if (!run)
        return respond(
          route,
          { code: "NOT_FOUND", message: "run missing" },
          404,
        );
      const count = (state.polls.get(run.runId) || 0) + 1;
      state.polls.set(run.runId, count);
      if (options.keepRunning || count < 3)
        return respond(route, {
          ...run,
          status: count === 1 ? "queued" : "running",
          progress: 0.3,
          metrics: [],
          artifacts: [],
          sampleCount: null,
        });
      return respond(route, run);
    }
    state.errors.push(`Unexpected API: ${method} ${path}`);
    return respond(
      route,
      { code: "NOT_INTEGRATED", message: "not integrated" },
      404,
    );
  };
  await context.route(`${base}/integration/**`, handle);
  await context.route(`${base}/api/v1/**`, handle);
  return { page, context, state };
}
async function open(page) {
  await page.goto(base + "/configuration?source=backend");
  await page.getByText("配置已从服务器恢复").waitFor();
}
async function step(page, name) {
  await page.getByRole("button", { name: new RegExp(name) }).click();
}
async function launch(page) {
  await step(page, "检查并启动");
  await page.getByRole("button", { name: "保存并预检查", exact: true }).click();
  await page.getByText("当前版本预检查有效，可尝试启动").waitFor();
  await page
    .getByRole("button", { name: "启动内部验证", exact: true })
    .evaluate((button) => {
      button.click();
      button.click();
    });
  await page.waitForURL(
    (url) => url.pathname === "/execution" && url.searchParams.has("run"),
  );
}
async function check(name, task, options) {
  const h = await harness(options);
  try {
    await task(h);
    assert.deepEqual(h.state.errors, []);
    report.passed.push(name);
    console.log("PASS", name);
  } catch (error) {
    report.failed.push({ name, error: error.stack });
    console.error("FAIL", name, error.message);
    await h.page.screenshot({ path: `${output}/${name}-failure.png` });
  } finally {
    await h.context.close();
  }
}

try {
  await check(
    "development-cookie-and-no-key-storage",
    async ({ page, state }) => {
      await page.goto(base + "/configuration?source=backend");
      await page
        .getByLabel("开发访问密钥", { exact: true })
        .fill("test-only-development-key");
      await page.getByRole("button", { name: "连接联调服务" }).click();
      await page.getByText("配置已从服务器恢复").waitFor();
      assert.equal(state.authenticated, true);
      assert.equal(
        await page.evaluate(() =>
          JSON.stringify({
            local: { ...localStorage },
            session: { ...sessionStorage },
            cookie: document.cookie,
          }).includes("test-only-development-key"),
        ),
        false,
      );
      assert.equal(
        await page.evaluate(() => document.cookie.includes("integration_test")),
        false,
      );
    },
    { session: true },
  );

  await check(
    "save-restore-iou-boundary-and-version-fields",
    async ({ page, state }) => {
      await open(page);
      await page.getByLabel("配置名称", { exact: true }).fill("服务器恢复验证");
      await page.getByRole("button", { name: "保存草稿", exact: true }).click();
      await page.getByText("配置已保存到服务器 r8").waitFor();
      await page.reload();
      await page.getByText("配置已从服务器恢复").waitFor();
      assert.equal(
        await page.getByLabel("配置名称", { exact: true }).inputValue(),
        "服务器恢复验证",
      );
      await step(page, "参数与判定");
      const iou = page.getByLabel("Precision/Recall匹配IoU（ratio）", {
        exact: true,
      });
      await iou.fill("0");
      await page.getByRole("button", { name: "保存草稿", exact: true }).click();
      await page.getByText(/请按服务器参数定义填写有效/).waitFor();
      assert.equal(
        state.writes.filter((item) => item.method === "PUT").length,
        0,
      );
      await iou.fill("0.7");
      await page.getByRole("button", { name: "保存草稿", exact: true }).click();
      await page.getByText("配置已保存到服务器 r9").waitFor();
      assert.equal(
        state.draft.caseConfigs["TC-ACC-02"].fields.iou_threshold,
        0.7,
      );
      await page.screenshot({
        path: `${output}/configuration-desktop.png`,
        fullPage: true,
      });
    },
  );

  await check("draft-url-and-unsaved-input-survive-view-navigation", async ({ page, state }) => {
    await open(page);
    assert.equal(new URL(page.url()).searchParams.get("draft"), state.draft.draftId);
    const originalName = state.draft.name;
    await page.getByLabel("配置名称", { exact: true }).fill("暂未保存的输入");
    await page.getByRole("link", { name: "历史运行", exact: true }).click();
    await page.getByRole("link", { name: "测试配置", exact: true }).click();
    assert.equal(await page.getByLabel("配置名称", { exact: true }).inputValue(), "暂未保存的输入");
    assert.equal(state.draft.name, originalName);
    assert.equal(state.writes.length, 0);
  });

  await check(
    "conflict-preserves-input-and-requires-explicit-review",
    async ({ page, state }) => {
      await open(page);
      state.conflict = true;
      await page
        .getByLabel("配置名称", { exact: true })
        .fill("保留的未保存配置");
      await page.getByRole("button", { name: "保存草稿", exact: true }).click();
      await page.getByText("草稿版本冲突：未保存输入已保留").waitFor();
      assert.equal(
        await page.getByLabel("配置名称", { exact: true }).inputValue(),
        "保留的未保存配置",
      );
      assert.equal(state.writes.length, 1);
      await page
        .getByRole("button", {
          name: "保留输入，以服务器版本继续编辑",
          exact: true,
        })
        .click();
      await page.getByRole("button", { name: "保存草稿", exact: true }).click();
      await page.getByText("配置已保存到服务器 r9").waitFor();
      assert.equal(state.writes[1].body.expectedRevision, 8);
    },
  );

  await check(
    "invalid-preflight-does-not-launch",
    async ({ page, state }) => {
      await open(page);
      await step(page, "检查并启动");
      await page
        .getByRole("button", { name: "保存并预检查", exact: true })
        .click();
      await page.getByText("预检查未通过", { exact: true }).waitFor();
      assert.equal(
        await page
          .getByRole("button", { name: "启动内部验证", exact: true })
          .isDisabled(),
        true,
      );
      assert.equal(state.startBodies.length, 0);
    },
    { invalidPreflight: true },
  );

  await check(
    "two-runs-polling-download-refresh-and-frozen-history",
    async ({ page, state }) => {
      await open(page);
      await step(page, "数据与标注");
      await page
        .getByRole("button", { name: "检查真实输入", exact: true })
        .click();
      await page.getByText("输入检查有效", { exact: true }).waitFor();
      await launch(page);
      await page
        .getByTestId("run-status")
        .filter({ hasText: "执行成功" })
        .waitFor();
      assert.equal(state.startBodies.length, 1);
      const first = state.runs[0],
        count = state.polls.get(first.runId);
      await wait(2300);
      assert.equal(
        state.polls.get(first.runId),
        count,
        "Polling stopped after terminal status",
      );
      assert.equal(await page.getByText("43.08%", { exact: true }).count(), 1);
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        page.getByRole("link", { name: "report.json", exact: true }).click(),
      ]);
      assert.equal(await download.failure(), null);
      await page.reload();
      await page.getByTestId("run-id").waitFor();
      assert.equal(await page.getByTestId("run-id").textContent(), first.runId);
      await page.getByRole("link", { name: "测试配置", exact: true }).click();
      await step(page, "参数与判定");
      await page
        .getByLabel("Precision/Recall匹配IoU（ratio）", { exact: true })
        .fill("0.7");
      await page.getByRole("button", { name: "保存草稿", exact: true }).click();
      await page.getByText(/配置已保存到服务器/).waitFor();
      await launch(page);
      await page
        .getByTestId("run-status")
        .filter({ hasText: "执行成功" })
        .waitFor();
      assert.equal(state.startBodies.length, 2);
      assert.notEqual(state.runs[0].runId, state.runs[1].runId);
      assert.equal(
        state.runs[0].snapshot.configuration.caseConfigs["TC-ACC-02"].fields
          .iou_threshold,
        0.5,
      );
      assert.equal(
        state.runs[1].snapshot.configuration.caseConfigs["TC-ACC-02"].fields
          .iou_threshold,
        0.7,
      );
      await page.screenshot({
        path: `${output}/execution-desktop.png`,
        fullPage: true,
      });
      await page.getByRole("link", { name: "历史运行", exact: true }).click();
      await page.getByRole("link", { name: first.runId, exact: true }).click();
      await page.getByText("查看完整固定快照", { exact: true }).click();
      assert.match(
        await page.getByTestId("run-snapshot").textContent(),
        /"iou_threshold": 0.5/,
      );
    },
  );

  await check(
    "viewer-cannot-use-url-role-to-write",
    async ({ page, state }) => {
      await page.goto(base + "/configuration?source=backend&role=lead");
      await page.getByText("配置已从服务器恢复").waitFor();
      assert.equal(
        await page.getByLabel("配置名称", { exact: true }).isDisabled(),
        true,
      );
      await step(page, "数据与标注");
      assert.equal(
        await page
          .getByRole("button", { name: "检查真实输入", exact: true })
          .isDisabled(),
        true,
      );
      await step(page, "检查并启动");
      assert.equal(
        await page
          .getByRole("button", { name: "保存并预检查", exact: true })
          .isDisabled(),
        true,
      );
      assert.equal(state.writes.length, 0);
    },
    { profile: "viewer" },
  );

  await check(
    "formal-draft-keeps-purpose-and-cannot-start-internal-run",
    async ({ page, state }) => {
      await open(page);
      await page.getByText("formal", { exact: true }).waitFor();
      assert.equal(
        await page.getByLabel("配置名称", { exact: true }).isDisabled(),
        true,
      );
      await step(page, "检查并启动");
      assert.equal(
        await page
          .getByRole("button", { name: "保存并预检查", exact: true })
          .isDisabled(),
        true,
      );
      assert.equal(state.draft.executionPurpose, "formal");
      assert.equal(state.writes.length, 0);
    },
    { formalDraft: true },
  );

  await check(
    "failed-execution-shows-no-fabricated-score",
    async ({ page }) => {
      await open(page);
      await launch(page);
      await page
        .getByTestId("run-status")
        .filter({ hasText: "执行失败" })
        .waitFor();
      await page.getByText("模型执行失败", { exact: true }).waitFor();
      await page.getByText("服务端尚未提供结果", { exact: true }).waitFor();
      assert.equal(
        await page.getByRole("cell", { name: "0%", exact: true }).count(),
        0,
      );
    },
    { failed: true },
  );

  await check(
    "leaving-run-stops-polling",
    async ({ page, state }) => {
      await open(page);
      await launch(page);
      await page.getByTestId("run-id").waitFor();
      await page.getByRole("link", { name: "历史运行", exact: true }).click();
      const count = state.polls.get(state.runs[0].runId);
      await wait(2300);
      assert.equal(state.polls.get(state.runs[0].runId), count);
    },
    { keepRunning: true },
  );

  await check(
    "mobile-configuration-remains-usable",
    async ({ page }) => {
      await open(page);
      await step(page, "参数与判定");
      await page
        .getByLabel("Precision/Recall匹配IoU（ratio）", { exact: true })
        .waitFor();
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        true,
      );
      await page.screenshot({
        path: `${output}/configuration-mobile.png`,
        fullPage: true,
      });
    },
    { mobile: true },
  );
} finally {
  await browser.close();
  await writeFile(`${output}/report.json`, JSON.stringify(report, null, 2));
}
if (report.failed.length) process.exitCode = 1;
