# `sampling-vlab` 演示版深度 Dogfood 测试报告（最终定稿 · 经二次独立核验）

> **版本状态**：最终定稿（v2 · Secondary-Verified）· **测试日期**：2026-12-07 · **基线提交**：`3410f8f`（`main`，工作区干净）· **运行形态**：`DEMO_MODE=1 NODE_ENV=production` 生产构建演示版

> [!IMPORTANT]
> **历史报告，结论只适用于上述基线。** 下文的 5 个案例、账号状态、代码行号、测试计数、访问地址与临时路径均为当次记录。地址和凭据不应复用，原判定不代表当前发布状态。
>
> 此后的 [同源校验、跨层校准和交互修复](https://github.com/YUxiangLuo/wjwj/commit/f644a87)、[绑定标签与 404 安全头修复](https://github.com/YUxiangLuo/wjwj/commit/f4e4287)及[青年案例加入](https://github.com/YUxiangLuo/wjwj/commit/b6c5eb7)改变了复现条件。以下保留原始发现，不据提交标题批量标记为已关闭。复测请用[六案例目录](DEMO_EXPERIMENT_CATALOG.md)、[当前测试计划](DOGFOOD_TEST_PLAN.md)和[统计验收清单](STATISTICAL_TEST_CHECKLIST.md)，另记候选版本、观察结果与证据。

---

## 1. 结论先行与二次核验摘要

> [!TIP]
> **总体判定：PASS WITH MINOR FINDINGS（可演示 / 教学内网可用，无阻断级缺陷）**
>
> - **二次独立核验结论**：由 3 名未参与初版测试的独立审计员（`verify-stats-sec`、`verify-student`、`verify-teacher-admin`）对初版报告全部 **33 项发现（14 P2 + 19 P3）+ 2 项边缘交互 + 全部环境/R0 指标** 逐一进行源码行号、实机 Chromium / HTTP API 与独立蒙特卡洛复核：
>   - **误报率 `0%`**（`33/33` 全部 `CONFIRMED`，`0 REFUTED`，`0` 项降级/误判）。
>   - **精准修正与波及面扩展**：修正了 4 处度量单位/归因细节（`KiB` vs `kB`、`dist/` 去重文件数、`storage/` 孤儿归属、学生端 chunk 同样含 `DEMO_MODE` 预填）、3 处根因/UI 描述偏差（`ConfidenceIntervalPlot` 截断系硬编码 12 字而非视口触发、教师公告弹窗为双层单栏弹窗而非分栏、缺失定义误标系 `missing: [null]` 导致），并**新识别出 6 处跨阶段 / 跨门户波及面**（如 **P2-8** `s²` 错标 `σ²` 同步波及教师批改页、**P2-5** 同步波及 Stage 4、**P2-4** 同步波及 Stage 4、**P2-2** 同步波及任务 4、**P2-13** 在 `/admin/semester/typo` 同步错显 `<h1>`、**P3-S3** 同步波及三端共享修改密码弹窗）。
> - **最终缺陷分布**：**`0` P0/S0** · **`0` P1/S1** · **`14` P2/S2** · **`19` P3**（另附 2 项已确认边缘交互细节）。
> - **核心运行稳定性**：全程 **0 浏览器 Console 错误**、**0 未捕获页面异常**、**0 服务端 500 错误**（`/tmp/sampling-vlab-demo.log` 仅 2 行启动日志）、**0 文档级横向溢出**（`1280×800` 与 `1024×768`）。

### 各测试线总览

| 维度 | 覆盖范围 | 核验状态 | 结果 | P0 | P1 | P2 | P3 |
|---|---|---|---|---:|---:|---:|---:|
| **R0 环境构建与自动化门禁** | `build:demo`、`typecheck`、`check:styles`(162)、`check:docs`、`audit:shadcn`(17)、`audit:applicable`、`db:check`、`storage:audit`、`test:unit`(1,879)、`test:db`(64)、`test-topic-compatibility`(48 流程) | 独立复核通过（已修正单位与文件数） | **全量 PASS** | 0 | 0 | 0 | 0 |
| **R1-A 管理员端 + 跨门户 MD3/无障碍** | 登录/200%缩放、仪表盘、404、学期/教师/班级/学生/公告 CRUD、XSS 渲染净化、三门户配色/字体/键盘焦点 | 源码 + 实机复核（`6/6` 确认，3 项扩面） | **PASS (有 P2)** | 0 | 0 | 3 | 3 |
| **R1-B 教师端全流程** | 登录/仪表盘、班级与学生导入/删除、7 步主题向导、发布/复制/派发/延期、进度看板、双栏批改与驳回、成绩 Excel 导出 | 源码 + 实机 + 截图复核（`7/7` 确认，5 项扩面） | **PASS (有 P2)** | 0 | 0 | 1 | 6 |
| **R1-C/D 学生端全流程** | 登录/资料页、任务大厅/详情/附件预览、5 阶段 3 波次闭环、质检开关、单变量/交叉表、重开阶段失效、提交快照、驳回/已批改/未开放/已过期 | 源码 + 实机复核（`14/14` + 2 边缘全确认，9 项扩面） | **PASS (有 P2)** | 0 | 0 | 8 | 6 |
| **R2/R3 统计红队与安全并发** | 5 案例 + 定制数据集 473 项独立数学对账、50 种子蒙特卡洛复核、对抗解析、HTTP 安全头/Range/穿越、CSRF/XSS/IDOR/会话隔离、乐观锁/幂等并发 | 源码 + 实机复核（`6/6` 确认，4 项扩面） | **PASS (有 P2)** | 0 | 0 | 2 | 4 |
| **合计** | — | **`33/33` 全部确认（0 误报）** | **PASS WITH FINDINGS** | **0** | **0** | **14** | **19** |

---

## 2. 演示环境运行状态（测试实例快照）

为避免干扰本机占用 `3000` 端口的其他项目并完整保留开发库 `wenjuan_pg_dev`（二次核验确认 `wenjuan_pg_dev` 100% 未受触动），演示环境运行在隔离端口与独立演示库：

- **访问地址**：
  - 学生端：`http://127.0.0.1:3100/student`
  - 教师端：`http://127.0.0.1:3100/teacher`
  - 管理员端：`http://127.0.0.1:3100/admin`
- **演示账号**（`DEMO_MODE=1` 页面自动预填）：
  - 管理员：`admin` / `admin123`
  - 教师：`T001` / `T001`（张岚）、`T002` / `T002`（李文博）、`T003` / `T003`（周妍）
  - 学生：`S2601` ~ `S2609`、`P2601` ~ `P2605`、`H2501` 等（密码均与学号相同；登录页亦通过 `/api/demo/student-credential` 自动获取未改密演示账号）
- **进程、构建与数据状态（经二次核验修正精度）**：
  - 进程 PID：`223183`（本地测试实例后台常驻运行），日志：`/tmp/sampling-vlab-demo.log`（仅 2 行启动日志，`0` 错误）
  - 独立数据库：`postgresql://<user>:<password>@127.0.0.1:5432/wenjuan_pg_demo`（已通过 `db:migrate` + `db:seed:demo` + `db:seed:check`）
  - **演示库测试后状态说明**：所有测试新建的 `[Dogfood]` / `[RedTeam]` 主题、任务、学生、公告均已清理完毕，但库内保留了 Dogfood 演练产生的实验记录（现有 `18` 条实验记录 vs 初始 `9` 条、`40` 条抽样审计 vs 初始 `10` 条；`exp_id=1` 已驳回、`exp_id=4` 已批改 `88.10`、`S2602` 任务 1 已提交）。如需恢复纯净初始种子演示，可执行：
    ```sh
    DATABASE_URL='postgresql://<user>:<password>@127.0.0.1:5432/wenjuan_pg_demo' CONFIRM_DATABASE_NAME=wenjuan_pg_demo bun run db:reset:demo
    ```
  - 构建产物：`bun run build:demo` 耗时 `1.02s`，3 门户构建共输出 `98` 条产物记录（去重后磁盘实有 **`91` 个文件**，逻辑总大小 **`6.88 MiB`** / `7,218,658 B`，按磁盘块 `du -sh` 显示 `7.2M`）；首屏静态 JS gzip 实测体积为：**`168.94 ~ 172.70 KiB`**（`student.html` `172,991 B`、`teacher.html` `176,678 B`、`admin.html` `176,845 B`，均远低于 `650 KiB` 门禁）。

---

## 3. R0：自动化质量门禁与基线验证

| 门禁 / 套件 | 结果 | 规模与关键指标 | 耗时 |
|---|---|---|---:|
| `bun run typecheck` (`tsc --noEmit` + `check:styles`) | PASS | `0` TS 错误，`0` 样式违规，`162/162` WCAG AA/AAA 对比度契约通过（3 门户 × 54） | `1.92s` |
| `bun run check:docs` | PASS | 全部本地 Markdown 相对链接有效 | `0.02s` |
| `bun run audit:shadcn` | PASS | `17/17` UI 原语均由 `@mui/material` 驱动，零残留 Radix 原语 | `0.01s` |
| `bun run audit:applicable` | PASS | 仅 2 条已记录的 `drizzle-kit` → `esbuild` 非适用 dev 告警（`1102341`, `1120680`） | `0.56s` |
| `bun run db:check` | PASS | Drizzle Schema 与迁移一致性通过 | `0.24s` |
| `storage:audit -- --verify-references` | PASS | `7` 条 DB 引用 `0` 缺失（磁盘共 `24` 文件，其余 `17` 个 `0.41 MiB` 中 `6` 个属于本地 `wenjuan_dogfood`、`11` 个为历史孤儿，`wenjuan_pg_dev` 同样仅引用这 `7` 个文件；全部保守未删） | `0.06s` |
| `bun run test:unit` | PASS | **`1,879 pass`**, `64 skip` (PG 集成测试), **`0 fail`**, `13,715,003` expects（`285` 文件） | `82.54s` |
| `bun run test:db` (`wenjuan_pg_test`) | PASS | **`64 pass`**, **`0 fail`**, `574` expects（`6` 个集成测试文件） | `7.59s` |
| `scripts/test-topic-compatibility.ts` | PASS | **`48` 工作流**, `2,253` 请求, **`6,346` 校验**, `8` 项浏览器端学生/教师表格对账, **`0 fail`** | `28.74s` |

---

## 4. R1：三端真实浏览器深度 Dogfood 测试

所有浏览器测试均使用独立 `agent-browser` 会话驱动真实 Chromium（`1280×800` 及 `1024×768` 最小桌面宽度），所有临时 `[Dogfood]` 组织/课题/任务/学生/公告均已清理完毕。

### 4.1 学生端全闭环（`S2602`、`P2604`、`S2606`、`H2501`）

- **已验证通过的核心路径**：登录自动预填与多账号隔离切换、跨班 URL 越权拦截、任务大厅 KPI/公告弹窗/状态筛选/优先级聚焦卡片、课题详情研究契约与 PDF 沙箱预览、**任务 1 五阶段三波次完整闭环**（Stage 1 问卷编辑/自动+手动绑定/刷新草稿恢复/强制 15 题受访者预填与改题失效 → Stage 2 四步样本量规划/SRS+系统+分层抽样/虚拟外业投放漏斗 → Stage 3 实时质检开关重算/诊断图表/调整计划智能提取 → Stage 4 问卷精简/代入实测重算/第 2 轮与第 3 轮波次切换 → Stage 5 六标签页分析/图表缩放与 SVG 导出/单变量与交叉表/168 行 UTF-8 BOM CSV 导出/大纲报告）、重开 Stage 4 级联告警与旧分析卡永久失效（`RK-A02`）、提交预览与冻结快照页、驳回返工/已批改加权得分/未开放与已过期深链守卫。
- **实机视觉与交互核验证据摘要**（Chromium `1280×800` & `1024×768`，0 Console 错误、0 横向溢出）：
  - **任务大厅**：MD3 Google Blue (`#0b57d0`) 主题、KPI 卡、公告分栏弹窗与优先级聚焦卡片渲染完整。
  - **Stage 2 首轮试投**：样本量规划、多方法抽样与虚拟外业投放漏斗无裁切展示。
  - **Stage 4 多波次迭代对比**：第 2 / 第 3 轮波次切换与对比卡实机验证（同步复现 **P2-7** `WaveDeltaScorecard` 漏传 `targetSampleSize` 致分母退化）。
  - **Stage 5 商务分析总览与森林图**：6 标签页分析、置信区间森林图、单变量/交叉表与规划档案实机验证（同步复现 **P2-9** 15 位原始方差、**P2-10** 顶部报错视口外遮挡与 **P3** 森林图 12 字标签硬截断）。
  - **冻结提交快照页**：提交预览与冻结结果快照渲染完整（同步复现 **P2-8** 实测 `s²` 错标 `总体方差 σ²`）。

### 4.2 教师端全流程（`T001` 张岚）

- **已验证通过的核心路径**：仪表盘 KPI/公告双层弹窗/`TeacherActiveTasksStructureCard` 双视角切换、班级与学生名册（前导零保留、大小写不敏感与跨班冲突查重、CSV 4 编码预览导入与带行号错误 CSV 导出、删除影响预览与清理）、**7 步主题向导从零建课**（60 行合成总体 CSV、自动推荐映射、`StudyContractEditor`、`VariableDictionaryEditor` 排序与缺失码排除、`stratum_differential` 分层差异拒访、附件沙箱预览、推荐题自动生成、权重校验、8 标签只读视图、发布两阶段冻结与复制草稿）、任务派发/UTC+8 延期/进度看板/删任务解锁主题、双栏批改（5 证据标签、405 行抽样 CSV 导出、草稿恢复、`保存并批改下一份`、驳回校验）与单次/批量 Excel 成绩导出（独立 `xlsx` 解析核验）。
- **实机视觉与交互核验证据摘要**（Chromium `1280×800` & `1024×768`，0 Console 错误、0 横向溢出）：
  - **教师端仪表盘**：Material Teal (`#006a71`) 主题、KPI 卡、活跃任务双视角卡及双层公告弹窗实机核验（同步复现 **P2-14** 公告列表按钮无键盘焦点环）。
  - **7 步主题向导 Step 3**：字段自动推荐映射与 `StudyContractEditor` 研究契约配置实机验证。
  - **任务进度看板**：进度图表与状态徽章实机对照（同步复现 **P3** “已提交”在图表用洋红 `chart-6` 而徽章用琥珀 `warning` 的色板分歧）。
  - **双栏批改工作台**：商业报告标签页、评分卡与样本规划快照实机核验（同步复现 **P2-8** 教师端 `s²` 错标 `σ²` 与 **P3** 试投质检 4 张卡 `3+1` 折行）。
  - **成绩导出与评分细则分析**：实机复现 **P2-3**（`n=2` 时 `总分均值 89.5 分` vs `总分中位数 89.4 分` 在 KPI 卡、直方图底部图例及 Tooltip 同步分歧）。

### 4.3 管理员端与跨门户 MD3 / 无障碍实测（`admin`）

- **已验证通过的核心路径**：登录页 `1280×800` → `320×568`（200% 缩放）无溢出重排、仪表盘 KPI/待批队列条/`AdminPlatformOverviewCharts` 零裁切、学期/教师/班级 CRUD 与非空/当前学期删除阻断、删除后卸载触发按钮焦点回落、公告脏关闭拦截及原始 HTML XSS 探针跨三端 0 执行净化、三门户 MD3 主色（`#0b57d0` / `#006a71` / `#523a8f`）、自托管 `Noto Sans SC` `400`/`600` 字体全加载（`fontsFailed: 0`）、`minHtmlFontSize: 14px`、`SkipLink` 与 `#root inert` 模态隔离。
- **实机视觉与交互核验证据摘要**（Chromium `1280×800`、`1024×768` 与登录页 `320×568`，0 Console 错误）：
  - **管理员端 MD3 登录页**：Indigo-Purple (`#523a8f`) 登录卡片在 `1280×800` 与 `320×568`（200% 缩放）下均无横向溢出与重叠。
  - **管理员端仪表盘与全平台概览图表**：KPI 卡片、待批队列与全平台概览图表零裁切渲染。
  - **学生 5 阶段实验弹窗**：实机复现 **P2-12**（`1280×800` 与 `1024×768` 下弹窗表格右侧 `最后更新` 时间戳均被裁切 `43px`）。
  - **公告富文本预览与教师端横幅渲染**：原始 HTML XSS 探针在编辑实时预览与跨门户顶部横幅渲染点均完全净化、0 脚本执行。

---

## 5. R2：独立统计学红队对账与对抗解析

由独立脚本（零导入 `src/domain/**`）直接从实机 API 拉取数据并用教科书公式复算，**全部 5 个内置案例（418/418 校验，230 项数值对比，最大相对误差 `1.027e-14`）及 55/55 定制对抗数据校验全部通过**：

| 场景 / 案例 | 核对指标 | 独立复算值 | 实机 API 值 | 相对误差 | 结果 |
|---|---|---|---|---:|---|
| 任务 1 奶茶（`N=240`, 均值） | SRS 估计 / FPC SE / `n_eff` (`n=48`) | `19.87708333333333` / `0.5695949342483121` / `48` | `19.877083333333335` / `0.569594934248312` / `48` | `1.95e-16` | PASS |
| 任务 1 奶茶（非比例分层） | 分层加权估计 / 合并精确 SE | `20.4959375` / `0.21653166420641234` | `20.4959375` / `0.21653166420641234` | `0.00e+0` | PASS |
| 任务 1 奶茶（系统抽样） | 系统估计 / 精确扫描线 SE（≠ SRS SE） | `20.69791666666666` / `0.1598751683171747` | `20.697916666666668` / `0.15987516831717308` | `1.02e-14` | PASS |
| 任务 3 SaaS（`N=32`, 含合法 0） | 普查 `n=N=32` SRS & 系统 SE / `n_eff` | `28.375` / `0` / `32` | `28.375` / `0` / `32` | `0.00e+0` | PASS |
| 任务 4 电商会员（`N=200`, 比例） | 分层比例 / 精确 SE；差异拒访事后分层校准 | `0.429054054...` / `0.01907609...`; 校准 `0.49183455...` | 完全一致 | `7.90e-16` | PASS |
| 任务 6 生鲜 PPS（`N=96`, 必选 PPS） | πPS Hájek 估计 / 精确 SE；CSV `π_i` 与 `w_i`；校准 | `13.45747208...` / `0.09862507...`; `Σπ=88` | `max\|Δπ\|=1.11e-16`, `max\|Δw\|=4.44e-16` | `3.10e-15` | PASS |
| 任务 8 电动车（`N=360`, `K=4` 共振） | Wave 1 整数 `K=4` 精确 SE vs SRS SE；Wave 2 分数 `360/83` | `K=4` SE `0.141066...` (SRS `0.045395...`); 分数 SE `0.056500...` | 完全一致（无 SRS 冒充） | `1.84e-15` | PASS |
| 定制对抗数据 | PPS 必选单元剥离（`π=1`）；ST-B7 周期向量；空回收层校准 fail-closed；`1e12+1..10` 大偏置方差；`__proto__`/`constructor` 列名与值；首尾空格列名；公式注入 CSV 导出；非法编码/越界/伪造 `samplingResults` | 全部精确匹配或按契约拒绝（`400`/`409`/`413`） | 全部通过，零 500 | `≤ 1.07e-15` | PASS |

---

## 6. R3：安全、越权、会话卫生与并发压测

| 类别 | 实测探针 | 实际结果 | 判定 |
|---|---|---|---|
| **HTTP 安全头与下载** | HTML / 静态资产 / API / 模板 / 附件预览（`?mode=preview`）与字节 `Range`（`206`/`416`） | 6 项 `SECURITY_HEADERS` 全覆盖；PDF 预览含 `CSP: sandbox; default-src 'none'`；DOCX 强转 `attachment`；`Range` 精确 | PASS |
| **路由方法与路径穿越** | 5 类错误 HTTP 方法、`HEAD /me`、12 种 `curl --path-as-is` 穿越探针 | 全部返回 `405`+`Allow` / `200(0B)` / `400`或`404`，零文件泄漏 | PASS |
| **恶意上传与载荷边界** | `.svg`、伪装 `.pdf`/`.png`、300B 中文文件名、JSON `>256 KiB`、`\u0000`/raw NUL、非对象 JSON、非空错误 `Content-Type` | 恶意文件 `400`；长中文名安全处理；`413`/`400`/`415` 全精确 | PASS |
| **CSRF 防护** | 显式跨站 `Sec-Fetch-Site`、错误 `Origin`/`Referer`、伪造 `X-Forwarded-*` → `403`；**但省略全部 3 个头发送 `PUT`/空体 `POST`/带 `multipart` 体的 `POST` 返回 `200`** | 显式跨站拦截有效；**无来源头请求放行（P2-1）** | **PARTIAL (P2)** |
| **富文本 XSS 净化** | `<script>` / `<img onerror>` / `<svg onload>` / `javascript:` 写入问卷/报告/主题描述/公告 | 问卷/报告/主题描述服务端 `sanitize-html` 净化；公告 4 处渲染点全净化（0 执行） | PASS |
| **鉴权、RBAC 与 IDOR** | 17 项跨角色越权 + 16 项学生水平越权 + 28 项教师水平越权 + 7 项存在性预言机一致检测 | 全部阻断且无存在性差异泄漏 | PASS |
| **会话卫生** | `X-Expected-User-Id` / `?expected_user_id` 冲突、登出即失效且不影响新会话 | 精确返回 `409 SESSION_CHANGED` 与 `401` | PASS |
| **并发、乐观锁与幂等** | 12 并发 `GET /experiment`、双并发同版本 `observedVersion`、5 并发同 `requestId` 写入与改载荷冲突、过期 `expectedImpact` 删除、3 并发 `PUT /variables` | 单行原子创建、`1×200 + N×409`（`VERSION_CONFLICT` / `REQUEST_CONFLICT` / `DELETION_IMPACT_CHANGED` / `VARIABLE_REVISION_CONFLICT`）并经 PG 落库复核 | PASS |

---

## 7. 完整缺陷清单（全部经二次独立源码 + 实机确认）

### 7.1 P2 级缺陷（共 14 项，14/14 CONFIRMED）

#### 安全与统计核心（3 项）

| # | 类别 | 核验结论 | 问题摘要与精准定位 | 复现、扩面与影响 | 建议修复 |
|---|---|---|---|---|---|
| **P2-1** | 安全 / CSRF 纵深防御 | `CONFIRMED`（扩面） | 写接口在请求**省略 `Origin`、`Referer`、`Sec-Fetch-Site`** 时直接放行；空体 `POST` 因 Bun `req.body === null` 跳过 `Content-Type` 检查，且全局放行 `multipart/form-data`<br>定位：[http.ts](../src/server/http.ts#L51-L77)、[http.ts](../src/server/http.ts#L280-L283) | 实机复测（`T002`）：不带来源头的 `PUT /api/teacher/topics/:id`、无体 `POST .../copy`（甚至携带 `application/x-www-form-urlencoded` + `Content-Length: 0`）、及非上传接口 `POST .../copy` 携带 `multipart/form-data`（`-F a=1`）均返回 **`200 OK`** 并落库（`multipart/form-data` 绕过的写库副作用集中在无体变更接口，如 `topics/:id/copy`、`logout`、`reset-password`、`publish`/`unpublish`、`semesters/:id/current`；调用 `parseBody` 的接口仍返回 `400 INVALID_JSON`）。因会话 Cookie 含 `SameSite=Lax` 且现代浏览器会发 `Origin`/`Sec-Fetch-Site`，维持 P2 纵深缺口（[SECURITY.md](../SECURITY.md) 未记录）。 | 对带会话 Cookie 的变更请求强制要求 `Sec-Fetch-Site: same-origin`、合法 `Origin`/`Referer` 或自定义防 CSRF 头；仅对明确的文件上传路由允许 `multipart/form-data`。 |
| **P2-2** | 统计 / 教学逻辑（S2） | `CONFIRMED`（扩面） | 分层抽样时 `chosenStratumField` 遮蔽 `fieldworkConfig.stratumField`，导致跨层校准分支成为不可达死代码，且同步掩盖 Stage 3 分层应答偏倚诊断<br>定位：[diagnostics.ts](../src/domain/fieldwork/diagnostics.ts#L602-L656)、[L844-L863](../src/domain/fieldwork/diagnostics.ts#L844-L863) | `L602` 使用 `normalizedStratifyBy ?? config.stratumField`，导致 `L857`（`normalizedStratifyBy !== chosenStratumField`）恒为假（死分支最早引入于 `00f202c` 并在 `a286bdb` 沿用维护，证实作者原意支持跨层校准），同时驱动 Stage 3 分层应答率诊断表（`L611-L656`，`strata`/`maxStratumBiasPp`）也改按副变量展示。**波及 `topicA`/`topicC` 关联任务（开放任务 1、4 及历史/未开放任务 2、5）**：任务 1（差异拒访=`会员等级`）改按 `城市线级` 分层抽样时，`cleaned_design === nonresponse_calibrated = 20.2877`，掩盖了 `会员等级` 拒访偏差。50 种子独立蒙特卡洛（`n=60`）实证：50/50 次退化相等，而跨层按 `会员等级` 校准平均偏差降低 **8.4×**（`+0.0748` vs `+0.6249`）、MAE 降低 **4.0×**（`0.1804` vs `0.7205`）。 | 在 `stratum_differential` 预设下优先以 `config.stratumField` 作为事后分层校准（及偏倚诊断）维度，使 `L857-L863` 跨层校准路径生效并补齐对应单测。 |
| **P2-3** | 统计展示 / 浮点精度 | `CONFIRMED`（扩面） | 教师端成绩导出在 `n = 2`（`[88.10, 90.80]`）时显示 **`总分均值 89.5 分` vs `总分中位数 89.4 分`**<br>定位：[export.ts](../src/teacher/routes/export.ts#L182-L183)、[GradeExport.tsx](../src/teacher/pages/GradeExport.tsx#L162-L169)、[PortalAnalyticsCharts.tsx](../src/components/charts/PortalAnalyticsCharts.tsx#L1028-L1165) | 实机 `GET /api/teacher/grade-export/analytics?classId=1&topicId=4` 返回 `average: 89.45`、`median: 89.44999999999999`（PG `percentile_cont(0.5)` 在 `float8` 下差 1 ULP）。虽图表标线合并为 `89.5`（`L923,948`），但 KPI 卡（`89.5` vs `89.4`）、`GradeScoreHistogramCard` 底部图例（`总分均值 89.5 分` vs `总分中位数 89.4 分`，`L1149,1159`）及悬浮 Tooltip（`L1028-1029`）均输出分歧值，违背基础统计常识。 | 服务端 SQL 对 `avg` 与 `percentile_cont` 统一经 `round(...::numeric, 2)` 消除 1 ULP 分歧；若需避免 JS `float64.toFixed(1)` 对部分 `.x5` 值（如 `85.15`）的二进制舍入误差，应进一步在 SQL 或展示层按十进制舍入至 1 位小数。 |

#### 学生端与共享组件功能/口径缺陷（8 项）

| # | 类别 | 核验结论 | 问题摘要与精准定位 | 复现、扩面与影响 | 建议修复 |
|---|---|---|---|---|---|
| **P2-4** | 功能缺失 | `CONFIRMED`（扩面） | `VariableBindingDialog` 全 UI 无「解除关联 / 不关联」入口（**波及 Stage 1 与 Stage 4**）<br>定位：[VariableBindingDialog.tsx](../src/components/questionnaire/VariableBindingDialog.tsx#L208-L234)、[QuestionnaireDesign.tsx](../src/student/pages/stages/QuestionnaireDesign.tsx#L695-L761)、[AdaptiveRefinementStage.tsx](../src/student/pages/stages/AdaptiveRefinementStage.tsx#L1055-L1118) | Stage 1 与 Stage 4 绑定变量后点击 `修改关联`/`改绑`，弹窗仅列兼容变量及 `取消`/`确认关联`，无解绑按钮；仅改动题干导致 `questionSignature` 变化时才会被动清空。 | 在 `VariableBindingDialog` 增加 `解除关联` 按钮或下拉首项 `不关联`。 |
| **P2-5** | 表单校验 | `CONFIRMED`（扩面/细化） | 均值课题（`estimationType === "mean"`）下 `min={0.1} step={0.5}` 将常规误差值 `1.0`/`1.5`/`2.0`/`3.0` 标为 `:invalid`（**波及 Stage 2 与 Stage 4**）<br>定位：[PilotWaveStage.tsx](../src/student/pages/stages/PilotWaveStage.tsx#L86)、[L486-L499](../src/student/pages/stages/PilotWaveStage.tsx#L486-L499)；[AdaptiveRefinementStage.tsx](../src/student/pages/stages/AdaptiveRefinementStage.tsx#L208)、[L1208-L1221](../src/student/pages/stages/AdaptiveRefinementStage.tsx#L1208-L1221) | 均值模式下 HTML5 步进网格锚定于 `0.1 + 0.5k`（比例模式下 `min={1}`，默认值 `8`/`5` 合法），导致两阶段均值默认值（`3`/`2`）与常见值均触发 `validity.stepMismatch` 并破坏方向键步进。**核验细化**：因两页均未包裹 `<form>` 且按钮为 `type="button"`，[input.tsx:21](../src/components/ui/input.tsx#L21) 使用 `aria-invalid` 样式，故**不会阻断保存**，但默认值即违反原生约束。 | 两处统一改为 `step="any"` 或 `step="0.1"`。 |
| **P2-6** | 统计口径不一致 | `CONFIRMED`（扩面） | Stage 4 一键代入首轮实测值硬编码优先 `simple`，与 Stage 3 从 `stratified` 提取的调整计划数值矛盾，且可能跨方法混拼 NRR 与 `s²`<br>定位：[FieldworkDiagnosticsStage.tsx](../src/student/pages/stages/FieldworkDiagnosticsStage.tsx#L84-L250)、[AdaptiveRefinementStage.tsx](../src/student/pages/stages/AdaptiveRefinementStage.tsx#L128-L143)、[L418-L433](../src/student/pages/stages/AdaptiveRefinementStage.tsx#L418-L433) | Stage 3 智能提取基于用户当前所选 `selectedMethod`（未存入 `AdjustmentPlan`），而 Stage 4 硬编码 `["simple","stratified","systematic","pps"]`（同步影响 NRR、`s²`、参考成本及 `WaveDeltaScorecard` 首轮基线）。且 `wave1Diag`（`L128-134`）与 `verifiedEmpiricalVariance`（`L136-143`）各自独立遍历，当 `simple` 无正方差时会静默混用 `simple` 的 NRR/成本与 `stratified` 的 `s²`。 | 在 `AdjustmentPlan` 或 Stage 4 明确记录/选择首轮参考方法，统一 NRR、`s²`、成本与波次基线的来源方法。 |
| **P2-7** | 指标分母不一致 | `CONFIRMED`（扩面/正名） | `WaveDeltaScorecard` 的 `有效样本达标度` 在 Stage 4 实时视图漏传 `targetSampleSize`，即使未达标也恒报 `100`<br>定位：[WaveDeltaScorecard.tsx](../src/components/charts/WaveDeltaScorecard.tsx#L51-L59)、[L103-L108](../src/components/charts/WaveDeltaScorecard.tsx#L103-L108)；[AdaptiveRefinementStage.tsx](../src/student/pages/stages/AdaptiveRefinementStage.tsx#L868) vs [L923](../src/student/pages/stages/AdaptiveRefinementStage.tsx#L923) | `AdaptiveRefinementStage.tsx:868` 是全仓唯一漏传 `targetSampleSize` 的直接调用点（退化为 `Math.max(1, firstValid, finalValid)`），导致同一页面内在当前波次卡（`L868`）报 `50→100`，而在历史波次 `WaveLoopSnapshot`（`L923`）、Stage 5、结果页与教师批改页均按目标 `62` 报 `41.9→83.9`。 | 在 `AdaptiveRefinementStage.tsx:868` 传入计划目标有效样本量 `targetSampleSize`。 |
| **P2-8** | 统计标签错误（**跨门户**） | `CONFIRMED`（**重大扩面**） | `SamplePlanSnapshot` 忽略 `varianceSource`，将首轮实测 `s²` 错标为 `总体方差 σ²`（**同步波及学生结果页、教师批改页、Stage 2/4 检查弹窗与 Stage 5 档案**）<br>定位：[SamplePlanSnapshot.tsx](../src/components/SamplePlanSnapshot.tsx#L44-L46)、[SubmissionDetail.tsx](../src/student/pages/SubmissionDetail.tsx#L235)、[GradingDetail.tsx](../src/teacher/pages/GradingDetail.tsx#L255)、[ExperimentLayout.tsx](../src/student/pages/ExperimentLayout.tsx#L462-L486)、[analysis-params-panels.tsx](../src/student/pages/stages/analysis-params-panels.tsx#L254-L256) | `normalizeSamplePlanData`（`sample-plan-display.ts:60`）已保留 `varianceSource`，仅 `ImmersiveReportPreview`（`L231-240`）和 `SubmissionPreview`（`L330-336`）正确区分标签。实机复核学生 `/student/task/1/result` **与教师 `/teacher/grading/10`** 均把实测 `s²=15.9348` 错标为 `总体方差 σ²: 15.9348`（真实总体 `σ²=19.39`），直接误导教师批改判断。 | 在共享 `SamplePlanSnapshot.tsx` 与 `analysis-params-panels.tsx` 中统一根据 `varianceSource` 渲染准确方差标签。 |
| **P2-9** | 数值格式化 | `CONFIRMED`（扩面） | Stage 5 `规划与抽样档案` 原始输出 15 位小数 `float64` 方差<br>定位：[analysis-params-panels.tsx](../src/student/pages/stages/analysis-params-panels.tsx#L254-L256)（另见未挂载旧组件 `EnhancedMetricsCard.tsx:49`、`DomainEstimationManager.tsx:243,416`） | 直接渲染 `String(samplePlan.populationVariance)`，实机复核 `S2602` 任务 1 显示 `15.934846153846152`，`S2608` 任务 6 显示 `22.89765516493055`。 | 统一复用 [formatSamplePlanNumber](../src/student/experiment/sample-plan-display.ts#L102-L106)（6 位有效数字 `toPrecision(6)`，与 `SamplePlanSnapshot` / `ImmersiveReportPreview` 保持一致）。 |
| **P2-10** | 交互反馈 | `CONFIRMED`（细化） | Stage 5 单变量/交叉表报错横幅挂载于卡片顶部视口外，点击底部提交按钮无可见反馈<br>定位：[UnivariateWorkspace.tsx](../src/student/components/UnivariateWorkspace.tsx#L296-L336)、[L534-L554](../src/student/components/UnivariateWorkspace.tsx#L534-L554) | 实机在 `S2608` 任务 6 复测：`1024×768` 下卡片高 `656px` 超过粘性导航下方可视区 `627px`，点击底部提交触发加权缺失阻断时报错条位于 `y = -203px`；`1280×800` 下滚动超过 `y≈220` 即被粘性导航遮挡，无 `scrollIntoView` 或 Toast。 | 报错时自动 `scrollIntoView` 至错误横幅，或在提交按钮旁同步给出可见提示。 |
| **P2-11** | 演示种子内容错配 | `CONFIRMED`（全面核实） | 任务 1 学生端附件 `课题说明与数据规范.pdf` 实为**教师端**数据上传指南<br>定位：[default.ts](../src/db/seeds/default.ts#L491-L533)、[L1071](../src/db/seeds/default.ts#L1071) | 核实全部 5 个预置课题附件：仅任务 1 含 2 个附件，其中 `id=1` `课题说明与数据规范.pdf`（`702,447 B`）与 `public/templates/数据上传规范.pdf` 字节完全一致（标题 `教师端 · 2026-12 / 总体数据上传规范`）；`id=2` `调查问卷设计规范与模板.docx` 确为学生端文档；课题 2–5 无预置附件。注意：仓内 `public/templates/调查问卷设计规范与模板.pdf` 与附件 2（`.docx`）正文内容相同，直接替换会造成两份附件内容重复。 | 为任务 1 编写/提供独立的学生版课题说明 PDF，或在 `default.ts:492` 移除错配的教师端指南并避免与附件 2 重复。 |

#### 管理员端与跨门户视觉/无障碍缺陷（3 项）

| # | 类别 | 核验结论 | 问题摘要与精准定位 | 复现、扩面与影响 | 建议修复 |
|---|---|---|---|---|---|
| **P2-12** | 布局裁切 | `CONFIRMED` | 管理员端学生 5 阶段实验弹窗在 **`1280×800` 与 `1024×768`** 下右侧 `最后更新` 时间戳均被裁切 `43px`<br>定位：[StudentManagement.tsx](../src/admin/pages/StudentManagement.tsx#L435-L495)、[table.tsx](../src/components/ui/table.tsx#L107) | 实机在双分辨率复测 `陈晨 (S2606)`：弹窗 `768px`、表格容器 `716px`、实际表格 `759px`（`+43px`），因 `TableCell` 默认 `whitespace-nowrap` 且 `L483` 任务名单元格未覆写 `whitespace-normal`（主表 `L336,L340` 已覆写），`2026/12/06 15:53` 被截为 `2026/12/06 1`。 | 为 `L483` 添加 `whitespace-normal` 换行或截断加 Tooltip，或放宽弹窗至 `max-w-4xl`。 |
| **P2-13** | 无障碍 WCAG 2.4.2 | `CONFIRMED`（扩面） | 管理员端未匹配路由显示错误的 `document.title`，且 `/admin/semester/typo` 连带导致页面 `<h1>` 也错显为 `学期管理`<br>定位：[document-title.ts](../src/lib/document-title.ts#L7-L38)、[AdminApp.tsx](../src/admin/AdminApp.tsx#L98-L103)、[L172-L180](../src/admin/AdminApp.tsx#L172-L180)、[TeacherApp.tsx](../src/teacher/TeacherApp.tsx#L79) | 实机复核：`/admin/non-existent-route` 标题为 `首页概览`；`/admin/semester-typo` 因 `L32` `startsWith("/semester")` 误匹配标题为 `学期管理`；`/admin/semester/typo` 更命中 `AdminApp.tsx:101` `startsWith("${item.path}/")`，使 **`document.title` 和 `<h1>` 双双错显 `"学期管理"`**（下方显示 `<AdminNotFound>`）。学生/教师端因 `*` 重定向 `/` 实机无 404，但 `getTeacherDocumentTitle`（`L22-26`）与 `TeacherApp.tsx:79` 的 `<h1>` 标题匹配同样使用松散 `startsWith`。 | `document-title.ts`、`AdminApp.tsx` 与 `TeacherApp.tsx` 改用精确路径/正则匹配，未命中一律返回 `页面未找到`。 |
| **P2-14** | 无障碍 WCAG 2.4.7 / 1.4.11 | `CONFIRMED`（正名/细化） | 教师端仪表盘公告弹窗列表按钮移除键盘焦点轮廓，仅余 `1.07:1` 极低对比度浅灰底色（且漏写 `type="button"`）<br>定位：[Dashboard.tsx](../src/teacher/pages/Dashboard.tsx#L232-L292)（核心：`L250`） | 实机 Tab 复测 `L250`：`outline: 1px none`、`boxShadow: none`、背景 `#ffffff→#f5f7fb`（对比度 `1.07:1`）。**跨门户核实**：这是三端**唯一**剥离焦点轮廓的公告弹窗（学生端 `TaskHall.tsx:703,730` 具备清晰 `2px` 蓝环，管理员端 `Dashboard` 为内联卡片且 `AnnouncementManagement` 焦点环完好）。**修正初版表述**：教师端实为两层堆叠单栏弹窗（非分栏）；缺少 `fallbackFocusRef` 属防御性规范，因触发按钮未卸载，实机 Esc 关闭可正常回焦。 | 为 `Dashboard.tsx:250` 补上 `type="button"` 与 `focus-visible:ring-2 focus-visible:ring-ring`，并可顺手补 `fallbackFocusRef`。 |

---

### 7.2 P3 级打磨与体验优化项（共 19 项 + 2 边缘交互，全部 CONFIRMED）

#### 学生端（6 项 + 2 边缘交互）
1. **粘性子栏左右 0px 内边距**（[ExperimentLayout.tsx](../src/student/pages/ExperimentLayout.tsx#L286-L314)）：内层容器仅设 `py-2` 未设 `px`，实测 `1280×800` 与 `1024×768` 下右侧 `剩余 XX 天` **及左侧首阶段胶囊**均紧贴边框（`0px`）。
2. **`ConfidenceIntervalPlot` Y 轴硬编码截断**（[ConfidenceIntervalPlot.tsx](../src/components/charts/ConfidenceIntervalPlot.tsx#L236-L246)、[axis-label.ts](../src/components/charts/axis-label.ts#L1-L25)）：并非视口宽度问题，而是硬编码 `disambiguateAxisLabels(..., 12)` 导致 4 条 18–22 字标签中的 3 条在**所有分辨率与全端（含教师批改页）**无条件出现省略号。
3. **修改密码错误文案不随重新输入清除（跨三门户）**（[Profile.tsx](../src/student/pages/Profile.tsx#L58-L60)、[usePasswordChange.ts](../src/hooks/usePasswordChange.ts#L60-L62)）：学生资料页输入满足全部 6 项强度绿勾后旧错误仍残留直至再点提交；共享 `usePasswordChange.ts` 的 `setField` 同样未调用 `clearError`，波及三端头部修改密码弹窗。
4. **分层分配对比弹窗重复标题且不预选主研究目标**（[StratifiedSamplingTab.tsx](../src/student/components/StratifiedSamplingTab.tsx#L550-L564)、[StratifiedAllocationComparison.tsx](../src/student/components/StratifiedAllocationComparison.tsx#L69-L142)）：Stage 2 与 Stage 4 弹窗标题/副标题均垂直重复 2 遍，且未传入课题主目标变量导致需手动再选一次下拉框。
5. **漏斗行标题重复编号 + 字典下拉框固定误显 `· 含缺失定义`**（[FieldworkFunnelChart.tsx](../src/components/charts/FieldworkFunnelChart.tsx#L372)、[QuestionEditor.tsx](../src/components/questionnaire/QuestionEditor.tsx#L511-L518)、[dictionary.ts](../src/domain/variables/dictionary.ts#L79)）：漏斗辅助行标题为 `阶段 1：1. 入样发放邀约`；`QuestionEditor`（非 `AddQuestionDialog`）在 `label === field` 时重复拼接，且因词典默认写入 `missing: [null]`，`variable.missing.length > 0` 使 100% 分类变量即使无缺失编码也后缀 `· 含缺失定义`。
6. **学生公告弹窗日期格式不一致 + 任务 1 摘要重复标题**（[TaskHall.tsx](../src/student/pages/TaskHall.tsx#L225-L227)、[L714-L738](../src/student/pages/TaskHall.tsx#L714-L738)、[happiness-topic.ts](../src/db/seeds/happiness-topic.ts#L5)）：左侧列表 `12/03 15:53`（补零）vs 右侧详情 `2026/12/3 15:53:45`（不补零带秒）；任务 1 描述以同名 `<h2>` 开头，在任务卡与聚焦卡均与标题重复。
- *已确认边缘交互（2 项）*：① [AdaptiveRefinementStage.tsx](../src/student/pages/stages/AdaptiveRefinementStage.tsx#L637-L661) 点击 `追加第 3 轮进阶微调` 无二次确认且后端无撤销路由，点击即锁定完成按钮直至第 3 轮走完；② [UnivariateWorkspace.tsx](../src/student/components/UnivariateWorkspace.tsx#L239-L243) `toggleReference` 基于闭包数组直接 `setAnalysisReferences`（未用函数式更新），同一渲染帧双击两张卡会丢失前一次勾选。

#### 教师端（6 项）
1. **删除/重置学生弹窗省略姓名学号**（[StudentConfirmDialog.tsx](../src/teacher/components/StudentConfirmDialog.tsx#L39-L51)、[StudentManagement.tsx](../src/teacher/pages/StudentManagement.tsx#L442-L452)）：父组件已传入完整 `student` 对象，但弹窗硬编码“该学生”且高影响删除无额外确认门槛。
2. **批量导入完成后仍保留可点击的 `开始导入`**（[StudentImportDialog.tsx](../src/teacher/components/StudentImportDialog.tsx#L145-L150)）：导入完成后 `importFile` 未清空，`开始导入` 按钮仍可用且关闭按钮仍写 `取消`。
3. **向导附件与提交按钮守卫细节**（[TopicWizardDialog.tsx](../src/teacher/components/TopicWizardDialog.tsx#L1726-L1750)、[L2156-L2158](../src/teacher/components/TopicWizardDialog.tsx#L2156-L2158)、[TopicManagement.tsx](../src/teacher/pages/TopicManagement.tsx#L462-L481)、[TaskExtendDialog.tsx](../src/teacher/components/TaskExtendDialog.tsx#L29-L77)、[StudentAddDialog.tsx](../src/teacher/components/StudentAddDialog.tsx#L9-L82)）：Step 5 附件无大小/预览且单击即删无确认；Step 7 权重非法时 `完成` 按钮未禁用（点击由客户端拦截至内联 `role="alert"`）；`TaskExtendDialog` 选早于原截止时间时 `确认延长` 未禁用（由服务端拦截）；`StudentAddDialog` 服务端冲突仅弹 Toast 无内联错误。
4. **变量字典只读态与锁定态残留可编辑文案**（[VariableDictionaryEditor.tsx](../src/teacher/components/VariableDictionaryEditor.tsx#L202-L206)）：在 `TopicViewDialog`（`readOnly`）与已发布主题（`locked`）中仍显示“可调整顺序；缺失编码会在确认时排除”及禁用排序按钮。
5. **`DatetimePicker24` 存在英文 `aria-label`**（[DatetimePicker24.tsx](../src/components/DatetimePicker24.tsx#L4)、[L154-L173](../src/components/DatetimePicker24.tsx#L154-L173)）：`L4` 从 `"date-fns/locale"` 导入了不含 `labels` 的 `zhCN`（`react-day-picker@9.14.0` 已在 `"react-day-picker/locale"` 内置含完整中文 `labels` 的 `zhCN`）且 `<DayPicker>` 未显式传 `labels`，实测 4–5 处英文无障碍标签（`Navigation bar`、`Go to the Previous/Next Month`、`Today, ...`、`..., selected`）。
6. **批改页 3+1 折行与进度/导出状态色板不一致**（[GradingDetail.tsx](../src/teacher/pages/GradingDetail.tsx#L243-L252)、[WaveDeltaScorecard.tsx](../src/components/charts/WaveDeltaScorecard.tsx#L348)、[PortalAnalyticsCharts.tsx](../src/components/charts/PortalAnalyticsCharts.tsx#L53-L154)、[L718](../src/components/charts/PortalAnalyticsCharts.tsx#L718)、[L1604](../src/components/charts/PortalAnalyticsCharts.tsx#L1604)、[TaskProgressDetail.tsx](../src/teacher/pages/TaskProgressDetail.tsx#L22-L32)）：`WaveDeltaScorecard.tsx:348` 使用 `minmax(min(100%,10.5rem),1fr)`，在 `528–707px` 容器宽（如 `GradingDetail` 试投质检页 `624px` 区域）下 4 张绿色卡必然按 `3+1` 折行留 2 空槽；`TaskProgressDetail` 中“已提交”在图表用洋红（`chart-6`）而徽章用琥珀（`warning`），同类色板分歧也存在于 `stage1`/`stage5` 及导出漏斗 vs 教师仪表盘。

#### 管理员端（3 项）
1. **不存在的数字 `?classId=99999` 触发空白下拉与矛盾文案**（[StudentManagement.tsx](../src/admin/pages/StudentManagement.tsx#L95-L98)、[L156-L157](../src/admin/pages/StudentManagement.tsx#L156-L157)、[L211-L240](../src/admin/pages/StudentManagement.tsx#L211-L240)、[L269-L282](../src/admin/pages/StudentManagement.tsx#L269-L282)）：非数字 `?classId=abc` 可回退 `全部班级`，但 `?classId=99999` 不仅令下拉框空白，还使 KPI 显示 `当前筛选班级: 全部班级`、副标题显示矛盾的 **`全部班级 · 共 0 名学生`** 且仍显示 `清除筛选` 按钮。
2. **管理员与教师页面（表格、卡片与公告弹窗）混用 3 种 UTC+8 日期格式**（[SemesterManagement.tsx](../src/admin/pages/SemesterManagement.tsx#L202)、[TeacherManagement.tsx](../src/admin/pages/TeacherManagement.tsx#L153)、[ClassManagement.tsx](../src/admin/pages/ClassManagement.tsx#L177)、[teacher/ClassManagement.tsx](../src/teacher/pages/ClassManagement.tsx#L149)、[TopicManagement.tsx](../src/teacher/pages/TopicManagement.tsx#L659)、[Dashboard.tsx](../src/teacher/pages/Dashboard.tsx#L258-L278) 等）：混用补零 `YYYY/MM/DD [HH:mm]`、不补零 `YYYY/M/D` 与不补零带秒 `YYYY/M/D HH:mm:ss`。
3. **管理员仪表盘当前学期徽章邻接全平台汇总数**（[PortalAnalyticsCharts.tsx](../src/components/charts/PortalAnalyticsCharts.tsx#L1942)、[L2126-L2139](../src/components/charts/PortalAnalyticsCharts.tsx#L2126-L2139)、[admin/Dashboard.tsx](../src/admin/pages/Dashboard.tsx#L50-L54)）：`2026-2027-1` 徽章与当前学期 KPI 紧贴跨学期总计数（4 班 20 人包含历史学期 1 班 4 人），仅靠图表副标题说明“全平台”。

#### 后端安全与语义（4 项）
1. **公告入库未调用 `canonicalizeRichTextHtmlForStorage()`**（[management.ts](../src/admin/routes/management.ts#L507-L566)）：虽全端 4 处已存公告展示点与编辑器实时预览（共 5 处 `<RichTextContent>`）均已净化且基线版本的 `docs/TESTER_RISK_CHECKLIST.md:187` 已登记该现状，仍建议入库端与其余富文本对齐。
2. **`isDeletionImpact()` 忽略额外未知字段**（[deletion-impact.ts](../src/teacher/deletion-impact.ts#L17-L23)）：无安全影响（核心 3 键严格比对），仅属入参严格度打磨。
3. **未开放任务状态码不统一与 `/templates/:name` 缺少缓存头**（[task-timing.ts](../src/student/experiment/task-timing.ts#L7-L21)、[saved-analysis-service.ts](../src/student/experiment/saved-analysis-service.ts#L140-L141)、[src/index.ts](../src/index.ts#L166-L193)）：`experiment.ts` 中 10 处路由对未开放任务返回 `400 TASK_NOT_OPEN`，而 `saved-analysis-service.ts:140-141` 已映射为 `409 TASK_DEADLINE`（建议统一语义状态码）；`/templates/:name` 具备全部 6 项安全头但缺少显式 `Cache-Control`。
4. **`DEMO_MODE=1` 预填凭据边界**（[scripts/build.ts](../scripts/build.ts#L40-L124)、[prefill-credentials.ts](../src/lib/prefill-credentials.ts#L8-L13)）：二次核验确认 `build:demo` 产物中**三门户 chunk 均按预期内嵌了演示预填凭据**（学生 `S2601` 在 `chunk-z7wbjq0v.js`、教师 `T001` 在 `chunk-fxesbks0.js`、管理员 `admin123` 在 `chunk-w021phcz.js`），非 demo `build` 门禁已强制清零并校验全部 3 项，再次印证 `DEMO_MODE=1` 严禁暴露公网。

---

## 8. 建议修复路线图

1. **第一批（统计准确性与安全加固，最高优先级）**：
   - **P2-2**（`diagnostics.ts` 修复跨层外业校准与 Stage 3 偏倚诊断死代码，消除 `topicA`/`topicC` 分层退化）、**P2-3**（`export.ts` 十进制舍入修复 `n=2` 均值/中位数分歧）、**P2-8**（`SamplePlanSnapshot` + `analysis-params-panels` 修复学生端与教师批改页 `s²` 错标 `σ²`）、**P2-9**（复用 `formatSamplePlanNumber` 格式化 15 位原始方差）、**P2-1**（`http.ts` 补齐缺失来源头的 CSRF 校验与 `multipart` 路由收口）。
2. **第二批（学生端高频教学体验与种子修复）**：
   - **P2-4**（`VariableBindingDialog` 增加解绑，同步修 Stage 1/4）、**P2-5**（Stage 2/4 均值误差改 `step="any"`）、**P2-6**（Stage 4 统一首轮代入方法与来源标注）、**P2-7**（`AdaptiveRefinementStage.tsx:868` 补传 `targetSampleSize`）、**P2-10**（`UnivariateWorkspace` 报错自动滚动可见）、**P2-11**（修复任务 1 错配的教师端指南 PDF 且避免与附件 2 重复）。
3. **第三批（视觉、无障碍与高性价比 P3 收口）**：
   - **P2-12**（管理员学生实验弹窗裁切）、**P2-13**（`document-title.ts`、`AdminApp.tsx` 与 `TeacherApp.tsx` 路径精确匹配）、**P2-14**（教师公告弹窗焦点环），连带处理高收益 P3（学生删除弹窗展示姓名学号、三端修改密码清除旧报错、统一日期格式、改用 `react-day-picker/locale` 中文化日历 `aria-label`、`ConfidenceIntervalPlot` 放宽 12 字截断）。
