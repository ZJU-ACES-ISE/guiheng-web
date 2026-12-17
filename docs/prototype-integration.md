> 历史记录：当前页面已按用户选择同步为 V2.0 原型，现行实现与验收说明见 [prototype-v2.md](./prototype-v2.md)。

# 高保真原型接入记录

任务：GH-UI-20260923，按《规衡AI-全局产品规则与技术选型总表-V1.0》继续开发前端，直接复用《平台开发 -交互图.zip》的页面和资源。

## 范围与实现

- 允许修改：页面路由、登录后的原目标恢复、原型页面容器、所需静态资源、相关文档与验收脚本。
- 保留：已有登录与首页、旧项目详情和知识库详情代码；不改后端、API、数据库、权限体系或依赖版本。
- 输入：压缩包内 03 至 10 的 8 个高保真 HTML，以及它们引用的 CSS、JS、图片、SVG、字体和视频。
- 输出：React Router 中 9 个页面入口（05 同时提供工作台与项目任务列表），可连续使用原型的跨页流程。
- 验收：与源 HTML 同尺寸渲染对照、资源无缺失、路由与快照参数保留、原交互可操作、构建通过。

现有 React 19 + TypeScript + Vite 6、Redux Toolkit / RTK Query、Ant Design、Phosphor 与 Recharts 保持不变，没有新增运行依赖或修改锁文件。

本次优先满足“直接复制原型 HTML”的要求：原始文档通过同源 iframe 载入 React 页面容器，不重画、不重排页面，也没有把原型逐个重写成 Ant Design 组件。隔离文档可避免现有 Ant Design 全局样式改变原型的原生表单和弹窗，同时确保脚本的计时器、事件与画布在离开文档时自然释放。新增容器和路由代码统一 TypeScript；加载、错误和重试采用 Ant Design。

`public/prototypes` 保留原文件名和配置页子目录，03/04/05/06/07/08/09/10 的资源相对地址、原型 stores、对话框、步骤、下载和媒体使用原实现。原型导航由页面加载事件同步到 React URL；文档自身的 history 变化同步到外层，浏览器前进后退只保留一次记录。原型“首页”回到现有 React 首页。

唯一源 HTML 清理是移除 05 页的外部 Figma HTML 抓取脚本；它不参与产品页面渲染。全部导入文件的原始与落地 SHA-256 记录在 `prototype-sources.json`，其余 146 个文件保持字节一致。

## 页面映射

| React 路由 | 来源 |
| --- | --- |
| `/workspace` | 05 项目任务列表，`view=hall` |
| `/tasks?project=...` | 05 项目任务列表 |
| `/projects` | 07 项目卡片列表与项目内导航 |
| `/configuration?task=...&from=tasks` | 04 任务配置 |
| `/execution?run=...&from=tasks&role=lead&view=stages` | 03 统一测试执行（含用例、步骤、结果复核） |
| `/models?project=...` | 06 模型与契约校验 |
| `/reports` | 08 报告中心 |
| `/knowledge` | 09 知识库与测试用例 |
| `/system` | 10 系统管理 |

项目、任务、运行、角色、视图、快照 hash 参数透传。源页面的 `ui` 缓存参数不会进入外层业务 URL。旧 `/workspace/:projectId/...`、`/knowledge/:libId` 入口继续可用。

## 验证

```sh
pnpm build
pnpm test:prototype
# 使用测试环境已提供的 Playwright（不新增项目依赖）：
PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs \
CHROMIUM_PATH=/path/to/chrome \
BASE_URL=http://127.0.0.1:5173 pnpm test:prototype:e2e
```

E2E 在独立浏览器 context 中操作前端演示数据，不使用开发者已打开网页的存储。输出默认在 `/tmp/guiheng-prototype-qa`。截图与源文档使用相同浏览器、1440×1000 / 390×844 视口、固定时钟、禁用动画、相同鼠标位置，避免登录通知和悬停污染差异检查。

### 本次验收结果

- `pnpm build`：通过。
- `pnpm test:prototype`：147 个文件哈希与 227 处本地资源引用通过；6 项路由单元测试通过。
- `pnpm test:prototype:e2e`：24 项浏览器验收通过，0 失败。
- 视觉对照：9 个入口 × 2 种视口（1440×1000、390×844），与独立加载的源 HTML 比较关键可见元素的位置、尺寸、字体、颜色和间距，18 组全部一致；未出现 JavaScript 错误或本地资源 404。
- 交互：跨页导航、前进后退、登录目标恢复、搜索、新建项目、未保存提醒、草稿恢复、复核后报告下载、暂停/继续/填写原因后终止、只读角色限制均通过。

浏览器测试在独立测试上下文运行，未操作用户已打开网页的本地存储。报告下载验证保留了“未通过”自动判定。

## 边界

原型的演示数据、浏览器本地持久化、模拟调度、演示报告和角色切换全部保留原有标识。当前项目原本的登录接口也是 mock。此次是前端页面与交互还原，不代表完成真实模型执行、服务器权限、真实证据包或正式认证服务；不能把原型的本地状态当作生产执行事实。后续接后端时，应按总表使用 OpenAPI 类型、RTK Query 与执行事件契约逐页替换原型 store，并在不改变视觉基线的情况下迁移基础组件。

## 回退与版本状态

修改前已完整备份前端项目。

开始时项目目录和上层均无可用 Git 仓库，`git status`、`git branch`、`git log` 返回 not a git repository；因此没有伪造分支或提交记录。本次通过源码备份、导入清单和验收记录保留可审查性。
