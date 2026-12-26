# 三端设计系统：Material Design 3 浅色桌面工作台

[styles/theme.css](styles/theme.css) 与 [src/theme/mui-theme.ts](src/theme/mui-theme.ts) 共同构成三大 SPA（学生端、教师端、管理端）的唯一设计系统源，**严禁创建各端主题副本**。平台采用正统 **Google Material Design 3（MD3）Productivity Light** 设计语言（对标 Google Workspace 家族：Drive / Classroom / Looker Studio / Cloud Console），纯浅色桌面工作台（Light-only，支持下限 `1024×768`，更宽内容在自身容器内横向滚动），底层组件全面基于 `@mui/material` + CSS Cascade Layers + **Apache ECharts（`SVGRenderer`）** 构建。

---

## 1. `@mui/material`、Option B 门户作用域与 CSS 层叠架构

- **单一主题源与零 FOUC 三端角色作用域**：[src/student/student.html](src/student/student.html)、[src/teacher/teacher.html](src/teacher/teacher.html) 与 [src/admin/admin.html](src/admin/admin.html) 在 `<html>` 标签静态声明 `data-portal="student" | "teacher" | "admin"`，由单一 [styles/theme.css](styles/theme.css) 中的 `:root`、`:root[data-portal="teacher"]` 与 `:root[data-portal="admin"]` 在首帧完成角色主色与导航激活态切换，零闪烁（Zero-FOUC）、零主题副本。
- **主题与层叠挂载（[MaterialThemeProvider.tsx](src/components/MaterialThemeProvider.tsx)）**：统一封装 `@mui/material/styles` 的 `<StyledEngineProvider enableCssLayer>` 与 `<ThemeProvider theme={getPortalMuiTheme(portal)}>`，支持幂等嵌套挂载，自动识别 `portal` 属性或 `<html data-portal>` 并同步 `createPortalMuiTheme(portal)`（保留默认 `muiTheme` 导出）；`MuiTabs` 指示条与 `MuiDrawer` 壳层直接绑定 `var(--primary)` / `var(--navigation)`。**严禁开启全局 `CssBaseline`**，基础文档重置统一由 [styles/theme.css](styles/theme.css) 的 `@layer base` 负责。
- **层叠优先级顺序**：[styles/theme.css](styles/theme.css) 顶部显式声明：
  ```css
  @layer theme, base, mui, components, utilities;
  ```
  确保 `@mui/material` 生成的 `@layer mui` 覆盖 `@layer base`，而外部传入的语义化 Tailwind 工具类（`@layer utilities`）能无冲突地覆盖 `@layer mui` 默认样式。
- **测试确定性与交互清洁性（[mui-theme.ts](src/theme/mui-theme.ts)）**：
  - 全局设置 `MuiButtonBase: { defaultProps: { disableRipple: true } }`，以现代 MD3 干净的 hover/focus 状态层取代旧式水波纹，消除 `happy-dom` 单测下的异步定时器告警。
  - `MuiDialog`、`MuiPopover`、`MuiMenu` 默认 `transitionDuration: 0`；`MuiModal` 默认 `closeAfterTransition: false`。测试要检查关闭后的焦点恢复和背景解除隔离，不要用固定延时推断弹窗状态。

---

## 2. 工作台布局与视觉边界

- **彻底废除深色壳层与伪装饰**：严禁使用深海军蓝 `#0c213b` 侧栏/顶栏、严禁使用 `.institutional-grid` 网格背景、严禁采用“左深蓝口号海报 + 右表单”的模板化登录页。
- **浅色 L 型 Tonal 导航壳层**：[WorkspaceShell.tsx](src/components/WorkspaceShell.tsx) 与 [WorkspaceSidebar.tsx](src/components/WorkspaceSidebar.tsx) 基于 MUI `Drawer` / `AppBar` / `Toolbar` / `List` / `ListItemButton` 构建 Google Drive / Classroom 风格浅色 Tonal 壳层（`--navigation: #e8eef6`），当前激活项采用端别对应的 `--navigation-active` + `--navigation-active-foreground` 胶囊药丸（`rounded-pill` + `font-semibold`）高亮，不加多余竖线分隔符。
- **居中浅色登录体验**：[AuthLoginScreen.tsx](src/components/AuthLoginScreen.tsx) 采用柔和浅色 Tonal 画布 + `24px` 大圆角（`rounded-overlay`）白色 `Paper` 浮层卡片（`shadow-floating`）、简洁角色标识、Google 风格描边输入框与胶囊主按钮。
- **克制的 KPI 指标卡片**：[KpiStatCard.tsx](src/components/KpiStatCard.tsx) 对标 Google Analytics / Looker Studio 指标卡，**严禁在右上角堆砌彩虹色块 `IconTile`**（允许通过克制的语义细线、中性/语义小图标与紧迫状态柔色容器表达优先级），移除多余底部分隔线噪音，数值使用 `font-semibold tabular-nums`。
- **严禁硬编码与浮夸特效**：禁止使用 Tailwind 原始调色板（如 `slate-*`、`indigo-*`、`white`）、`dark:`、渐变、模糊/光晕、颜色透明度后缀（如 `bg-primary/10`）、视口响应式前缀（`sm:`/`md:`/`lg:`）、彩色阴影、hover 缩放/位移、整控件 `disabled:opacity-*` 或 `transition-all`。

