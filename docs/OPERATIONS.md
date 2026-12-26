# 运行与部署

从项目根目录运行。Bun 自动加载 `.env`；[本地 CI](../scripts/local-ci.ts) 按 [package.json](../package.json) 的 `engines.bun` 校验 **`>=1.4.2`**，并非只接受 1.4.2。`packageManager` 标注 `bun@1.4.5`。开发启动和浏览器准备见 [README](../README.md)，建库、升级及恢复见 [DATABASE.md](../DATABASE.md)。

## 关键环境变量

| 变量 | 作用 |
| --- | --- |
| `DATABASE_URL` | 应用、迁移和文件审计使用的 PostgreSQL 连接串。必须与当前目录的 `storage/` 配对 |
| `HOST` / `PORT` | 默认 `0.0.0.0` / `3000`；仅供本机访问时显式设 `HOST=127.0.0.1` |
| `NODE_ENV` | `production` 从 `dist/` 提供前端，关闭开发预填和热更新；不会禁用演示模式 |
| `DEV_AUTH_MODE` | 仅预填登录表单，不跳过鉴权。开发默认开，测试默认关；非生产可用 `0` / `1` 覆盖，生产构建固定为 `"0"` |
| `DEMO_MODE` | `1` 时构建端写入演示预填，服务端启用免登录凭据端点。两处独立读取，正式环境都设 `0` |
| `TRUST_PROXY` | 仅当应用只接受可信反向代理流量且代理重写转发头时设 `1` |
| `BOOTSTRAP_ADMIN_USERNAME` / `BOOTSTRAP_ADMIN_PASSWORD` | 仅用于首个管理员。用户名默认 `admin`，最多 50 字符；密码须符合[账号规则](../SECURITY.md#鉴权与账号)。未提供密码则随机生成并在标准输出显示一次，须立即安全保存并保护日志 |
| `TEST_DATABASE_URL` | `test:db` 直接写该库；本地 CI 和两种浏览器测试用它创建临时库。两类连接不可混用，见[隔离测试](../DATABASE.md#隔离测试) |
| `TEACHING_TEST_ARTIFACTS` / `COMPATIBILITY_ARTIFACTS` | 教学与兼容性测试产物目录，分别默认 `test-results/teaching-flow/`、`.amp/in/artifacts/topic-compatibility/` |

不要把秘密放进开发静态打包可见的 `BUN_PUBLIC_*`。**`BUILD_OUTDIR` 指定的输出目录会在构建前被递归清空**；只能指向可丢弃的项目或系统临时目录子路径。生产服务器固定读取 `dist/`，正常部署保留默认值。`CONFIRM_DATABASE_NAME` 只在已核实目标的[危险操作](../DATABASE.md#危险操作与存储)中临时设置。

## 容量边界

- Bun 请求体上限 128 MiB，HTTP 空闲超时 60 秒。普通 JSON 对象上限 256 KiB。
- 总体与学生名单限 `.csv` / `.xlsx`，原始文件及规范化后均不超过 20 MiB；有 `Content-Length` 时，表格 multipart 请求上限 21 MiB。总体为 1–100,000 数据行、2–50 列；学生名单每批最多 500 行。XLSX 读取首张工作表，归档目录最多 2,048 项，声明解压总量不超过 128 MiB。
- 附件每模板最多 20 个、合计 500 MiB；单个图片 10 MiB、文档 50 MiB、视频 120 MiB，文件名最多 255 字符。允许格式和预览授权见[安全边界](../SECURITY.md#文件与内容)。

| 每进程配置 | 默认值 | 允许的整数范围 |
| --- | ---: | --- |
| `PASSWORD_WORK_CONCURRENCY` | 4 | 2–4 |
| `PASSWORD_WORK_QUEUE_LIMIT` | 64 | 4–128 |
| `ANALYSIS_QUEUE_LIMIT` | 64 | 1–256 |
| `POPULATION_STATS_QUEUE_LIMIT` | 64 | 1–256 |
| 保存变量分析队列（含交叉分析） | 16 | 固定，无环境变量 |

无效值回落到默认值。分析指标、总体统计、保存变量分析各按需启动并复用一个串行 [Worker](../src/server/worker-service.ts)，排队和计算合计限 30 秒；相同键可共享在途任务，每个服务最多 512 个订阅者。总体统计另缓存最多 8 条结果，估算上限 16 MiB。密码队列满返回 `429 AUTH_BUSY`，Worker 忙或超时返回 503，均带 `Retry-After: 1`。增大队列不会提高计算吞吐。

`bun run scripts/benchmark-analysis.ts` 在本机用 10 万行合成总体、四组 PPS 样本比较主线程和 Worker 冷热表现，会写入并清理临时 CSV。它不是整站压测；抽样、详情与导出仍可能占用主线程。上线前还应在目标硬件上按[风险清单](TESTER_RISK_CHECKLIST.md)复测代表性数据和并发负载。

## 发布检查

1. **在独立测试目录验证。** 关闭演示模式，运行 `bun run ci:local:full`；另运行 `bun run test:compatibility` 做统计与浏览器对账。依赖或锁文件变化还要执行[依赖审计](../SECURITY.md#依赖审计)。这些检查不会升级教学库。
2. **准备目标环境。** 保留源码、依赖、`public/templates/` 和可写持久化 `storage/`，不能只发布 `dist/`。本地存储按单实例部署；多实例前须改造为共享存储。按[数据库流程](../DATABASE.md#初始化与追加迁移)初始化新库；已有库先演练配套恢复，停写、备份后再追加迁移。
3. **构建并启动。** 确认工作目录、目标库和 `BUILD_OUTDIR`，运行 `DEMO_MODE=0 bun run start`。`start` 先构建再以生产模式启动，不自动迁移或创建管理员。勿直接运行未构建的 `NODE_ENV=production bun src/index.ts`，也勿在运行中的实例目录并行构建。
4. **反向代理终止 TLS。** 根路径 `/`、三个 SPA 及深链、静态资源、`/templates/`、`/api/` 须同源，不能直接公开 `storage/`。保留来源和 `Range` 请求头，允许所需上传大小，超时须留出 Worker 30 秒期限后的响应时间。强制全站 HTTPS 后再由代理开启 HSTS。
5. **核验来源和 Cookie。** 禁止绕过代理直连后端，再启用 `TRUST_PROXY=1`。代理须覆盖客户端传入的 `X-Forwarded-Proto` 和 `X-Forwarded-Host`，写入真实外部协议、主机及非默认端口。应用取首项，主机缺失时回退到 `Host`。确认同源写请求成功且 HTTPS 会话带 `Secure`。
6. **验收。** `/` 应跳转到 `/student`。检查 `/student`、`/teacher`、`/admin` 和深链刷新；正式版无演示预填，`/api/demo/student-credential` 不存在。验证总体上传与预览、公共模板下载、授权附件预览与下载、师生样本 CSV、成绩 XLSX，以及登录到五阶段多波次提交、批改的闭环。

维护前先停止接收新写入并等待在途操作完成。SIGHUP 被忽略；收到 SIGINT/SIGTERM 时服务器最多等待 5 秒排空连接，再关闭三个 Worker 和数据库，不能保证 30 秒任务全部完成。

## 内部演示

**演示凭据公开，不得对外部署。** 使用独立项目目录、全新空库和独立空的 `storage/`，不要先运行 `db:bootstrap-admin`。核对 `DATABASE_URL`，保留仓库中的课题说明 PDF 和问卷模板 DOCX。每步成功后才继续：

```sh
bun run db:migrate &&
  bun run db:seed:demo &&
  bun run db:seed:check &&
  HOST=127.0.0.1 bun run start:demo
```

`db:seed:demo` 自行设置演示模式和专用 `SEED_ADMIN_PASSWORD`，与正式管理员初始化无关。默认演示管理员是 `admin` / `admin123`，师生初始密码分别为工号、学号。`SEED_NOW` 可指定带秒和时区的 ISO 时间锚点，默认当前时间。`start:demo` 在构建和启动时均开启演示模式；免登录的 `GET /api/demo/student-credential` 随机返回仍符合名单、班级、姓名和初始密码条件的学生凭据，无可用账号时返回 503。

[默认 seed](../src/db/seeds/default.ts) 包含[六个商业案例](DEMO_EXPERIMENT_CATALOG.md)，标准数据有 10 项任务、10 条实验、16 条波次、13 条抽样尝试、2 条保存分析及 2 个附件。`db:seed:check` 用于验收未改动的初始数据，不是已使用库的健康检查。

**空库是操作前提，不是脚本保证。** seed 先写固定路径的总体文件，再分批写表，不可重复执行。失败后勿直接重跑。确认演示库可丢弃、存储已隔离并备份后，才可按[危险操作](../DATABASE.md#危险操作与存储)执行 `db:reset:demo`；它不清空目录，但会重写同名演示文件。

### 幸福感案例专项维护

下列脚本不是初始化步骤。仅限独立演示环境，在维护窗口先配套备份。按需选择一条命令预览，核对匹配模板、影响范围和阻止原因。真正写入还须显式传 `--apply` 并指定准确的 `CONFIRM_DATABASE_NAME`。

```sh
DEMO_MODE=1 bun scripts/repair-happiness-mapping.ts
DEMO_MODE=1 bun scripts/refresh-happiness-demo.ts
```

- [repair-happiness-mapping.ts](../scripts/repair-happiness-mapping.ts)：只修复已知 v4 旧字段映射及字典来源、修订号。需修改且已有学生实验时拒绝；不改文件、不清进度、不撤销会话。
- [refresh-happiness-demo.ts](../scripts/refresh-happiness-demo.ts)：更新旗舰模板与版本化总体，**删除该模板所有任务下的实验及关联明细，撤销相关班级所有学生的会话**。不要将它当作无损修复。
