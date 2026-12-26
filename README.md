# 商务统计虚拟仿真系统

教师上传一张完整的教学总体表，学生设计问卷、抽样并模拟发放，最后用回收数据回答一个商业问题。例如，估计 240 名青年消费者的平均幸福感，并解释漏答和样本构成怎样影响商圈补贴建议。教师可以把每轮结果与已知总体对照，再按问卷、过程和报告评分。

**仅面向受信任教学内网，单实例部署，桌面浏览器最低 1024×768。** 时间按中国标准时间（UTC+8）展示。学生可以重抽和导出样本，上传前必须合成或充分脱敏整张表，含标识符和辅助列。

## 入口与范围

| 入口 | 路径 | 用途 |
| --- | --- | --- |
| 学生端 | `/student` | 五阶段多波次商业调研闭环、质检清洗、客群交叉分析与决策报告 |
| 教师端 | `/teacher` | 商业案例模板、虚拟投放参数、任务分配、闭环轨迹批改与导出 |
| 管理端 | `/admin` | 学期、教师、班级、学生与全局公告治理 |

第一次上课可从[教学指南](docs/TEACHING.md)开始。要演示完整流程，可在[六个内置案例](docs/DEMO_EXPERIMENT_CATALOG.md)中选青年幸福感或茶饮定价从头做，再看副班的已批改样例。一次实验有五个阶段、2–4 轮发放。学生可比较简单随机、系统、按规模成比例（PPS）和分层抽样；每个模板决定哪些方法启用、哪些必做。

每个课题只有一个主要目标：数值均值或指定类别的比例。**邀请名单、原始回收、质检后答卷和实际有目标值的答卷可能各有不同的分母。** 完整入样对照利用了模拟总体中的已知值，不能当作实际回收。公式、校准条件与外推限制见[课题模型](RESEARCH_MODEL.md)。

## 启动

需要 Bun **>= 1.4.2**、PostgreSQL 和可创建 `citext` 扩展的迁移角色。以下命令适用于**第一次部署空白课程**，从项目根目录运行。Bun 自动读取 `.env`；已有配置时直接编辑，勿覆盖。

```sh
bun install --frozen-lockfile
cp -n .env.example .env
```

编辑 `.env`，确认 `DATABASE_URL` 指向专用空库，测试连接另配。再执行：

```sh
bun run db:migrate && bun run db:bootstrap-admin &&
  HOST=127.0.0.1 DEMO_MODE=0 DEV_AUTH_MODE=0 bun run dev
```

先打开 `http://127.0.0.1:3000/admin`。没有指定初始密码时，命令只在终端显示一次随机密码。用管理员账号建立学期、教师与班级，再由教师导入学生、发布模板并分配任务。学生登录 `/student`，教师登录 `/teacher`。开发模式默认的账号预填不会创建用户，也不会绕过登录。

- 想看预置课程：另用空数据库和独立的 `storage/`，按[内部演示流程](docs/OPERATIONS.md)操作，跳过上述管理员初始化。演示模式会公开凭据。
- 已有数据库：先读[迁移与配套恢复](DATABASE.md)，禁止用 reset 升级。正式启动用 `DEMO_MODE=0 bun run start`，它会构建并启动服务，不会迁移或初始化数据库。

## 验证

```sh
bun run test:unit          # 日常回归；按文件调试用 bun test --isolate <路径>
bun run verify             # 类型、样式、文档链接、单测、构建、迁移快照与依赖审计
bun run test:db            # 直接写入 TEST_DATABASE_URL；只用独立、已迁移、可丢弃的库
bun run test:teaching      # 浏览器五阶段闭环教学验收；需测试角色可创建临时库
bun run test:compatibility # 8 种主题 × CSV/XLSX × 3 种样本量 × 多波次统计对账
bun run ci:local           # 本地推送门禁；自动创建并删除一次性测试库
bun run ci:local:full      # 在 ci:local 上增加乱序单测和浏览器教学闭环
```