---

## 3. 语义令牌与对比度检查

所有令牌定义在 [styles/theme.css](styles/theme.css) 中。[样式检查](scripts/check-styles.ts)在三端分别计算 54 组指定前景色与背景色的对比度，共 162 项。通过代表这些配色达到各自阈值，不能据此认定整页通过 WCAG 认证。仍需检查真实背景、键盘焦点、放大和读屏顺序。

### 3.1 MD3 5 级 Surface Container 色阶与 3 级中性海拔

| MD3 表面角色 | CSS 令牌 | 十六进制值 | 视觉与布局职责 |
| :--- | :--- | :---: | :--- |
| **Surface Container Lowest** | `--surface-container-lowest`, `--card`, `--popover` | `#ffffff` | 核心 Elevated / Outlined 卡片、主编辑区、浮层本体 |
| **Surface Container Low** | `--surface-container-low` | `#f5f7fb` | 卡片内轻量化摘要条、表格悬停行、独立汇总条 |
| **Surface（主画布）** | `--surface`, `--background` | `#eff3f9` | 全局页面主画布（对白卡 $\Delta L^* = 4.30$，清晰托起白卡） |
| **Surface Container** | `--surface-container`, `--muted`, `--navigation` | `#e8eef6` | 侧栏与顶栏 Tonal 壳层、Filled Tonal 参考栏、只读复盘区 |
| **Surface Container High** | `--surface-container-high`, `--secondary` | `#dfe7f2` | 表头带（`TableHeader`）、分段切换轨道、中性悬停层 |
| **Surface Container Highest** | `--surface-container-highest` | `#d5dfec` | 按压态中性表面、`Progress` 进度条底轨 |
| **Outline Variant / Outline** | `--outline-variant` (`--border`) / `--outline` (`--input`) | `#cdd7e4` / `#6c737d` | 1px 卡片表格描边 / 控件轮廓（白底 `4.79:1 >= 4.5`） |
| **On Surface / Variant** | `--foreground` / `--muted-foreground` | `#1b1f24` / `#3e444c` | 主文本与次级文本（画布 `8.83:1`、导航 `8.42:1`，均 `>= 8:1` AAA） |

**三级中性物理海拔（零彩色光晕，双层 Key + Ambient 柔和投影）：**
- **Level 1 (`shadow-surface`)**：`0 1px 2px rgb(27 31 36 / 0.06), 0 1px 3px 1px rgb(27 31 36 / 0.04)` — 抬升焦点卡（`elevated` 工作台、推荐推进卡、可点击 KPI）。
- **Level 2 (`shadow-surface-hover`)**：`0 2px 6px 2px rgb(27 31 36 / 0.07), 0 1px 2px rgb(27 31 36 / 0.06)`，用于可交互卡片悬停。默认主按钮悬停只使用 Level 1。
- **Level 3 (`shadow-floating`)**：`0 8px 24px rgb(27 31 36 / 0.12), 0 2px 6px rgb(27 31 36 / 0.06)` — 弹窗（`Dialog`）、弹出层（`Popover` / `Menu`）、居中登录卡与 Toast。

### 3.2 Option B 三端角色主题色（单一 `styles/theme.css` 源）

