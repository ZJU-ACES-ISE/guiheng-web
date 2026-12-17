# 规衡 AI · 鲁棒性测试平台前端

规衡 AI 面向智能驾驶与具身智能的模型测试。测试人员可以在工作台选择项目和用例，配置数据集测试或 CARLA 仿真，对比基准与扰动结果，再从报告追溯到具体运行和样本。

[快速开始](#快速开始) · [页面预览](#页面预览) · [开发与验证](#开发与验证) · [代码导航](#代码导航)

![相机黑屏测试的 CARLA 场景预览，俯视图右下角显示模型前视输入，右侧显示车速、车距和扰动状态](docs/screenshots/carla-preview.png)

在 **相机黑屏故障测试**（`TC-SEN-01`）中，俯视画面和模型前视输入显示在同一张图里。黑屏扰动生效时，仍能从俯视图观察车辆。点击「暂停画面」只暂停预览，仿真继续执行。

## 快速开始

准备 Node.js 20 或更高版本和 [pnpm 10.6.3](package.json)。在仓库根目录运行以下命令。

```bash
pnpm install --frozen-lockfile
pnpm dev
```

打开 [本地登录页](http://127.0.0.1:5173/login)，使用后端账号登录。进入「工作台」，选择项目，再从「项目用例」进入测试配置。

- **连接后端**　开发服务器默认把 `/api/v1` 和 `/integration` 转发到 `http://127.0.0.1:18741`。若网关地址不同，请修改 [vite.config.ts](vite.config.ts) 中的两个代理目标并重启开发服务器。
- **检查登录**　页面提示「暂时无法读取会话」时，先检查网关是否启动，再查看浏览器网络面板中 `GET /api/v1/auth/session` 的响应。
- **运行仿真**　`pnpm dev` 只启动前端。执行 CARLA 用例还需要后端接入可用的仿真服务。只想查看界面时，可直接浏览下方截图，或运行下文的浏览器测试。

## 页面预览

下面以同一用例的两种测试方式为例。页面截图使用演示账号、示例任务和测试指标，场景画面取自已归档的 CARLA 录像。

<details>
<summary><strong>仿真测试 · 查看执行进度与场景回放</strong></summary>

在「执行过程」中查看各阶段状态、各轮记录的帧数和路线完成率。示例中两个执行单元都已结束，黑屏扰动轮的路线完成率为 51.29%。点击该行的「查看场景回放」可回看这一轮。

![执行过程列出六个阶段、干净基准与相机黑屏扰动两轮的结果和回放入口](docs/screenshots/execution-progress.png)

</details>

<details>
<summary><strong>数据集测试 · 筛选样本并核对预测</strong></summary>

在「样本诊断」中切换分析单元，按类别或诊断类型筛选正确检测、漏检、误检和类别混淆。卡片标有「示意图」时，多个样本共用 CARLA 场景图。点击卡片查看对应样本的原图、真值框和预测框。

![样本诊断页面左侧显示 AP50 和相对基准变化，右侧展示八条样本和筛选工具](docs/screenshots/sample-diagnosis.png)

</details>

### 结果报告中的仿真对照

相机黑屏数据集报告在「证据与可追溯信息」中并排展示基准轮和黑屏扰动轮的录像截图。看右下角的小窗，可以直接对比两轮的模型输入。

![结果报告中的两张仿真截图，左侧基准轮前视正常，右侧扰动轮前视黑屏](docs/screenshots/report-comparison.png)

如果报告没有对照图，请检查同一项目中是否有在该次数据集运行结束前已完成的对比仿真，且两轮录像均已归档。仿真截图仅供对照，数据集指标和原始图片证据保持不变。

## 开发与验证

前端使用 React 19、TypeScript、Vite 6、React Router 7、Redux Toolkit 和 Ant Design 5。

| 命令 | 用途 |
| --- | --- |
| `pnpm test` | 运行 Vitest 单元测试 |
| `pnpm check` | 依次执行类型检查、代码检查、单元测试和生产构建 |
| `pnpm build` | 检查类型并生成 `dist/` |

**浏览器回归测试**使用模拟接口。保持 `pnpm dev` 运行，在另一个终端执行以下命令。首次运行时需要安装 Chromium。

```bash
pnpm exec playwright install chromium
node tests/dataset-mainflow.e2e.mjs
node tests/report-carla.e2e.mjs
```

两个脚本默认访问 `http://127.0.0.1:5173`。可通过 `BASE_URL` 指定前端地址，通过 `CHROMIUM_PATH` 指定本机浏览器可执行文件。

**部署**时完整发布 `dist/`，保留 `/prototypes/` 下的静态资源。为 `/api/v1` 和 `/integration` 配置网关转发，并让前端路由回退到 `index.html`，以便直接打开运行详情和报告链接。

## 代码导航

| 要修改的功能 | 从这里开始 |
| --- | --- |
| 登录与会话 | [认证接口](src/features/auth/authApi.ts) · [路由守卫](src/router/index.tsx) |
| 页面入口与服务接入 | [路由映射](src/pages/prototype/routes.ts) · [页面服务](src/pages/prototype/ServicePage.tsx) |
| 网关请求与任务启动 | [网关接口](src/features/gateway/api.ts) · [运行启动逻辑](src/features/integration/launcher.ts) |
| 测试配置与样本诊断 | [数据集流程](public/prototypes/assets/16-testing/dataset-mainflow.js) · [运行详情](public/prototypes/assets/16-testing/real-run-view.js) |
| CARLA 实时画面与回放 | [仿真执行](public/prototypes/assets/16-testing/case-simulation.js) · [归档预览](public/prototypes/assets/16-testing/carla-archive-preview.js) |
| 报告与仿真截图 | [报告数据和图片证据](public/prototypes/assets/08-reports/report-backend.js) |
| 浏览器测试 | [测试主流程](tests/dataset-mainflow.e2e.mjs) · [报告对照](tests/report-carla.e2e.mjs) |
