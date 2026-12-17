# 标题栏素材

来源：规衡AI / 标题规范，读取日期 2026-09-18。

Figma 画板 `286:2164` 给出同一导航的五种选中状态。原型共用 `navigation-glass.css` / `navigation-glass.js`，每页只显示一条导航；使用原有页面的 `selected` / `aria-current="page"` 切换图标和高亮。内部路由键仍为“结果与报告”，展示文案按画板改为“报告与结果”。

| 本地素材 | Figma 来源 |
| --- | --- |
| brand.png | 文本节点 286:2166 的透明 PNG 导出，233 × 34；保留画板的蓝色 LOGO 和黑色规衡AI |
| user-avatar.png | 1871c.png |
| notification.svg | 43c27.svg |
| chevron.svg | 67ec0.svg |
| home-default.svg / home-selected.svg | 19822.svg / 7cb92.svg |
| workbench-default.svg / workbench-selected.svg | 6be22.svg / 03687.svg |
| knowledge-default.svg / knowledge-selected.svg | a6630.svg / 96013.svg |
| reports-default.svg / reports-selected.svg | ebda7.svg / fc6f7.svg |
| system-default.svg / system-selected.svg | cfa30.svg / 06312.svg |

除品牌单独导出外，素材来自设计上下文导出包，已保存本地，无运行时 Figma 依赖。

桌面标题栏为白底、86px 高；中央导航 574 × 62px、图标 24px、标签 14px、选中蓝色 `#006aff`、灰色胶囊 `#ededed`。1190px 以下分两行；手机宽度缩小品牌和标签。顶部继续使用 sticky。角色名称由原型的角色状态决定，头像为画板装饰素材。