| 端别（`<html data-portal="...">`） | 主色 `--primary`（hover / active） | 浅底 / 描边（`muted` / `border`） | 容器 / 导航激活胶囊（`container` / `nav-active`） | 第三色 `--tertiary`（`muted` / `container`） |
| :--- | :--- | :--- | :--- | :--- |
| **学生端**（`:root` 默认，Google Blue） | `#0b57d0` (`#0842a0` / `#062e6f`) | `#edf2fc` / `#a8c7fa` | `#d3e3fd` + `#041e49`（`accent`: `#c2e7ff` + `#001d35`） | 青绿 `#006a71`（`#e0f4f5` / `#bcebf0`） |
| **教师端**（`data-portal="teacher"`，Material Teal） | `#006a71` (`#004f55` / `#003a3f`) | `#e6f4f5` / `#8fd2d6` | `#c5ecee` + `#002022` | 谷歌蓝 `#0b57d0`（`#edf2fc` / `#d3e3fd`） |
| **管理端**（`data-portal="admin"`，MD3 Indigo-Purple） | `#523a8f` (`#3f2a75` / `#2f1e5b`) | `#f2ecfc` / `#cab8f0` | `#e5d9ff` + `#1e0b4d` | 青绿 `#006a71`（`#e0f4f5` / `#bcebf0`） |

### 3.3 跨端共享语义状态色与 6 组商业案例识别色

- **语义状态色（实心底白字与 `intent` 在 `intent-muted` 上均满足 `>= 4.5:1` AA）**：
  - `success`：`#146c2e`（muted `#e4f4e8`, border `#a8dab5`）
  - `warning`：`#8c4a00`（muted `#fef3d6`, border `#f5cc7a`）
  - `destructive`：`#b3261e`（muted `#fce8e6`, border `#f2b8b5`）
  - `info`：`#00639b`（muted `#e2f2ff`, border `#99d0fa`）
  - `auxiliary`：`#65558f`（strong `#4f378b`, muted `#f2ebfa`, border `#d0bcff`）
  - 填充背景上的文字始终使用 `X-foreground`；普通背景上的辅助强调文字使用 `text-auxiliary-strong`。
- **6 组商业案例识别色（`--task-tone-1..6` + `.task-card[data-task-tone="0..5"]`）**：
  - Tone 1 蓝（`#0b57d0` / `#f0f5ff` / `#bdd4fb`）、Tone 2 翠绿（`#146c2e` / `#eef8f1` / `#b2dfc0`）、Tone 3 暖琥珀（`#9e4700` / `#fff5eb` / `#f5cba0`）、Tone 4 典雅紫（`#5e4392` / `#f5f0fc` / `#d5c2f4`）、Tone 5 深青（`#006a71` / `#edf8fa` / `#a9dde3`）、Tone 6 玫红（`#9c254d` / `#fdf0f3` / `#efb8c6`）。
  - `.task-card` 顶部使用 3px 案例色带，默认进度条随案例着色。`success`、`warning`、`destructive` 进度保留状态色。案例色只辅助识别，不能代替状态标签或暗示任务排序。

### 3.4 MD3 形状、CJK 双字重与字阶尺度

- **CJK 双字重打包**：`public/fonts/` 同源打包 `NotoSansSC-Regular.woff2`（`400`，`144 KB`）与 `NotoSansSC-SemiBold.woff2`（`600`，`138 KB`，与 Regular 1053 个码点完全一致，远低于 `300 KB` 单字体预算），彻底解决无本地中文字体时的标题与 KPI 字重塌陷。
- **三级字重分工**：
  - `font-semibold`（`600`）：`text-display`、页面 `h1`（`text-page-title`）、`CardTitle`、KPI 主数值（配合 `tabular-nums`）、激活导航/标签页、`TableHead` 列标题。
  - `font-medium`（`500`）：按钮、徽章、表单标签、次级小节标题。
  - `font-normal`（`400`）：正文段落、表格单元格内容、说明文字。
- **字号与圆角**：字体栈以 `"Roboto", "Noto Sans SC"` 优先；字号仅使用 `text-display`、`text-page-title`、`text-section-title`、`text-subheading`、`text-body`、`text-label`、`text-meta`。普通 HTML 文本不得小于 `14px`；`12px` 仅用于图表 SVG `<text>` 刻度与标注。圆角仅使用 `rounded-pill`（`9999px`）、`rounded-control`（`8px`）、`rounded-surface`（`12px`）、`rounded-overlay`（`24px`），`rounded-circle` 仅用于正圆，`rounded-toggle` 仅用于开关轨道。

---

## 4. MD3 三类卡片角色分工与 `@mui/material` 封装契约

### 4.1 MD3 三类卡片分工（告别“白框套白框”）

