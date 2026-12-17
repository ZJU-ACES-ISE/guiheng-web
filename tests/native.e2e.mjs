import assert from "node:assert/strict";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import AxeBuilder from "@axe-core/playwright";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE
    ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href
    : "playwright"
);
const base = process.env.BASE_URL || "http://127.0.0.1:5173",
  output = process.env.QA_OUTPUT || "/tmp/guiheng-native-qa";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox"],
  ...(process.env.CHROMIUM_PATH
    ? { executablePath: process.env.CHROMIUM_PATH }
    : {}),
});
const passed = [],
  failed = [],
  accessibility = [];
async function login(page) {
  if (!page.url().includes("/login")) return;
  await page.getByLabel("邮箱", { exact: true }).fill("native-qa@example.com");
  await page.getByLabel("密码", { exact: true }).fill("native-qa-only");
  await page.locator('button[type="submit"]').click();
}
async function route(page, path) {
  await page.goto(base + path, { waitUntil: "domcontentloaded" });
  await page.waitForURL((url) => url.pathname === "/login");
  await login(page);
  await page.locator("[data-native-ui]").waitFor();
  await page.locator("#main").waitFor();
  await page.locator(".native-loading").waitFor({ state: "hidden" });
  await page.locator(".ant-message-notice").waitFor({ state: "hidden" });
  assert.equal(await page.locator("iframe").count(), 0);
}
async function spa(page, path) {
  await page.evaluate((path) => {
    history.pushState(null, "", path);
    dispatchEvent(new PopStateEvent("popstate"));
  }, path);
  await page.locator("#main").waitFor();
  await page.locator(".native-loading").waitFor({ state: "hidden" });
}
async function check(name, fn, viewport = { width: 1440, height: 1000 }) {
  if (
    process.env.TEST_FILTER &&
    !new RegExp(process.env.TEST_FILTER).test(name)
  )
    return;
  const ctx = await browser.newContext({
      viewport,
      locale: "zh-CN",
      timezoneId: "Asia/Shanghai",
      reducedMotion: "reduce",
    }),
    page = await ctx.newPage(),
    errors = [];
  page.setDefaultTimeout(12000);
  page.on("pageerror", (error) => errors.push(error.message));
  await ctx.tracing.start({
    screenshots: true,
    snapshots: true,
    sources: true,
  });
  try {
    await fn(page, ctx);
    assert.deepEqual(errors, [], "No uncaught page errors");
    passed.push(name);
    console.log("PASS", name);
  } catch (error) {
    failed.push({ name, error: error.stack });
    console.error("FAIL", name, error.message);
    await page
      .screenshot({
        path: output + "/" + name + "-failure.png",
        fullPage: true,
      })
      .catch(() => {});
    await writeFile(
      output + "/" + name + "-failure.txt",
      (await page.locator("body").innerText()).slice(0, 16000),
    );
    await ctx.tracing.stop({ path: output + "/" + name + "-trace.zip" });
  } finally {
    await ctx.close();
  }
}
try {
  for (const width of [1440, 390])
    for (const [name, path] of Object.entries({
      workspace: "/workspace",
      projects: "/projects",
      tasks: "/tasks?project=PRJ-DEMO-001",
      configuration: "/configuration?task=TASK-DEMO-001&project=PRJ-DEMO-001",
      models: "/models",
      knowledge: "/knowledge",
      execution: "/execution?run=RUN-DEMO-001",
      reports: "/reports",
      system: "/system",
    })) {
      await check(
        name + "-" + width,
        async (page) => {
          const missing = [];
          page.on("response", (r) => {
            if (r.url().startsWith(base) && r.status() >= 400)
              missing.push(r.url());
          });
          await route(page, path);
          assert.ok((await page.locator("#main").innerText()).length > 40);
          assert.deepEqual(missing, []);
          await page.mouse.move(0, 0);
          await page.screenshot({
            path: output + "/" + name + "-" + width + ".png",
            fullPage: true,
            animations: "disabled",
          });
          assert.ok(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth + 1,
            ),
            "Page fits viewport; tables and stages scroll inside containers",
          );
          if (width === 1440) {
            const axe = await new AxeBuilder({ page })
              .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
              .analyze();
            accessibility.push({
              page: name,
              violations: axe.violations.map((v) => ({
                id: v.id,
                impact: v.impact,
                nodes: v.nodes.map((n) => ({
                  target: n.target,
                  summary: n.failureSummary,
                })),
              })),
            });
            assert.equal(
              axe.violations.filter((v) =>
                ["critical", "serious"].includes(v.impact),
              ).length,
              0,
              "No serious or critical WCAG violations",
            );
          }
        },
        { width, height: width === 390 ? 844 : 1000 },
      );
    }
  await check("navigation-history-and-permissions", async (page) => {
    await route(page, "/workspace");
    await page.getByRole("menuitem", { name: "知识库" }).click();
    await page.waitForURL("**/knowledge");
    await page.getByRole("menuitem", { name: "报告与结果" }).click();
    await page.waitForURL("**/reports");
    await page.goBack();
    await page.waitForURL("**/knowledge");
    await page.goForward();
    await page.waitForURL("**/reports");
    await spa(page, "/workspace?role=viewer");
    await page.getByText("当前只读：可以查看配置、运行与复核记录。").waitFor();
    assert.equal(await page.locator("#newTask").isDisabled(), true);
    await spa(page, "/system?role=viewer&tab=users");
    assert.equal(
      await page.getByRole("button", { name: "维护授权" }).count(),
      0,
    );
  });
  await check("system-users-and-roles", async (page) => {
    await route(page, "/system?tab=users");
    const panel = page.locator(".native-users-panel");
    const rows = panel.locator(".native-users-table tr.ant-table-row");
    const count = panel.locator(".native-users-count");
    const before = await page.evaluate(() =>
      localStorage.getItem("reggauge-native-platform-v1"),
    );
    await page.getByText("5 个用户 · 5 类角色", { exact: true }).waitFor();
    assert.equal(await rows.count(), 5);
    assert.deepEqual(
      await panel
        .locator(".native-users-table thead th:visible")
        .allTextContents(),
      [
        "用户",
        "角色 / 组织",
        "授权范围",
        "账号状态",
        "最近登录 · 示例",
        "操作",
      ],
    );
    assert.equal(await panel.locator(".ant-pagination").count(), 0);
    assert.equal(
      await panel.getByRole("button", { name: "维护授权" }).count(),
      0,
    );
    assert.equal(
      await panel.getByRole("button", { name: "导出用户清单" }).count(),
      0,
    );
    await panel.getByLabel("搜索用户", { exact: true }).fill(" user-demo-003 ");
    await page.waitForFunction(
      () =>
        document.querySelector(".native-users-count")?.textContent ===
        "1 个匹配用户",
    );
    assert.match(await rows.first().innerText(), /测试工程师 B/);
    await panel.getByRole("button", { name: "重置", exact: true }).click();
    await panel
      .locator('.ant-select[aria-label="用户角色"] .ant-select-selector')
      .click();
    await page
      .locator(
        ".ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option",
      )
      .filter({ hasText: /^测试负责人$/ })
      .click();
    await page.waitForFunction(
      () =>
        document.querySelector(".native-users-count")?.textContent ===
        "1 个匹配用户",
    );
    assert.match(await rows.first().innerText(), /测试负责人 A/);
    await panel.getByLabel("搜索用户", { exact: true }).fill("不存在的用户");
    await count.getByText("0 个匹配用户", { exact: true }).waitFor();
    await panel.getByText("没有符合筛选条件的记录", { exact: true }).waitFor();
    await panel.getByRole("button", { name: "重置", exact: true }).click();
    await count.getByText("5 个匹配用户", { exact: true }).waitFor();
    // Repeated quick closes must restore focus to the exact row action.
    for (const [index, name] of ["平台管理员 D", "测试负责人 A"].entries()) {
      const trigger = rows
        .nth(index)
        .getByRole("button", { name: "查看授权 ↗", exact: true });
      await trigger.click();
      const drawer = page.locator(
        ".native-system-detail-drawer.ant-drawer-open",
      );
      await drawer.getByRole("heading", { name, exact: true }).waitFor();
      await drawer
        .getByRole("heading", { name: "角色与范围", exact: true })
        .waitFor();
      await page.keyboard.press("Escape");
      await page
        .locator(".native-system-detail-drawer")
        .waitFor({ state: "hidden" });
      await page.waitForFunction(
        (button) => document.activeElement === button,
        await trigger.elementHandle(),
      );
    }
    await panel.getByRole("tab", { name: "角色权限矩阵", exact: true }).click();
    await panel.locator(".native-users-permissions").waitFor();
    assert.equal(await panel.locator(".native-users-roles article").count(), 5);
    await panel
      .getByRole("columnheader", { name: "测试负责人", exact: true })
      .waitFor();
    assert.equal(
      await panel.locator("th.native-users-current-role").innerText(),
      "测试负责人",
    );
    await panel.getByRole("tab", { name: /用户列表/ }).click();
    await rows.first().waitFor();
    await panel.getByRole("button", { name: "刷新", exact: true }).click();
    await page.locator(".native-loading").waitFor({ state: "hidden" });
    assert.equal(
      await page.evaluate(() =>
        localStorage.getItem("reggauge-native-platform-v1"),
      ),
      before,
    );
    await spa(page, "/system?role=admin&tab=users");
    await panel
      .getByRole("button", { name: "维护授权", exact: true })
      .first()
      .waitFor();
    assert.equal(
      await panel
        .getByRole("button", { name: "维护授权", exact: true })
        .first()
        .isEnabled(),
      true,
    );
    await spa(page, "/system?role=viewer&tab=users");
    await page
      .getByRole("banner")
      .getByText("只读查看者 C", { exact: true })
      .waitFor();
    await panel
      .getByRole("button", { name: "维护授权" })
      .first()
      .waitFor({ state: "hidden" });
    assert.equal(
      await panel.getByRole("button", { name: "维护授权" }).count(),
      0,
    );
    assert.equal(await rows.count(), 5);
  });
  await check("system-storage-and-adapters", async (page) => {
    await route(page, "/system?tab=storage");
    const panel = page.locator(".native-integrations-panel");
    const storageRows = panel.locator(".native-storage-table tr.ant-table-row");
    const adapterRows = panel.locator(
      ".native-adapters-table tr.ant-table-row",
    );
    const count = panel.locator(".native-integrations-count:visible");
    const before = await page.evaluate(() =>
      localStorage.getItem("reggauge-native-platform-v1"),
    );
    async function select(label, text) {
      await panel
        .locator('.ant-select[aria-label="' + label + '"] .ant-select-selector')
        .click();
      await page
        .locator(
          ".ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option",
        )
        .filter({ hasText: text })
        .click();
    }
    async function details(rows, buttonName, prefix) {
      const total = await rows.count();
      for (let i = 0; i < total; i++) {
        const row = rows.nth(i),
          name = await row.locator("strong").first().innerText();
        const trigger = row.getByRole("button", {
          name: buttonName,
          exact: true,
        });
        await trigger.click();
        const drawer = page.locator(
          ".native-system-detail-drawer.ant-drawer-open",
        );
        await drawer.getByRole("heading", { name, exact: true }).waitFor();
        await drawer.getByText(prefix + (i + 1), { exact: true }).waitFor();
        await page.keyboard.press("Escape");
        await page
          .locator(".native-system-detail-drawer")
          .waitFor({ state: "hidden" });
        await page.waitForFunction(
          (button) => document.activeElement === button,
          await trigger.elementHandle(),
        );
      }
    }
    assert.equal(await storageRows.count(), 3);
    assert.equal(await panel.locator(".ant-pagination").count(), 0);
    assert.equal(
      await panel.getByRole("button", { name: /维\s*护/, exact: true }).count(),
      0,
    );
    assert.deepEqual(
      await panel
        .locator(".native-storage-table thead th:visible")
        .allTextContents(),
      [
        "存储源",
        "类型 / 用途",
        "可用性",
        "容量使用 · 示例",
        "项目范围",
        "操作",
      ],
    );
    assert.equal(
      await storageRows.locator(".native-integrations-status.green").count(),
      2,
    );
    await storageRows.last().getByText("连接异常", { exact: true }).waitFor();
    await storageRows.last().getByText("未知", { exact: true }).waitFor();
    assert.equal((await panel.innerText()).includes("null"), false);
    await panel.getByLabel("搜索存储", { exact: true }).fill(" ARCHIVE ");
    await count.getByText("1 项匹配记录", { exact: true }).waitFor();
    await select("连接状态", /^连接正常$/);
    await count.getByText("0 项匹配记录", { exact: true }).waitFor();
    await panel.getByText("没有符合筛选条件的记录", { exact: true }).waitFor();
    await select("连接状态", /^连接异常$/);
    await count.getByText("1 项匹配记录", { exact: true }).waitFor();
    await panel.getByRole("button", { name: "重置", exact: true }).click();
    await count.getByText("3 项匹配记录", { exact: true }).waitFor();
    await details(storageRows, "查看详情 ↗", "受控存储 / STORAGE-DEMO-0");
    await panel.getByRole("tab", { name: /平台适配器/ }).click();
    await count.getByText("7 项匹配记录", { exact: true }).waitFor();
    assert.equal(await adapterRows.count(), 7);
    await select("适配器状态", /^待接入$/);
    await count.getByText("1 项匹配记录", { exact: true }).waitFor();
    assert.match(await adapterRows.innerText(), /CARLA/);
    await panel.getByLabel("搜索适配器", { exact: true }).fill("不存在的版本");
    await count.getByText("0 项匹配记录", { exact: true }).waitFor();
    await panel.getByRole("tab", { name: /受控存储/ }).click();
    await count.getByText("3 项匹配记录", { exact: true }).waitFor();
    await panel.getByRole("tab", { name: /平台适配器/ }).click();
    await count.getByText("0 项匹配记录", { exact: true }).waitFor();
    await panel.getByRole("button", { name: "重置", exact: true }).click();
    await count.getByText("7 项匹配记录", { exact: true }).waitFor();
    await details(adapterRows, "查看版本 ↗", "平台适配器 / PLUGIN-DEMO-0");
    await panel.getByRole("button", { name: "刷新", exact: true }).click();
    await page.locator(".native-loading").waitFor({ state: "hidden" });
    assert.equal(
      await page.evaluate(() =>
        localStorage.getItem("reggauge-native-platform-v1"),
      ),
      before,
    );
    await spa(page, "/system?role=admin&tab=storage");
    await panel
      .getByRole("button", { name: /维\s*护/, exact: true })
      .first()
      .waitFor();
    assert.equal(
      await panel
        .getByRole("button", { name: /维\s*护/, exact: true })
        .first()
        .isEnabled(),
      true,
    );
    await spa(page, "/system?role=viewer&tab=adapters");
    await count.getByText("7 项匹配记录", { exact: true }).waitFor();
    assert.equal(
      await panel.getByRole("button", { name: /维\s*护/, exact: true }).count(),
      0,
    );
    assert.equal(
      await page
        .locator(".sys-module-tabs")
        .getByRole("tab", { name: "存储与适配器", exact: true })
        .getAttribute("aria-selected"),
      "true",
    );
  });
  await check(
    "workspace-project-create-dialog",
    async (page) => {
      await route(page, "/workspace");
      const snapshot = await page.evaluate(() =>
        localStorage.getItem("reggauge-native-platform-v1"),
      );
      const trigger = page.getByRole("button", {
        name: "新建测试配置",
        exact: true,
      });
      await trigger.click();
      const modal = page
        .locator(".native-workspace-create-dialog")
        .getByRole("dialog");
      await modal.waitFor();
      const name = modal.getByLabel("项目名称", { exact: true });
      await page.waitForFunction(
        (element) => element === document.activeElement,
        await name.elementHandle(),
      );
      assert.equal(
        await modal.getByLabel("项目负责人", { exact: true }).inputValue(),
        "测试负责人 A",
      );
      assert.equal(
        await modal.getByLabel("项目成员", { exact: true }).inputValue(),
        "测试负责人 A",
      );
      assert.equal(
        await modal.getByLabel("创建时间", { exact: true }).inputValue(),
        "创建后自动记录",
      );
      assert.equal(
        await modal
          .getByLabel("创建时间", { exact: true })
          .getAttribute("readonly"),
        "",
      );
      assert.equal(
        await modal.getByText("责任单位", { exact: true }).count(),
        0,
      );
      assert.equal(
        await modal.evaluate((e) =>
          Math.round(e.getBoundingClientRect().width),
        ),
        700,
      );
      assert.equal(
        await page
          .locator(".native-workspace-create-dialog .ant-modal-mask")
          .evaluate((e) => getComputedStyle(e).backdropFilter),
        "blur(5px)",
      );
      const fields = [
        await modal.getByLabel("项目负责人", { exact: true }).boundingBox(),
        await modal.getByLabel("项目成员", { exact: true }).boundingBox(),
      ];
      assert.equal(fields[0].y, fields[1].y);
      await page.screenshot({
        path: output + "/workspace-create-desktop.png",
        fullPage: false,
      });
      const axe = await new AxeBuilder({ page })
        .include(".native-workspace-create-dialog")
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      assert.deepEqual(axe.violations, []);
      await modal
        .getByRole("button", { name: "创建项目", exact: true })
        .click();
      await modal.getByText("请输入项目名称", { exact: true }).waitFor();
      await name.fill("   ");
      await modal
        .getByRole("button", { name: "创建项目", exact: true })
        .click();
      assert.equal(
        await page.evaluate(() =>
          localStorage.getItem("reggauge-native-platform-v1"),
        ),
        snapshot,
      );
      await name.fill("取消不会保存");
      await page.keyboard.press("Escape");
      await modal.waitFor({ state: "hidden" });
      await page.waitForFunction(
        (element) => element === document.activeElement,
        await trigger.elementHandle(),
      );
      assert.equal(
        await page.evaluate(() =>
          localStorage.getItem("reggauge-native-platform-v1"),
        ),
        snapshot,
      );
      await trigger.click();
      await modal.waitFor();
      assert.equal(await name.inputValue(), "");
      await name.fill("道路感知模型验证");
      await modal
        .getByRole("button", { name: "创建项目", exact: true })
        .click();
      await modal
        .getByText("项目未创建，填写内容已保留，请根据提示重试。", {
          exact: true,
        })
        .waitFor();
      assert.equal(await name.inputValue(), "道路感知模型验证");
      await modal
        .getByLabel("项目负责人", { exact: true })
        .selectOption("测试工程师 B");
      assert.equal(
        await modal.getByLabel("项目成员", { exact: true }).inputValue(),
        "测试工程师 B",
      );
      await modal
        .getByLabel("项目成员", { exact: true })
        .fill("算法工程师 C，算法工程师 C,数据工程师 D");
      await name.fill("工作台表单验收项目");
      await modal.getByLabel("项目说明", { exact: false }).fill("创建流程验证");
      await modal
        .getByRole("button", { name: "创建项目", exact: true })
        .click();
      await page.waitForURL("**/configuration?project=PRJ-*");
      const id = new URL(page.url()).searchParams.get("project");
      const stored = await page.evaluate(() =>
        JSON.parse(localStorage.getItem("reggauge-native-platform-v1")),
      );
      const project = stored.projects.find((p) => p.id === id);
      assert.equal(project.name, "工作台表单验收项目");
      assert.equal(project.owner, "测试工程师 B");
      assert.deepEqual(project.members, [
        "算法工程师 C",
        "数据工程师 D",
        "测试工程师 B",
      ]);
      assert.equal(project.organization, "示例实验室");
      assert.ok(Number.isFinite(Date.parse(project.createdAt)));
      assert.equal(
        stored.projects.length,
        (snapshot
          ? JSON.parse(snapshot)
          : JSON.parse(
              await readFile(
                new URL(
                  "../src/features/platform/fixtures.json",
                  import.meta.url,
                ),
                "utf8",
              ),
            )
        ).projects.length + 1,
      );
      await spa(page, "/workspace?role=engineer");
      await page
        .locator(".ant-message-notice")
        .first()
        .waitFor({ state: "hidden" });
      await page.setViewportSize({ width: 390, height: 844 });
      await trigger.click();
      await modal.waitFor();
      await page.waitForFunction(
        (element) => element === document.activeElement,
        await name.elementHandle(),
      );
      assert.equal(
        await modal.getByLabel("项目负责人", { exact: true }).inputValue(),
        "测试工程师 B",
      );
      const mobile = await modal.boundingBox();
      assert.ok(mobile.x >= 0 && mobile.x + mobile.width <= 390);
      const footer = await modal.locator(".ant-modal-footer").boundingBox();
      assert.ok(footer.y + footer.height <= 844);
      await page.screenshot({
        path: output + "/workspace-create-mobile.png",
        fullPage: false,
      });
      const mobileAxe = await new AxeBuilder({ page })
        .include(".native-workspace-create-dialog")
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      assert.deepEqual(mobileAxe.violations, []);
      await modal.getByRole("button", { name: "取消", exact: true }).click();
      await modal.waitFor({ state: "hidden" });
      await spa(page, "/workspace?role=viewer");
      await page
        .getByText("当前只读：可以查看配置、运行与复核记录。", { exact: true })
        .waitFor();
      assert.equal(await trigger.isDisabled(), true);
    },
    { width: 1844, height: 998 },
  );

  await check(
    "workspace-project-manager-navigation",
    async (page) => {
      await route(page, "/workspace");
      const trigger = page.getByRole("button", {
        name: "项目管理",
        exact: true,
      });
      const search = page.getByRole("textbox", {
        name: "搜索测试配置",
        exact: true,
      });
      await search.fill("TASK-DEMO-004");
      const url = page.url();
      await trigger.click();
      const dialog = page.getByRole("dialog");
      await dialog
        .getByRole("heading", { name: "项目管理", exact: true })
        .waitFor();
      assert.equal(page.url(), url);
      assert.equal(await dialog.locator("tr.ant-table-row").count(), 6);
      assert.deepEqual(await dialog.locator("thead th").allTextContents(), [
        "测试项目",
        "负责人 / 成员",
        "创建时间",
        "操作",
      ]);
      await dialog.getByText("2026/09/08 10:00:00", { exact: true }).waitFor();
      await page.screenshot({
        path: output + "/project-manager-desktop.png",
        animations: "disabled",
      });
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      assert.equal(await search.inputValue(), "TASK-DEMO-004");
      assert.equal(
        await trigger.evaluate((el) => el === document.activeElement),
        true,
      );
      await trigger.click();
      await dialog
        .locator('tr[data-row-key="PRJ-DEMO-004"]')
        .getByRole("button", { name: "查看项目", exact: true })
        .click();
      await page.waitForURL("**/projects?expand=PRJ-DEMO-004");
      await page.locator("#project-PRJ-DEMO-004 .project-expanded").waitFor();
      assert.equal(await page.locator(".project-card").count(), 6);
      await page
        .locator("#project-PRJ-DEMO-004")
        .getByRole("link", { name: "进入测试配置" })
        .click();
      await page.waitForURL("**/tasks?project=PRJ-DEMO-004");
      await page.getByText("补标数据联合验证", { exact: true }).waitFor();
    },
    { width: 1844, height: 998 },
  );

  await check(
    "workspace-project-manager-viewer-mobile",
    async (page) => {
      await route(page, "/workspace?role=viewer");
      await page
        .getByText("当前只读：可以查看配置、运行与复核记录。", { exact: true })
        .waitFor();
      await page.getByRole("button", { name: "项目管理", exact: true }).click();
      const dialog = page.getByRole("dialog");
      await dialog
        .getByRole("heading", { name: "项目管理", exact: true })
        .waitFor();
      assert.equal(await dialog.locator("tr.ant-table-row").count(), 6);
      const deletes = dialog.getByRole("button", {
        name: "删除项目",
        exact: true,
      });
      for (const button of await deletes.all())
        assert.equal(await button.isDisabled(), true);
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      assert.ok(
        await dialog.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return (
            r.left >= 0 &&
            r.right <= innerWidth &&
            r.top >= 0 &&
            r.bottom <= innerHeight
          );
        }),
      );
      await page.screenshot({
        path: output + "/project-manager-mobile.png",
        animations: "disabled",
      });
      await dialog
        .locator('tr[data-row-key="PRJ-DEMO-002"]')
        .getByRole("button", { name: "查看项目", exact: true })
        .click();
      await page.waitForURL("**/projects?expand=PRJ-DEMO-002");
      await page.locator("#project-PRJ-DEMO-002 .project-expanded").waitFor();
    },
    { width: 390, height: 844 },
  );

  await check("workspace-project-manager-removal-recovery", async (page) => {
    await route(page, "/workspace");
    const trigger = page.getByRole("button", { name: "项目管理", exact: true });
    await trigger.click();
    const dialog = page.getByRole("dialog");
    const row = dialog.locator('tr[data-row-key="PRJ-DEMO-001"]');
    await row.getByRole("button", { name: "删除项目", exact: true }).click();
    await dialog
      .getByRole("heading", { name: "确认删除项目", exact: true })
      .waitFor();
    assert.match(await dialog.innerText(), /运行记录/);
    await dialog.getByRole("button", { name: "取消", exact: true }).click();
    await row.waitFor();
    assert.equal(await dialog.locator("tr.ant-table-row").count(), 6);
    await row.getByRole("button", { name: "删除项目", exact: true }).click();
    await page.evaluate(() => {
      window.qaStorageSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === "reggauge-native-platform-v1") throw new Error("QA quota");
        return window.qaStorageSetItem.call(this, key, value);
      };
    });
    await dialog
      .getByRole("button", { name: "确认删除项目", exact: true })
      .click();
    await dialog
      .getByText("项目未删除，原记录已保留，请根据提示重试。", { exact: true })
      .waitFor();
    assert.equal(
      await page.evaluate(() =>
        localStorage.getItem("reggauge-native-platform-v1"),
      ),
      null,
    );
    await page.evaluate(() => {
      Storage.prototype.setItem = window.qaStorageSetItem;
      delete window.qaStorageSetItem;
    });
    await dialog
      .getByRole("button", { name: "确认删除项目", exact: true })
      .click();
    await dialog
      .getByRole("heading", { name: "项目管理", exact: true })
      .waitFor();
    await row.waitFor({ state: "hidden" });
    assert.equal(await dialog.locator("tr.ant-table-row").count(), 5);
    const stored = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("reggauge-native-platform-v1")),
    );
    assert.equal(
      stored.projects.some((p) => p.id === "PRJ-DEMO-001"),
      false,
    );
    assert.equal(
      stored.tasks.some((t) => t.draft.project === "PRJ-DEMO-001"),
      false,
    );
    assert.equal(
      stored.models.some((m) => m.project === "PRJ-DEMO-001"),
      false,
    );
    assert.equal(
      stored.reports.some((r) => r.source.config.projectId === "PRJ-DEMO-001"),
      false,
    );
    assert.ok(stored.projects.some((p) => p.id === "PRJ-DEMO-002"));
    await dialog.getByRole("button", { name: "关闭", exact: true }).click();
    await route(page, "/workspace");
    await trigger.click();
    await dialog.locator('tr[data-row-key="PRJ-DEMO-002"]').waitFor();
    assert.equal(await dialog.locator("tr.ant-table-row").count(), 5);
  });

  await check("workspace-project-manager-empty", async (page) => {
    await route(page, "/workspace");
    const trigger = page.getByRole("button", { name: "项目管理", exact: true });
    await trigger.click();
    const dialog = page.getByRole("dialog");
    for (let i = 0; i < 6; i++) {
      await dialog
        .getByRole("button", { name: "删除项目", exact: true })
        .first()
        .click();
      await dialog
        .getByRole("button", { name: "确认删除项目", exact: true })
        .click();
      await dialog
        .getByRole("heading", { name: "项目管理", exact: true })
        .waitFor();
      await page.waitForFunction(
        (count) =>
          document.querySelectorAll(
            ".native-project-manager-table tr.ant-table-row",
          ).length === count,
        5 - i,
      );
    }
    await dialog
      .getByText("暂无项目，可在工作台新建测试配置时创建项目。", {
        exact: true,
      })
      .waitFor();
    await dialog.getByRole("button", { name: "关闭", exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
    await page
      .getByRole("button", { name: "新建测试配置", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("heading", { name: "新建测试配置", exact: true })
      .waitFor();
  });

  await check("project-create-and-archive", async (page) => {
    await route(page, "/projects");
    await page.getByRole("button", { name: "新建项目", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("项目名称").fill("原生组件验收项目");
    await dialog.getByLabel("责任单位").fill("验收实验室");
    await dialog.getByRole("button", { name: /保.*存/ }).click();
    await page.waitForURL("**/tasks?project=PRJ-*");
    await spa(page, "/projects");
    await page.getByLabel("搜索项目", { exact: true }).fill("原生组件验收项目");
    await page.getByRole("button", { name: "归档项目" }).click();
    await page.getByLabel("归档原因").fill("验收结束，保留历史");
    await page.getByRole("button", { name: "确认归档" }).click();
    await page.getByText("没有符合条件的项目").waitFor();
  });
  await check("draft-leave-recovery-and-multi-model-submit", async (page) => {
    await route(page, "/configuration?task=TASK-DEMO-001&project=PRJ-DEMO-001");
    await page
      .getByRole("button", { name: "复制为新测试配置", exact: true })
      .click();
    await page.waitForURL(/task=TASK-(?!DEMO)/);
    const copied = page.url();
    await page
      .getByLabel("测试配置名称", { exact: true })
      .fill("保存和多模型回归");
    await page.getByRole("menuitem", { name: "知识库" }).click();
    await page.getByRole("dialog", { name: "有尚未保存的修改" }).waitFor();
    await page.getByRole("button", { name: "继续编辑" }).click();
    await route(page, new URL(copied).pathname + new URL(copied).search);
    assert.equal(
      await page.getByLabel("测试配置名称", { exact: true }).inputValue(),
      "保存和多模型回归",
    );
    await page.getByLabel("选择模型 v1.1", { exact: true }).check();
    await page.getByRole("button", { name: "保存草稿", exact: true }).click();
    await page.getByText("草稿已保存", { exact: true }).first().waitFor();
    for (let i = 0; i < 4; i++)
      await page.getByRole("button", { name: "下一步", exact: true }).click();
    await page
      .getByRole("button", { name: "检查并确认运行", exact: true })
      .click();
    await page.getByRole("button", { name: "提交运行", exact: true }).click();
    await page.waitForURL("**/execution?run=RUN-*");
    const run = await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("reggauge-native-platform-v1")).tasks[0]
          .runs[0],
    );
    assert.equal(run.runtime.run, "QUEUED");
    assert.equal(run.snapshot.modelBindings.length, 2);
    assert.equal(run.snapshot.units.length, 16);
    await page
      .getByText(
        "运行快照已固定，等待调度。当前演示环境未连接执行服务，不会自动产生推理结果。",
      )
      .waitFor();
  });
  await check(
    "report-create-dialog",
    async (page) => {
      await route(page, "/reports?project=PRJ-DEMO-001");
      const previous = await page.evaluate(async () =>
        (await import("/src/features/platform/demoRepository.ts"))
          .readDemo()
          .reports.find((r) => r.kind === "diagnostic"),
      );
      await spa(page, "/reports?project=PRJ-DEMO-001&report=" + previous.id);
      const opener = page.getByRole("button", {
        name: "生成新版",
        exact: true,
      });
      await opener.click();
      const dialog = page.getByRole("dialog", { name: /生成报告新版本/ });
      await dialog.waitFor();
      await page.waitForFunction(() => document.activeElement?.id === "title");
      assert.equal(
        await dialog.getByLabel("报告名称", { exact: true }).inputValue(),
        previous.title,
      );
      assert.ok(
        await dialog
          .getByRole("combobox", { name: "来源运行", exact: true })
          .isDisabled(),
      );
      await dialog.getByText("诊断材料", { exact: true }).waitFor();
      const setCheckbox = async (name, checked) => {
        const field = dialog.getByRole("checkbox", { name, exact: true });
        if ((await field.isChecked()) !== checked) {
          await field.focus();
          await field.press("Space");
        }
        await page.waitForFunction(
          ([e, expected]) => e.checked === expected,
          [await field.elementHandle(), checked],
        );
      };
      const generate = dialog.getByRole("button", {
        name: "生成报告预览",
        exact: true,
      });
      assert.ok(await generate.isEnabled());
      await page.screenshot({
        path: output + "/report-create-desktop.png",
        animations: "disabled",
      });
      const axe = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      assert.deepEqual(axe.violations, [], "Dialog accessibility");
      const choose = async (name, value) => {
        await dialog.getByRole("combobox", { name, exact: true }).focus();
        await dialog
          .getByRole("combobox", { name, exact: true })
          .press("ArrowDown");
        await page.getByText(value, { exact: true }).last().click();
        await page
          .locator(".ant-select-dropdown:not(.ant-select-dropdown-hidden)")
          .waitFor({ state: "hidden" });
      };
      await choose("报告类别", "完整正式报告");
      await dialog
        .getByText("全部用例复核后才能封存", { exact: true })
        .waitFor();
      assert.ok(await generate.isDisabled());
      assert.ok(
        await dialog
          .getByRole("checkbox", { name: "基础准确性验证", exact: true })
          .isDisabled(),
      );
      await choose("报告类别", "诊断材料");
      await setCheckbox("基础准确性验证", false);
      await setCheckbox("噪声与亮度鲁棒性验证", false);
      await dialog.getByText("至少选择一个用例", { exact: true }).waitFor();
      assert.ok(await generate.isDisabled());
      await setCheckbox("噪声与亮度鲁棒性验证", true);
      await setCheckbox("PDF", false);
      await setCheckbox("DOCX", false);
      await dialog.getByText("至少选择一种目标格式", { exact: true }).waitFor();
      assert.ok(await generate.isDisabled());
      await setCheckbox("DOCX", true);
      await dialog.getByLabel("报告名称", { exact: true }).fill("   ");
      await generate.click();
      await dialog.getByText("请填写报告名称", { exact: true }).waitFor();
      await dialog.getByLabel("报告名称", { exact: true }).fill("临时修改");
      await dialog.getByRole("button", { name: "取消", exact: true }).click();
      await dialog.waitFor({ state: "hidden" });
      await page.waitForFunction(
        (e) => document.activeElement === e,
        await opener.elementHandle(),
      );
      await opener.click();
      await dialog.waitFor();
      assert.equal(
        await dialog.getByLabel("报告名称", { exact: true }).inputValue(),
        previous.title,
      );
      assert.ok(
        await dialog
          .getByRole("checkbox", { name: "PDF", exact: true })
          .isChecked(),
      );
      assert.ok(
        await dialog
          .getByRole("checkbox", { name: "基础准确性验证", exact: true })
          .isChecked(),
      );
      await dialog
        .getByRole("button", { name: "刷新生成条件", exact: true })
        .click();
      await page.locator(".ant-message-notice").waitFor({ state: "hidden" });
      await choose("模板", "内部评估报告 / v1");
      await dialog.getByLabel("报告名称", { exact: true }).fill("范围诊断新版");
      await setCheckbox("基础准确性验证", false);
      await setCheckbox("PDF", false);
      await generate.click();
      await page.waitForURL(
        (u) =>
          u.searchParams.get("report") &&
          u.searchParams.get("report") !== previous.id,
      );
      await page.locator("#report-paper").waitFor();
      const saved = await page.evaluate(() =>
        JSON.parse(localStorage.getItem("reggauge-native-platform-v1")),
      );
      const made = saved.reports[0];
      assert.equal(made.title, "范围诊断新版");
      assert.equal(made.kind, "diagnostic");
      assert.deepEqual(made.range, ["c2"]);
      assert.deepEqual(made.formats, ["DOCX"]);
      assert.equal(made.template.id, "TEMPLATE-DEMO-INTERNAL");
      assert.equal(made.previousId, previous.id);
      assert.equal(made.version, previous.version + 1);
      assert.equal(made.source.config.runId, previous.source.config.runId);
      assert.deepEqual(
        saved.reports.find((r) => r.id === previous.id),
        previous,
      );
      await page.getByRole("button", { name: "生成新版", exact: true }).click();
      assert.equal(
        await dialog.getByLabel("报告名称", { exact: true }).inputValue(),
        "范围诊断新版",
      );
      assert.ok(
        await dialog
          .getByRole("checkbox", { name: "DOCX", exact: true })
          .isChecked(),
      );
      assert.ok(
        !(await dialog
          .getByRole("checkbox", { name: "PDF", exact: true })
          .isChecked()),
      );
      await page.setViewportSize({ width: 390, height: 844 });
      await page.screenshot({
        path: output + "/report-create-mobile.png",
        animations: "disabled",
      });
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      const box = await generate.boundingBox();
      assert.ok(
        box &&
          box.x >= 0 &&
          box.x + box.width <= 390 &&
          box.y + box.height <= 844,
      );
      const mobileAxe = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      assert.deepEqual(mobileAxe.violations, []);
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
    },
    { width: 1768, height: 1000 },
  );

  await check("review-report-export-snapshot", async (page) => {
    await route(page, "/execution?run=RUN-DEMO-001&stage=5");
    for (let i = 0; i < 2; i++) {
      await page
        .getByRole("button", { name: "进入复核", exact: true })
        .nth(i)
        .click();
      const d = page.getByRole("dialog");
      await d
        .getByLabel("复核理由")
        .fill("已核对规则版本与演示指标，保留自动结论");
      await d.getByRole("button", { name: "提交复核" }).click();
      await d.waitFor({ state: "hidden" });
    }
    await spa(page, "/execution?run=RUN-DEMO-001&stage=6");
    await page.getByRole("button", { name: "生成报告", exact: true }).click();
    await page.waitForURL(
      (url) =>
        url.pathname === "/reports" &&
        url.searchParams.get("report")?.startsWith("REPORT-"),
    );
    await page.locator("#report-paper").waitFor();
    assert.ok(
      (await page.locator("#report-paper").innerText()).includes("未通过"),
    );
    await page.getByRole("button", { name: "下载报告", exact: true }).click();
    await page.getByLabel("用途", { exact: true }).fill("验收存档");
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "确认导出", exact: true }).click();
    const download = await downloadPromise;
    const file = output + "/report-native.html";
    await download.saveAs(file);
    const html = await readFile(file, "utf8");
    assert.ok(html.includes("未通过"));
    assert.ok(html.includes("RUN-DEMO-001"));
    const audit = await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("reggauge-native-platform-v1")).audit,
    );
    assert.ok(
      audit.some(
        (a) => a.action === "report.export" && a.reason === "验收存档",
      ),
    );
  });
  await check("run-stop-reason-and-terminal-control", async (page) => {
    await route(page, "/execution?run=RUN-DEMO-002");
    await page.getByRole("button", { name: "终止", exact: true }).click();
    const d = page.getByRole("dialog");
    await d.getByLabel("终止原因").fill("验收停止并保存证据");
    await d.getByRole("button", { name: "确认操作" }).click();
    await d.waitFor({ state: "hidden" });
    assert.equal(
      await page.getByRole("button", { name: "终止", exact: true }).count(),
      0,
    );
    assert.ok((await page.locator("#main").innerText()).includes("已终止"));
  });
  await check("system-audit-filters-and-export", async (page) => {
    await route(page, "/system?tab=audit");
    const panel = page.locator(".native-audit-panel");
    const rows = panel.locator("tr.ant-table-row");
    const count = panel.locator(".native-audit-count");
    const search = panel.getByLabel("搜索操作日志", { exact: true });
    const reset = async () =>
      panel.getByRole("button", { name: "重置", exact: true }).click();
    async function select(label, option) {
      await panel
        .locator('.ant-select[aria-label="' + label + '"] .ant-select-selector')
        .click();
      await page
        .locator(
          ".ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option",
        )
        .filter({ hasText: new RegExp("^" + option + "$") })
        .click();
    }
    assert.deepEqual(
      await panel.locator("thead th:visible").allTextContents(),
      ["操作时间", "操作人", "操作类型", "操作对象", "结果", "操作"],
    );
    assert.equal(await rows.count(), 6);
    assert.match(await count.innerText(), /^18 条匹配/);
    assert.match(
      await rows.first().innerText(),
      /2026-09-12 11:26:18[\s\S]*AUDIT-DEMO-0001[\s\S]*测试负责人 A[\s\S]*项目配置保存/,
    );
    await panel.getByRole("button", { name: "下一页", exact: true }).click();
    assert.equal(
      await panel
        .locator(".native-audit-pagination")
        .getByText("2 / 3", { exact: true })
        .count(),
      1,
    );
    assert.equal(
      (await rows.first().innerText()).includes("AUDIT-DEMO-0001"),
      false,
    );
    await search.fill(" audit-demo-0001 ");
    assert.match(await count.innerText(), /^1 条匹配/);
    assert.equal(await rows.count(), 1);
    await select("操作人", "测试负责人 A");
    await select("操作类型", "项目配置保存");
    await select("操作结果", "成功");
    await select("日志项目范围", "道路感知模型验证");
    await panel.getByLabel("开始日期", { exact: true }).fill("2026-09-12");
    await panel.getByLabel("结束日期", { exact: true }).fill("2026-09-12");
    assert.equal(await rows.count(), 1);
    const trigger = rows
      .first()
      .getByRole("button", { name: "查看记录 ↗", exact: true });
    await trigger.click();
    const drawer = page.locator(".native-system-detail-drawer");
    await drawer
      .getByRole("heading", { name: "操作记录", exact: true })
      .waitFor();
    await drawer.getByText("AUDIT-DEMO-0001", { exact: true }).waitFor();
    await page.keyboard.press("Escape");
    await drawer.waitFor({ state: "hidden" });
    await page.waitForFunction(
      (e) => document.activeElement === e,
      await trigger.elementHandle(),
    );
    await panel.getByLabel("开始日期", { exact: true }).fill("2026-09-13");
    await panel
      .locator("#audit-date-error")
      .getByText("开始日期不能晚于结束日期。", { exact: true })
      .waitFor();
    assert.equal(
      await panel
        .getByRole("button", { name: "导出筛选结果", exact: true })
        .isDisabled(),
      true,
    );
    assert.equal(await rows.count(), 0);
    await reset();
    assert.equal(
      await panel.getByLabel("开始日期", { exact: true }).inputValue(),
      "",
    );
    await select("时间排序", "时间从旧到新");
    assert.equal(
      (await rows.first().innerText()).includes("AUDIT-DEMO-0018"),
      true,
    );
    await select("操作结果", "失败");
    assert.ok((await rows.count()) > 0);
    assert.equal(
      await panel.locator(".native-audit-status.red").count(),
      await rows.count(),
    );
    await search.fill("不存在的编号");
    await panel.getByText("没有匹配的日志", { exact: true }).waitFor();
    assert.equal(
      await panel
        .getByRole("button", { name: "导出筛选结果", exact: true })
        .isDisabled(),
      true,
    );
    await reset();
    await select("操作结果", "成功");
    const expected = Number((await count.innerText()).match(/^\d+/)[0]);
    assert.ok(expected > 6);
    await panel.getByRole("button", { name: "刷新", exact: true }).click();
    await panel
      .getByRole("button", { name: "导出筛选结果", exact: true })
      .click();
    const modal = page.getByRole("dialog", {
      name: "导出筛选结果",
      exact: true,
    });
    await modal.getByRole("button", { name: "确认导出", exact: true }).click();
    await modal.getByText("请填写导出用途", { exact: true }).waitFor();
    await modal
      .getByLabel("用途", { exact: true })
      .fill("核对操作日志筛选导出");
    const downloadPromise = page.waitForEvent("download");
    await modal.getByRole("button", { name: "确认导出", exact: true }).click();
    const download = await downloadPromise;
    const file = output + "/system-audit.csv";
    await download.saveAs(file);
    const csv = await readFile(file, "utf8");
    assert.equal(csv.trim().split("\r\n").length, expected + 1);
    assert.ok(csv.includes("测试负责人 A"));
    assert.ok(csv.includes("项目配置保存"));
    assert.equal(csv.includes('"failure"'), false);
    assert.ok(csv.includes("独立演示样例"));
    await modal.waitFor({ state: "hidden" });
    const audit = await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("reggauge-native-platform-v1")).audit,
    );
    assert.ok(
      audit.some(
        (a) =>
          a.action === "export.list" && a.reason === "核对操作日志筛选导出",
      ),
    );
    await reset();
    assert.match(await count.innerText(), /^18 条匹配/);
    await spa(page, "/system?tab=audit&role=viewer");
    await page
      .getByRole("banner")
      .getByText("只读查看者 C", { exact: true })
      .waitFor();
    assert.equal(
      await panel
        .getByRole("button", { name: "导出筛选结果", exact: true })
        .isDisabled(),
      true,
    );
    await rows
      .first()
      .getByRole("button", { name: "查看记录 ↗", exact: true })
      .click();
    await drawer
      .getByRole("heading", { name: "操作记录", exact: true })
      .waitFor();
  });

  await check("log-export-purpose-audit-and-permission", async (page) => {
    await route(page, "/execution?run=RUN-DEMO-002&stage=2");
    await page.getByRole("button", { name: "暂停", exact: true }).click();
    const controlDialog = page.getByRole("dialog");
    await controlDialog.getByLabel("操作说明").fill("核对运行记录导出");
    await controlDialog.getByRole("button", { name: "确认操作" }).click();
    await controlDialog.waitFor({ state: "hidden" });
    await page.getByRole("button", { name: "下载脱敏日志" }).click();
    const exportDialog = page.getByRole("dialog", { name: "导出已加载日志" });
    await exportDialog.getByRole("button", { name: "确认导出" }).click();
    await exportDialog.getByText("请填写导出用途", { exact: true }).waitFor();
    await exportDialog.getByLabel("用途", { exact: true }).fill("日志验收存档");
    const downloadPromise = page.waitForEvent("download");
    await exportDialog.getByRole("button", { name: "确认导出" }).click();
    const download = await downloadPromise;
    const file = output + "/run-log.txt";
    await download.saveAs(file);
    const text = await readFile(file, "utf8");
    assert.ok(text.includes("RUN-DEMO-002"));
    assert.ok(text.includes("核对运行记录导出"));
    const audit = await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("reggauge-native-platform-v1")).audit,
    );
    assert.ok(
      audit.some(
        (a) => a.action === "export.list" && a.reason === "日志验收存档",
      ),
    );
    await spa(page, "/execution?run=RUN-DEMO-002&stage=2&role=viewer");
    await page.getByText("只读查看者 C", { exact: true }).waitFor();
    assert.equal(
      await page.getByRole("button", { name: "下载脱敏日志" }).isDisabled(),
      true,
    );
  });
  await check(
    "knowledge-coverage-workbook",
    async (page) => {
      await route(page, "/knowledge?regulation=eu-ai-act&sheet=1");
      const panel = page.locator(".native-regulation-panel");
      const rows = panel.locator("tr.ant-table-row");
      const table = panel.locator(".native-regulation-table");
      const body = table.locator(".ant-table-body");
      const search = panel.getByLabel("搜索当前工作表", { exact: true });
      const initial = await page.evaluate(() =>
        localStorage.getItem("reggauge-native-platform-v1"),
      );
      await panel.getByRole("tab", { name: /任务书覆盖汇总/ }).waitFor();
      assert.equal(
        await panel
          .getByRole("tab", { name: /任务书覆盖汇总/ })
          .getAttribute("aria-selected"),
        "true",
      );
      assert.equal(await rows.count(), 10);
      await panel
        .getByText("共 27 条 · 4 个原表字段", { exact: true })
        .waitFor();
      assert.deepEqual(
        await panel.locator("thead th:visible").allTextContents(),
        ["任务书要求", "当前覆盖情况", "结论", "尚需补充内容", "操作"],
      );
      assert.equal(
        await page.locator(".reg-workbook-heading,.reg-draft-note").count(),
        0,
      );
      assert.equal(
        await panel
          .getByRole("button", { name: "导出当前筛选", exact: true })
          .count(),
        0,
      );
      assert.ok(await body.evaluate((e) => e.scrollHeight > e.clientHeight));
      await body.evaluate((e) => (e.scrollTop = e.scrollHeight));
      await panel.getByRole("button", { name: "下一页", exact: true }).click();
      await panel.getByText("2 / 3", { exact: true }).waitFor();
      assert.equal(await body.evaluate((e) => e.scrollTop), 0);
      assert.match(await rows.first().innerText(), /OOD数据检测与回退机制测试/);
      await panel.getByRole("button", { name: "下一页", exact: true }).click();
      assert.equal(await rows.count(), 7);
      assert.equal(
        await panel
          .getByRole("button", { name: "下一页", exact: true })
          .isDisabled(),
        true,
      );
      await search.fill("高斯模糊");
      assert.equal(await rows.count(), 1);
      await panel.getByText("1 / 1", { exact: true }).waitFor();
      await panel
        .locator('.ant-select[aria-label="原表结论"] .ant-select-selector')
        .click();
      await page
        .locator(
          ".ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option",
        )
        .filter({ hasText: /^部分覆盖$/ })
        .click();
      assert.equal(await rows.count(), 1);
      const trigger = rows.first().getByRole("button", { name: /^查看全文：/ });
      await trigger.click();
      const drawer = page.locator(".native-regulation-drawer");
      await drawer
        .getByRole("heading", {
          name: "运动模糊、高斯模糊、散焦模糊",
          exact: true,
        })
        .waitFor();
      await drawer
        .getByText("任务书覆盖汇总 · 原表第 7 行", { exact: true })
        .waitFor();
      assert.equal(
        await drawer.locator(".native-regulation-fields > div").count(),
        4,
      );
      await drawer
        .getByText("增加独立的高斯模糊方法", { exact: true })
        .waitFor();
      await drawer.getByText("D7", { exact: true }).waitFor();
      await page.keyboard.press("Escape");
      await drawer.waitFor({ state: "hidden" });
      await page.waitForFunction(
        (e) => document.activeElement === e,
        await trigger.elementHandle(),
      );
      await search.fill("<script>");
      await panel.getByText("没有匹配的记录", { exact: true }).waitFor();
      await panel
        .getByRole("button", { name: "清除筛选", exact: true })
        .click();
      assert.equal(await rows.count(), 10);
      await panel
        .getByRole("checkbox", { name: "展开全部内容", exact: true })
        .check();
      assert.equal(
        await table
          .locator(".native-regulation-cell")
          .first()
          .evaluate((e) => getComputedStyle(e).webkitLineClamp),
        "none",
      );
      await panel.getByRole("tab", { name: /AI模型测试用例/ }).click();
      await page.waitForURL((u) => u.searchParams.get("sheet") === "0");
      await panel
        .getByText("共 44 条 · 6 个原表字段", { exact: true })
        .waitFor();
      assert.equal(
        await panel
          .getByRole("checkbox", { name: "展开全部内容", exact: true })
          .isChecked(),
        false,
      );
      const step = rows
        .first()
        .locator("td")
        .nth(3)
        .locator(".native-regulation-cell");
      const folded = await step.evaluate((e) => e.clientHeight);
      const longText = await step.innerText();
      await panel
        .getByRole("checkbox", { name: "展开全部内容", exact: true })
        .check();
      assert.ok((await step.evaluate((e) => e.clientHeight)) > folded);
      const caseTrigger = rows
        .first()
        .getByRole("button", { name: /^查看全文：/ });
      await caseTrigger.click();
      await drawer
        .getByRole("heading", { name: "图像分类准确性测试", exact: true })
        .waitFor();
      assert.equal(
        await drawer.locator(".native-regulation-fields dd").nth(3).innerText(),
        longText,
      );
      assert.equal(
        await drawer.locator(".native-regulation-fields > div").count(),
        6,
      );
      await drawer
        .locator(".native-regulation-detail-footer")
        .getByRole("button", { name: "关闭", exact: true })
        .click();
      await drawer.waitFor({ state: "hidden" });
      await page.goBack();
      await panel.getByRole("tab", { name: /任务书覆盖汇总/ }).waitFor();
      await panel
        .getByText("共 27 条 · 4 个原表字段", { exact: true })
        .waitFor();
      await panel
        .getByRole("button", { name: "返回分类", exact: true })
        .click();
      await page.getByRole("region", { name: "法规与标准分类" }).waitFor();
      assert.equal(new URL(page.url()).searchParams.has("regulation"), false);
      assert.equal(
        await page.evaluate(() =>
          localStorage.getItem("reggauge-native-platform-v1"),
        ),
        initial,
      );
    },
    { width: 1791, height: 998 },
  );

  await check(
    "knowledge-case-catalogue",
    async (page) => {
      await route(page, "/knowledge?view=cases");
      const panel = page.getByRole("region", {
        name: "测试用例列表",
        exact: true,
      });
      const rows = panel.locator("tr.ant-table-row");
      const snapshot = await page.evaluate(() =>
        localStorage.getItem("reggauge-native-platform-v1"),
      );
      assert.equal(await rows.count(), 5);
      assert.match(await panel.getByRole("status").innerText(), /10 个用例/);
      assert.match(await rows.first().innerText(), /CASE-DEMO-001 \/ v2/);
      assert.match(await rows.first().innerText(), /2 个可查版本/);
      assert.equal(
        await panel
          .getByRole("button", { name: "上一页", exact: true })
          .isDisabled(),
        true,
      );
      await page.mouse.move(0, 0);
      await page.screenshot({
        path: output + "/knowledge-case-desktop.png",
        fullPage: true,
      });
      await panel.getByRole("button", { name: "下一页", exact: true }).click();
      assert.match(await rows.last().innerText(), /运动模糊/);
      assert.match(await rows.last().innerText(), /已停用/);
      assert.equal(
        await panel
          .getByRole("button", { name: "下一页", exact: true })
          .isDisabled(),
        true,
      );
      await page
        .getByLabel("搜索测试用例", { exact: true })
        .fill(" case-demo-001 ");
      assert.equal(await rows.count(), 1);
      assert.equal(
        await panel
          .getByRole("button", { name: "上一页", exact: true })
          .isDisabled(),
        true,
      );
      await panel.getByRole("button", { name: "重置", exact: true }).click();
      await panel
        .getByLabel("测试类型", { exact: true })
        .selectOption("robustness");
      await panel
        .getByLabel("适用任务", { exact: true })
        .selectOption("目标检测");
      await panel
        .getByLabel("测试方法", { exact: true })
        .selectOption("METHOD-DEMO-NOISE");
      assert.equal(await rows.count(), 4);
      await panel.getByRole("button", { name: "更多筛选" }).click();
      await panel
        .getByLabel("法规 / 测试要求", { exact: true })
        .selectOption("REQ-DEMO-ROB");
      assert.equal(await rows.count(), 4);
      await panel.getByRole("button", { name: "重置", exact: true }).click();
      await panel.getByLabel("版本范围", { exact: true }).selectOption("all");
      assert.match(await panel.getByRole("status").innerText(), /12 个版本/);
      await panel
        .getByLabel("发布状态", { exact: true })
        .selectOption("RETIRED");
      assert.equal(await rows.count(), 2);
      await panel.getByRole("button", { name: "刷新", exact: true }).click();
      await page.getByText("测试用例列表已刷新", { exact: true }).waitFor();
      assert.equal(await rows.count(), 2);
      await rows
        .first()
        .getByRole("button", { name: "查看详情 ↗", exact: true })
        .click();
      const drawer = page.getByRole("dialog");
      await drawer.waitFor();
      assert.match(await drawer.innerText(), /v0.9/);
      assert.match(await drawer.innerText(), /已停用/);
      await page.locator(".ant-drawer-close").click();
      await drawer.waitFor({ state: "hidden" });
      await panel.getByRole("button", { name: "重置", exact: true }).click();
      await page
        .getByLabel("搜索测试用例", { exact: true })
        .fill("不存在的测试用例");
      await panel
        .getByText("没有符合筛选条件的记录", { exact: true })
        .waitFor();
      assert.equal(await rows.count(), 0);
      await panel.getByRole("button", { name: "重置", exact: true }).click();
      await panel.getByRole("button", { name: "更多筛选" }).click();
      const axe = await new AxeBuilder({ page })
        .include("#main")
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      assert.deepEqual(axe.violations, []);
      for (const name of ["测试方法", "判定规则", "法规与要求", "测试用例"]) {
        await page.getByRole("tab", { name, exact: true }).click();
        assert.ok((await page.locator("#main").innerText()).length > 100);
      }
      assert.equal(await rows.count(), 5);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.screenshot({
        path: output + "/knowledge-case-mobile.png",
        fullPage: true,
      });
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      await page.getByLabel("搜索测试用例", { exact: true }).fill("图像分类");
      assert.equal(await rows.count(), 1);
      assert.match(await rows.first().innerText(), /图像分类准确性验证/);
      const mobileAxe = await new AxeBuilder({ page })
        .include("#main")
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      assert.deepEqual(mobileAxe.violations, []);
      assert.equal(
        await page.evaluate(() =>
          localStorage.getItem("reggauge-native-platform-v1"),
        ),
        snapshot,
      );
    },
    { width: 1816, height: 1007 },
  );

  await check(
    "knowledge-rules-and-requirements",
    async (page) => {
      await route(page, "/knowledge?view=cases");
      const snapshot = await page.evaluate(() =>
        localStorage.getItem("reggauge-native-platform-v1"),
      );
      for (const spec of [
        {
          tab: "判定规则",
          card: ".native-rule-card",
          button: "规则详情 ↗",
          image: "rules",
          values: [
            ["RULE-DEMO-BASE-v1 / v1", "0.75", "所有角色均不能覆盖该源条件"],
            ["RULE-DEMO-ROB-v1 / v1", "0.70", "15%", "测试负责人可覆盖允许的"],
            [
              "RULE-DEMO-ROB-v0.9 / v0.9",
              "0.68",
              "20%",
              "所有角色均不能覆盖该源条件",
            ],
          ],
        },
        {
          tab: "法规与要求",
          card: ".native-requirement-card",
          button: "查看来源要求 ↗",
          image: "requirements",
          values: [
            ["REQ-DEMO-ACC", "记录测试对象", "待补充原文"],
            ["REQ-DEMO-ROB", "保留失败和缺口证据", "待补充原文"],
            ["REQ-DEMO-EVIDENCE", "保留用例版本", "待补充原文"],
          ],
        },
      ]) {
        await page.setViewportSize({ width: 1809, height: 891 });
        await page.getByRole("tab", { name: spec.tab, exact: true }).click();
        const cards = page.locator(spec.card);
        assert.equal(await cards.count(), 3);
        assert.equal(await page.locator("#main table").count(), 0);
        if (spec.image === "rules") {
          assert.equal(
            await page.getByText("源条件锁定", { exact: true }).count(),
            2,
          );
          assert.equal(
            await page
              .getByText("允许项可由负责人在任务中覆盖，必须记录依据", {
                exact: true,
              })
              .count(),
            1,
          );
        } else
          assert.equal(
            await cards.getByText("待补充原文", { exact: true }).count(),
            3,
          );
        for (let index = 0; index < 3; index++) {
          const button = cards
            .nth(index)
            .getByRole("button", { name: spec.button, exact: true });
          await button.click();
          const modal = page
            .locator(".native-knowledge-resource-modal")
            .getByRole("dialog");
          await modal.waitFor();
          const text = await modal.innerText();
          for (const value of spec.values[index])
            assert.ok(text.includes(value), value);
          assert.equal(
            await modal.locator("input, select, textarea").count(),
            0,
          );
          await page.waitForFunction(
            () =>
              !!document.activeElement?.closest(
                ".native-knowledge-resource-modal",
              ),
          );
          if (index === 1)
            await modal
              .getByRole("button", { name: "关闭", exact: true })
              .click();
          else await page.keyboard.press("Escape");
          await modal.waitFor({ state: "hidden" });
          await page.waitForFunction(
            (element) => document.activeElement === element,
            await button.elementHandle(),
          );
        }
        const boxes = await cards.evaluateAll((elements) =>
          elements.map((e) => {
            const r = e.getBoundingClientRect();
            return { x: r.x, y: r.y, width: r.width, right: r.right };
          }),
        );
        if (spec.image === "rules") {
          assert.equal(boxes[0].x, boxes[2].x);
          assert.ok(boxes[0].y < boxes[1].y && boxes[1].y < boxes[2].y);
        } else {
          assert.equal(boxes[0].y, boxes[2].y);
          assert.ok(boxes[0].x < boxes[1].x && boxes[1].x < boxes[2].x);
        }
        await page.mouse.move(0, 0);
        await page.screenshot({
          path: output + "/knowledge-" + spec.image + "-desktop.png",
          fullPage: true,
        });
        const axe = await new AxeBuilder({ page })
          .include("#main")
          .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
          .analyze();
        assert.deepEqual(axe.violations, []);
        await page.setViewportSize({ width: 390, height: 844 });
        const mobile = await cards.evaluateAll((elements) =>
          elements.map((e) => {
            const r = e.getBoundingClientRect();
            return { x: r.x, y: r.y, right: r.right };
          }),
        );
        assert.ok(
          mobile.every((box) => box.x === mobile[0].x && box.right <= 390),
        );
        assert.ok(mobile[0].y < mobile[1].y && mobile[1].y < mobile[2].y);
        await page.screenshot({
          path: output + "/knowledge-" + spec.image + "-mobile.png",
          fullPage: true,
        });
        await cards
          .last()
          .getByRole("button", { name: spec.button, exact: true })
          .click();
        const modal = page
          .locator(".native-knowledge-resource-modal")
          .getByRole("dialog");
        await modal.waitFor();
        assert.ok((await modal.innerText()).includes(spec.values[2][0]));
        await modal.getByRole("button", { name: "关闭", exact: true }).click();
        assert.equal(
          await page.evaluate(() =>
            localStorage.getItem("reggauge-native-platform-v1"),
          ),
          snapshot,
        );
      }
      await page.getByRole("tab", { name: "测试方法", exact: true }).click();
      assert.equal(await page.locator(".native-method-card").count(), 4);
      await page.getByRole("tab", { name: "测试用例", exact: true }).click();
      await page.locator(".native-case-library").waitFor();
    },
    { width: 1809, height: 891 },
  );

  await check(
    "knowledge-method-cards",
    async (page) => {
      await route(page, "/knowledge?view=cases");
      await page.getByRole("tab", { name: "测试方法", exact: true }).click();
      const snapshot = await page.evaluate(() =>
        localStorage.getItem("reggauge-native-platform-v1"),
      );
      const cards = page.locator(".native-method-card");
      assert.equal(await cards.count(), 4);
      assert.equal(await page.locator("#main table").count(), 0);
      assert.equal(
        await page.locator(".native-method-status.configurable").count(),
        3,
      );
      assert.equal(
        await cards.last().locator(".native-method-status").innerText(),
        "未接入",
      );
      const boxes = await cards.evaluateAll((elements) =>
        elements.map((e) => {
          const r = e.getBoundingClientRect();
          return { x: r.x, y: r.y, width: r.width };
        }),
      );
      assert.equal(boxes[0].y, boxes[2].y);
      assert.equal(boxes[0].x, boxes[3].x);
      assert.ok(boxes[3].y > boxes[0].y);
      const expected = [
        ["原始输入基准", "METHOD-DEMO-BASE", "无扰动参数", "先执行基准"],
        [
          "高斯噪声",
          "METHOD-DEMO-NOISE",
          "L1 = 0.02 / L2 = 0.05 / L3 = 0.08",
          "每个强度独立形成执行单元",
        ],
        [
          "亮度降低",
          "METHOD-DEMO-BRIGHTNESS",
          "L1 = 0.9 / L2 = 0.7 / L3 = 0.5",
          "每个强度独立形成执行单元",
        ],
        [
          "梯度攻击",
          "METHOD-DEMO-GRADIENT",
          "算法与参数待实现",
          "能力不满足时阻断选用",
        ],
      ];
      for (const [index, [name, id, params, order]] of expected.entries()) {
        const button = cards
          .nth(index)
          .getByRole("button", { name: "查看方法参数 ↗" });
        await button.click();
        const modal = page
          .locator(".native-knowledge-resource-modal")
          .getByRole("dialog");
        await modal.waitFor();
        assert.equal(await modal.getAttribute("aria-modal"), "true");
        const text = await modal.innerText();
        for (const value of [name, id, params, order])
          assert.ok(text.includes(value), value);
        await page.waitForFunction(
          () =>
            !!document.activeElement?.closest(
              ".native-knowledge-resource-modal",
            ),
        );
        if (index % 2)
          await modal
            .getByRole("button", { name: "关闭", exact: true })
            .click();
        else await page.keyboard.press("Escape");
        await modal.waitFor({ state: "hidden" });
        await page.waitForFunction(
          (element) => element === document.activeElement,
          await button.elementHandle(),
        );
      }
      await page.mouse.move(0, 0);
      await page.screenshot({
        path: output + "/knowledge-methods-desktop.png",
        fullPage: true,
      });
      const desktopAxe = await new AxeBuilder({ page })
        .include("#main")
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      assert.deepEqual(desktopAxe.violations, []);
      await page.setViewportSize({ width: 390, height: 844 });
      const mobile = await cards.evaluateAll((elements) =>
        elements.map((e) => {
          const r = e.getBoundingClientRect();
          return { x: r.x, y: r.y, right: r.right };
        }),
      );
      assert.ok(
        mobile.every((box) => box.x === mobile[0].x && box.right <= 390),
      );
      assert.ok(mobile[1].y > mobile[0].y);
      await page.screenshot({
        path: output + "/knowledge-methods-mobile.png",
        fullPage: true,
      });
      await cards
        .last()
        .getByRole("button", { name: "查看方法参数 ↗" })
        .click();
      const modal = page
        .locator(".native-knowledge-resource-modal")
        .getByRole("dialog");
      await modal.waitFor();
      assert.ok((await modal.innerText()).includes("未接入"));
      const mobileAxe = await new AxeBuilder({ page })
        .include(".native-knowledge-resource-modal")
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      assert.deepEqual(mobileAxe.violations, []);
      await modal.getByRole("button", { name: "关闭", exact: true }).click();
      assert.equal(
        await page.evaluate(() =>
          localStorage.getItem("reggauge-native-platform-v1"),
        ),
        snapshot,
      );
      await page.getByRole("tab", { name: "测试用例", exact: true }).click();
      await page.locator(".native-case-library").waitFor();
    },
    { width: 1794, height: 990 },
  );

  await check(
    "knowledge-fixed-version-detail",
    async (page) => {
      await route(page, "/knowledge?view=cases");
      const snapshot = await page.evaluate(() =>
        localStorage.getItem("reggauge-native-platform-v1"),
      );
      const rows = page.locator(".native-case-library tr.ant-table-row");
      const first = rows
        .first()
        .getByRole("button", { name: "查看详情 ↗", exact: true });
      await first.click();
      const drawer = page.locator(".native-knowledge-detail-drawer");
      const version = drawer.getByLabel("查看版本", { exact: true });
      await version.waitFor();
      await page.waitForFunction(
        () => document.activeElement?.getAttribute("aria-label") === "查看版本",
      );
      assert.equal(await version.inputValue(), "CASE-DEMO-001@v2");
      assert.equal(await drawer.locator(".ant-descriptions").count(), 0);
      assert.equal(
        await drawer
          .getByRole("navigation", { name: "用例详情章节" })
          .getByRole("link")
          .count(),
        6,
      );
      assert.match(await drawer.innerText(), /维护责任/);
      assert.match(await drawer.innerText(), /前置条件/);
      assert.equal(
        await drawer
          .locator(".ant-drawer-content-wrapper")
          .evaluate((e) => Math.round(e.getBoundingClientRect().width)),
        960,
      );
      assert.equal(
        await drawer
          .locator(".ant-drawer-mask")
          .evaluate((e) => getComputedStyle(e).backdropFilter),
        "blur(5px)",
      );
      await page.mouse.move(0, 0);
      await page.screenshot({
        path: output + "/knowledge-detail-desktop.png",
        fullPage: false,
      });
      const desktopAxe = await new AxeBuilder({ page })
        .include(".native-knowledge-detail-drawer")
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      assert.deepEqual(desktopAxe.violations, []);
      await version.selectOption("CASE-DEMO-001@v1");
      await drawer
        .locator(".native-knowledge-version-note")
        .getByText("v1 · 已发布", { exact: true })
        .waitFor();
      assert.equal(
        new URL(page.url()).searchParams.get("case"),
        "CASE-DEMO-001@v1",
      );
      assert.match(
        await drawer.locator(".native-knowledge-version-note").innerText(),
        /v1 · 已发布/,
      );
      const nav = drawer.getByRole("navigation", { name: "用例详情章节" });
      for (const [name, id] of [
        ["步骤", "steps"],
        ["方法", "methods"],
        ["规则", "rules"],
        ["证据", "evidence"],
        ["版本与来源", "versions"],
        ["概览", "overview"],
      ]) {
        await nav.getByRole("link", { name, exact: true }).click();
        assert.equal(
          await drawer
            .locator(`#knowledge-detail-${id}`)
            .evaluate((e) => e === document.activeElement),
          true,
        );
        assert.ok(
          await drawer.locator(`#knowledge-detail-${id}`).evaluate((e) => {
            const box = e.getBoundingClientRect();
            const body = e.closest(".ant-drawer-body").getBoundingClientRect();
            return box.top >= body.top && box.top < body.bottom;
          }),
        );
      }
      await nav.getByRole("link", { name: "方法", exact: true }).click();
      const methodButton = drawer.getByRole("button", {
        name: "查看方法 ↗",
        exact: true,
      });
      await methodButton.click();
      const modal = page
        .locator(".native-knowledge-resource-modal")
        .getByRole("dialog");
      await modal.waitFor();
      assert.match(await modal.innerText(), /METHOD-DEMO-BASE/);
      assert.match(await modal.innerText(), /无扰动参数/);
      await page.waitForFunction(
        () =>
          !!document.activeElement?.closest(".native-knowledge-resource-modal"),
      );
      await page.keyboard.press("Escape");
      await modal.waitFor({ state: "hidden" });
      await page.waitForFunction(
        (element) => element === document.activeElement,
        await methodButton.elementHandle(),
      );
      await nav.getByRole("link", { name: "规则", exact: true }).click();
      await drawer
        .getByRole("button", { name: "查看规则与权限边界 ↗", exact: true })
        .click();
      await modal.waitFor();
      assert.match(await modal.innerText(), /所有角色均不能覆盖该源条件/);
      await modal
        .locator(".ant-modal-footer")
        .getByRole("button", { name: "关闭", exact: true })
        .click();
      await nav.getByRole("link", { name: "版本与来源", exact: true }).click();
      await drawer
        .getByRole("button", { name: "准确性验证要求 ↗", exact: true })
        .click();
      await modal.waitFor();
      assert.match(await modal.innerText(), /待补充原文/);
      await modal
        .locator(".ant-modal-footer")
        .getByRole("button", { name: "关闭", exact: true })
        .click();
      await drawer
        .locator(".ant-drawer-footer")
        .getByRole("button", { name: "关闭", exact: true })
        .click();
      await drawer.waitFor({ state: "hidden" });
      await page.waitForFunction(
        (element) => element === document.activeElement,
        await first.elementHandle(),
      );
      await rows
        .nth(1)
        .getByRole("button", { name: "查看详情 ↗", exact: true })
        .click();
      await version.waitFor();
      await version.selectOption("CASE-DEMO-002@v0.9");
      await drawer
        .locator(".native-knowledge-version-note")
        .getByText("v0.9 · 已停用", { exact: true })
        .waitFor();
      assert.match(
        await drawer.locator(".native-knowledge-context.warning").innerText(),
        /禁止新增引用/,
      );
      assert.match(
        await drawer.locator(".native-knowledge-rule").innerText(),
        /0.68/,
      );
      assert.match(
        await drawer.locator(".native-knowledge-rule").innerText(),
        /20%/,
      );
      await version.selectOption("CASE-DEMO-002@v1");
      await drawer
        .locator(".native-knowledge-version-note")
        .getByText("v1 · 已发布", { exact: true })
        .waitFor();
      assert.match(
        await drawer.locator(".native-knowledge-rule").innerText(),
        /0.70/,
      );
      assert.match(
        await drawer.locator(".native-knowledge-rule").innerText(),
        /15%/,
      );
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForFunction(() => {
        const wrapper = document.querySelector(
          ".native-knowledge-detail-drawer .ant-drawer-content-wrapper",
        );
        if (!wrapper) return false;
        const rect = wrapper.getBoundingClientRect();
        return (
          Math.abs(rect.left) < 1 &&
          Math.abs(rect.width - innerWidth) < 1 &&
          getComputedStyle(wrapper).opacity === "1"
        );
      });
      await page.screenshot({
        path: output + "/knowledge-detail-mobile.png",
        fullPage: false,
      });
      assert.ok(
        await drawer
          .locator(".ant-drawer-content")
          .evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
      );
      const mobileAxe = await new AxeBuilder({ page })
        .include(".native-knowledge-detail-drawer")
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      assert.deepEqual(mobileAxe.violations, []);
      await page.keyboard.press("Escape");
      await drawer.waitFor({ state: "hidden" });
      assert.equal(
        await page.evaluate(() =>
          localStorage.getItem("reggauge-native-platform-v1"),
        ),
        snapshot,
      );
      await spa(page, "/knowledge?view=cases&case=missing-version");
      await drawer
        .getByText("用例或指定版本不存在，请关闭后重新选择。", { exact: true })
        .waitFor();
      await drawer
        .locator(".ant-drawer-footer")
        .getByRole("button", { name: "关闭", exact: true })
        .click();
      await drawer.waitFor({ state: "hidden" });
      await spa(page, "/knowledge?view=cases&case=CASE-DEMO-CARLA-001%40v1");
      await drawer
        .getByRole("heading", { name: "雨雾场景感知验证", exact: true })
        .waitFor();
      assert.match(
        await drawer.locator("#knowledge-detail-methods").innerText(),
        /没有可执行的方法定义/,
      );
      assert.match(
        await drawer.locator("#knowledge-detail-rules").innerText(),
        /尚未接入/,
      );
      assert.match(
        await drawer
          .locator(".native-knowledge-context.warning")
          .first()
          .innerText(),
        /CARLA/,
      );
    },
    { width: 1808, height: 1000 },
  );

  await check("model-manifest-and-knowledge-readonly", async (page) => {
    await route(page, "/models");
    await page.getByRole("button", { name: /查看配置清单/ }).click();
    await page.locator(".cm-editor").waitFor();
    await page.locator(".ant-drawer-close").click();
    await spa(page, "/knowledge?view=cases");
    await page
      .locator(".ant-table-tbody tr.ant-table-row")
      .first()
      .getByRole("button", { name: /查看/ })
      .click();
    assert.ok((await page.getByRole("dialog").innerText()).includes("已发布"));
  });
} finally {
  await writeFile(
    output + "/native-e2e-results.json",
    JSON.stringify({ passed, failed, accessibility }, null, 2),
  );
  await browser.close();
}
console.log(JSON.stringify({ passed: passed.length, failed: failed.length }));
if (failed.length) process.exitCode = 1;