`verify` 不会验证真实数据库升级。**发布前分别跑 `ci:local:full` 和 `test:compatibility`**，两者都需要能创建、删除临时库的测试连接。不要把这类建库连接直接交给 `test:db`。测试库准备见 [DATABASE.md](DATABASE.md)。样式修改运行 `bun run check:styles`；依赖变更同时运行 `bun audit` 与 `bun run audit:applicable`。

首次运行浏览器测试先执行 `bun node_modules/agent-browser/bin/agent-browser.js install`（Linux 可加 `--with-deps`）。教学测试自动创建并删除临时库和存储，产物在 `test-results/teaching-flow/`。

兼容性测试使用可创建临时库的 `TEST_DATABASE_URL`，独立计算点估计和设计标准误，核对教师发布、学生五阶段多波次抽样/发放/分析/提交、教师评分及双方导出。产物默认位于 `.amp/in/artifacts/topic-compatibility/`。

## 架构与文档

[服务入口](src/index.ts)用一个 `Bun.serve` 进程提供三个 React SPA、同源 API 和静态资源。排查一次提交时，可沿下面三条线查找：

1. 教师的[模板管理](src/teacher/topic/manage-service.ts)把总体和附件放到工作目录的 `storage/`，用 PostgreSQL 与 Drizzle 保存路径、字段映射、策略和任务。只恢复数据库会丢失重放所需的原文件。
2. 学生端的[阶段更新](src/student/experiment/update-service.ts)决定哪些数据保留或失效。[抽样重放](src/student/experiment/sampling-replay.ts)与[回收诊断](src/domain/fieldwork/diagnostics.ts)分别解释“抽中了谁”和“最终观察到了什么”。
3. [提交服务](src/student/experiment/submit-service.ts)检查波次与来源，生成师生共用的提交快照。[数据库结构](src/db/schema.ts)区分当前实验、轮次、抽样尝试与保存分析；一轮可以包含多种方法。

| 专题 | 文档 |
| --- | --- |
| 五阶段闭环、质检调优、模板冻结与账号管理 | [教学指南](docs/TEACHING.md) |
| 商业研究合同、虚拟发放、校准与统计边界 | [课题模型](RESEARCH_MODEL.md) |
| 六大内置商务统计标杆商业案例 | [默认商业案例目录](docs/DEMO_EXPERIMENT_CATALOG.md) |
| 环境、容量与发布 | [运行与部署](docs/OPERATIONS.md) |
| 迁移、危险操作、备份恢复 | [数据库操作](DATABASE.md) |
| 鉴权、数据披露与依赖风险 | [安全边界](SECURITY.md) |
| 商务智能浅色主题、图表组件与样式门禁 | [设计系统](DESIGN_SYSTEM.md) |
| 发布前高风险人工验收 | [高风险测试检查清单](docs/TESTER_RISK_CHECKLIST.md) |
| 统计公式、抽样设计与解释验收 | [统计学专业验收清单](docs/STATISTICAL_TEST_CHECKLIST.md) |
| 多轮真实使用、统计红队与恢复演练 | [全面深度 Dogfood 测试计划](docs/DOGFOOD_TEST_PLAN.md) |
| 教师工作流、冻结、批改与导出验收 | [教师端专项 Dogfood 测试计划](docs/TEACHER_DOGFOOD_TEST_PLAN.md) |
| 旧版本实测证据，不能代替当前验收 | [2026-12-07 测试报告](docs/DOGFOOD_TEST_REPORT.md) |

开发约定见 [AGENTS.md](AGENTS.md)。师生下载的 [CSV 数据模板](public/templates/数据模板.csv)、[上传规范](public/templates/数据上传规范.pdf)、[问卷模板](public/templates/调查问卷设计规范与模板.docx)及印刷版源文件见[教学指南](docs/TEACHING.md)。