1. **`elevated`（抬升焦点卡）**：`bg-surface-container-lowest border border-outline-variant shadow-surface`（可交互态叠加 `hover:shadow-surface-hover hover:border-primary-border`）— 用于当前核心交互工作台（如评分台、主编辑画布、主列表/图表容器、推荐推进卡、可点击 KPI）。
2. **`filled`（填充 Tonal 辅助卡）**：`bg-surface-container border-transparent shadow-none`（或独立汇总条 `bg-surface-container-low`）— 用于参考指南、写作提纲、历史只读复盘、管理端独立汇总条，杜绝同色灰套灰。
3. **`outlined`（描边结构卡）**：`bg-surface-container-lowest border border-outline-variant shadow-none` — 用于平级网格、长文阅读证据（如教师端左侧学生提交阅读画布）、密集表单容器。

### 4.2 基础原语与按钮四级强调规范

- **基础 UI 原语（`src/components/ui/**`）**：底层全部基于 `@mui/material`，严格保留复合组件导出 API、`asChild` 组合、[accessible-name.ts](src/components/ui/accessible-name.ts) 编译期无障碍命名强约束、`TableHead scope="col"`、[controlled-overlay-focus.ts](src/components/ui/controlled-overlay-focus.ts) 受控弹窗焦点恢复（含 `AlertDialog` `fallbackFocusRef`）以及 [overlay-inert.ts](src/components/ui/overlay-inert.ts) 背景 `inert` 隔离。严禁用外部模板覆盖这些文件，运行 `bun run audit:shadcn` 校验 `@mui/material` 归属。
- **共享业务组件**：状态标签统一使用 [StatusBadge.tsx](src/components/StatusBadge.tsx)（基于 MUI `Chip` 的 `8px` 标签），低调图标容器使用 [IconTile.tsx](src/components/IconTile.tsx)，指标卡使用 [KpiStatCard.tsx](src/components/KpiStatCard.tsx)，页面头部使用 [PageHeader.tsx](src/components/PageHeader.tsx)。
- **MD3 胶囊按钮四级强调规范（[button.tsx](src/components/ui/button.tsx)）**：
  1. **`default`（MD3 Filled，最高强调）**：`bg-primary text-primary-foreground hover:bg-primary-hover active:bg-primary-active`，**每屏最多保留 1 个**；列表与网格卡片内部严禁使用 `w-full` 实心主按钮。
  2. **`secondary`（MD3 Filled Tonal，中高强调）**：`border-transparent bg-accent text-accent-foreground`，用于进行中课题入口、沉浸式预览、局部计算触发等次主操作。
  3. **`outline`（MD3 Outlined，中等强调）**：`border-outline-variant bg-card text-primary hover:border-primary-border hover:bg-primary-muted`，用于常规次级操作与弹窗取消。`destructive` 变体自身使用实心危险色，不能假定它是描边按钮。
  4. **`ghost`（MD3 Text，低强调）**：`bg-transparent text-muted-foreground hover:bg-muted hover:text-foreground`，用于返回导航、图标操作与辅助链接。

---

## 5. Google Material / Looker Studio 图表架构（Apache ECharts SVG）

全平台业务分析、抽样诊断与教学门户统计统一基于模块化 **Apache ECharts + `SVGRenderer`** 构建：

- **按需注册内核（[echarts-core.ts](src/components/charts/echarts-core.ts)）**：业务代码严禁直接裸引 `"echarts"` 全量入口，必须从 `@/components/charts/echarts-core`、`@/components/charts/echarts-theme` 与 `@/components/charts/EChartBox` 导入。
- **实时 CSS Token 桥接（[echarts-theme.ts](src/components/charts/echarts-theme.ts)）**：`getExecutiveChartTokens()` 实时读取 `document.documentElement` 计算样式中的 `--chart-1..8`、`--primary`、`--tertiary` 及 MD3 语义表面/描边色（自动响应 `<html data-portal="...">`），并在 HappyDOM 无头单测环境下提供与 [styles/theme.css](styles/theme.css) `:root` 完全一致的 hex 回退。
- **教师端图表防撞色守卫（[PortalAnalyticsCharts.tsx](src/components/charts/PortalAnalyticsCharts.tsx)）**：`TeacherActiveTasksStructureCard` 中被动“进行中/未交”堆叠柱映射为中性灰蓝 `--chart-1`（`#5f6368`），避免与教师端 Material Teal（`#006a71`）品牌主色发生语义混淆。
- **双通道无障碍结构（[EChartBox.tsx](src/components/charts/EChartBox.tsx)）**：外层声明 `role="img"` 与中文 `ariaLabel`，内部 `<svg>` 标记 `aria-hidden="true" focusable="false"`；独立图表通过传入 `srSummary` 渲染同级 `.sr-only` 语义化数据摘要，而共享同一数据集的并排配对图表或紧邻可见语义化 HTML `<table>` 的图表则省略重复的 `.sr-only` 表格，避免读屏软件双重播报。

### `--chart-1..8` Pareto 色弱友好（CVD-Safe）色板映射

| Token | 默认浅色值 | 商务统计与门户状态语义用途 |
| --- | --- | --- |
| `--chart-1` | `#5f6368` | 中性基线、总体参考线、未开始 / 进行中未交中性态 |
| `--chart-2` | `#0b57d0` | 核心主指标序列（Google Blue）、实训进行中 / 阶段 4、学生规模 |
| `--chart-3` | `#007b83` | 信息对比序列（Material Teal）、阶段 1 问卷设计、在册教师 / 分项过程 |
| `--chart-4` | `#6a1b9a` | 辅助结构序列（Deep Material Purple 800，消除绿盲蓝紫塌陷）、阶段 3 质检诊断、教学班级 / 分项报告 |
| `--chart-5` | `#cc5f00` | 警示与待办序列（Deep Material Orange，强化白底对比度）、阶段 5 决策报告、待批改队列 |
| `--chart-6` | `#c42072` | 过渡与待审序列（Material Magenta-Rose，消除重复橙调）、已提交待审节点 |
| `--chart-7` | `#146c2e` | 达标与归档序列（Material Green）、质检有效、已批改归档、高分段 |
| `--chart-8` | `#b3261e` | 异常与退回序列（Material Red）、质检剔除、已驳回重做、不及格预警 |

### 全平台图表目录

- **学生端外勤与多波次推断图表**：V2 活动阶段渲染多波次外勤漏斗 [FieldworkFunnelChart.tsx](src/components/charts/FieldworkFunnelChart.tsx)、置信区间森林图 [ConfidenceIntervalPlot.tsx](src/components/charts/ConfidenceIntervalPlot.tsx)、分层结构对比图 [StratumComparisonChart.tsx](src/components/charts/StratumComparisonChart.tsx)、多轮改进记分卡 [WaveDeltaScorecard.tsx](src/components/charts/WaveDeltaScorecard.tsx)、波次闭环快照 [WaveLoopSnapshot.tsx](src/components/WaveLoopSnapshot.tsx)、Stage 5 [AnalysisReport.tsx](src/student/pages/stages/AnalysisReport.tsx) 与 [AnalysisResultChart.tsx](src/components/charts/AnalysisResultChart.tsx)；另保留独立样本量规划图表组件 [CostPrecisionChart.tsx](src/student/components/CostPrecisionChart.tsx)。
- **教师端与管理端门户分析图表（[PortalAnalyticsCharts.tsx](src/components/charts/PortalAnalyticsCharts.tsx)）**：[TaskProgressDetail.tsx](src/teacher/pages/TaskProgressDetail.tsx)、[GradeExport.tsx](src/teacher/pages/GradeExport.tsx)、[Teacher/Dashboard.tsx](src/teacher/pages/Dashboard.tsx)、[Admin/Dashboard.tsx](src/admin/pages/Dashboard.tsx)。

---

## 6. 页面布局层级与工程门禁

- 教师端活动任务面板与管理端最新公告面板在 `1024×768` 下必须保持在首屏上半区起始（`top < innerHeight / 2`）。
- 主要操作画布使用抬升白色 `bg-surface-container-lowest`（`bg-card`）表面，参考信息与侧栏导航使用柔和 `bg-surface-container`（`bg-muted` / `bg-navigation`）Tonal 表面，避免套嵌双层描边与高饱和提示框堆砌。
- [scripts/build.ts](scripts/build.ts) 对三端入口执行生产静态首屏 JS gzip 体积预算门禁（`MAX_INITIAL_JS_GZIP_BYTES = 650 * 1024`）、单字体文件预算（`MAX_FONT_BYTES = 300 * 1024`）、CSS 硬编码调色板零泄漏检查以及演示密码零泄漏检查。

按改动选择检查。`verify` 已包含样式与文档检查，但不含 `audit:shadcn`。组件归属检查不能验证实际布局。

```sh
bun run check:styles
bun run check:docs
bun run audit:shadcn
bun run verify
```

改动共享组件时，在三端查看普通、空、错误和只读状态，至少覆盖 1024×768 和较宽桌面。用 Tab 进入弹窗，确认焦点不会移到背景，关闭后回到触发器或合理的备用控件。长中文表头、缺失的估计值和长图例应保持可读，让宽表在容器内滚动。回归入口见[关键页面无障碍测试](src/accessibility.critical-pages.test.tsx)、[壳层测试](src/accessibility.shell.test.tsx)和[人工验收清单](docs/TESTER_RISK_CHECKLIST.md)。
