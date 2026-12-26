# 数据库与文件维护

**一个环境配一套 PostgreSQL 和 `storage/`。** 从项目根目录运行；应用和维护脚本使用 `DATABASE_URL`，文件根目录是当前工作目录下的 `storage/`。切换连接串不会切换文件。先核对主机、端口、库名和目录，勿让教学、演示、测试或恢复环境共用存储。

| 当前目标 | 应走的流程 |
| --- | --- |
| 全新教学空库 | [初始化](#初始化与追加迁移)：迁移全部版本，再创建首个管理员 |
| 已有教学库 | [追加迁移](#初始化与追加迁移)：先备份并在副本演练，不运行 reset 或 seed |
| 内部演示 | [独立空库与演示存储](docs/OPERATIONS.md#内部演示)：迁移后运行演示 seed，不先创建管理员 |
| 自动化回归 | [隔离测试](#隔离测试)：分清直接写入的测试库与只用于建库的基准连接 |
| 备份验收 | [恢复演练](#配套备份与恢复)：先还原到未迁移的空库和新目录，不运行集成测试 |

## 初始化与追加迁移

**新教学库**：先创建项目专用空库，迁移角色须能建表、创建 `drizzle` schema 和启用 `citext`（或由 DBA 预装扩展）。确认 `DATABASE_URL` 后运行：

```sh
bun run db:migrate && bun run db:bootstrap-admin
```

管理员已存在时 bootstrap 会拒绝执行。账号和密码设置见[运行与部署](docs/OPERATIONS.md#关键环境变量)。

**已有库**：先[配套备份并恢复到隔离副本](#配套备份与恢复)。在副本用待发布版本运行 `bun run db:migrate`，验收后才在停写窗口对目标库追加相同迁移。

- `0000` 是[当前迁移链](drizzle/postgresql/README.md)起点，不是最新结构。[迁移器](src/db/migrate.ts)按 `id` 排序比较 `drizzle.__drizzle_migrations.created_at` 与[日志](drizzle/postgresql/meta/_journal.json)的 `when`。已有 `public.admin` 时，记录须为当前序列的非空前缀（可含全部版本）。这不核验 SQL 内容或实际表结构。
- 发现旧 `public.submission`、已有 `admin` 却无迁移记录、无 `admin` 却有迁移记录，或历史不兼容时，**停止升级**。保留旧库及文件，另建新库规划数据迁移；不要伪造迁移记录或用 reset 升级。
- 跨越 `0001` 时，原停用的师生账号将恢复可用，先核对名单。`0002` 引入变量字典和保存分析；`0003` 扩为五阶段、多波次，**不会补造旧实验的发放记录**。新提交须完成第五阶段且有首轮和正式轮，须实际检查旧草稿、历史提交与导出。

**变更表结构**：修改 [schema.ts](src/db/schema.ts)，运行 `bun run db:generate`，将 SQL、快照和日志一起审查、提交。`bun run db:check` 只检查迁移快照，不验证目标库；两条命令加载配置时都需要 `DATABASE_URL`。再验证空库迁移、已有副本追加迁移和独立测试库回归。不要使用 Drizzle Kit 的 `push`、`studio` 或 `drop`。

## 隔离测试

**直接写库：`test:db`。** 用独立工作目录、独立 `storage/` 和已创建的可丢弃空库。以下示例只在子 shell 中设置测试连接；把占位连接替换成测试专用值：

```sh
(
  export TEST_DATABASE_URL='postgresql://user:password@127.0.0.1:5432/wenjuan_test'
  DATABASE_URL="$TEST_DATABASE_URL" bun run db:migrate && bun run test:db
)
```

`test:db` 不建库、不迁移、不回退到应用库。它自行设置 `REQUIRE_TEST_DATABASE=1`；不要全局开启。[前置检查](src/db/test-database-guard.ts)只查关键表和迁移前缀，不保证已迁到最新、库为空或与应用库不同。测试会写当前学期等夹具、创建函数和触发器、写入临时文件；不要并行复用同一库。

**自动建库：本地 CI 和浏览器测试。** 以下命令只用 `TEST_DATABASE_URL` 连接基准库以创建、删除随机命名的临时库，不在基准库迁移或写夹具。角色须有 `CREATEDB` 权限并能在新库启用 `citext`。勿将此连接传给 `test:db`。

```sh
TEST_DATABASE_URL='postgresql://user:password@127.0.0.1:5432/postgres' bun run ci:local
```

| `bun run` 命令 | 临时库前缀 | 范围 |
| --- | --- | --- |
| `ci:local` | `wj_local_ci_` | 迁移、`verify`、`test:db`、演示初始化与校验、字段映射漂移回归 |
| `ci:local:full` | 同上及 `wj_browser_` | 另加乱序单测和 `test:teaching`，不含 `test:compatibility` |
| `test:teaching` | `wj_browser_` | 开发服务器上的浏览器教学闭环 |
| `test:compatibility` | `wj_compat_` | 独立生产构建、统计对账与师生页面比对 |

临时库和临时目录在结束时清理，但构建和部分单测仍会写工作区，勿在教学实例目录运行。浏览器准备见 [README](README.md#验证)。异常中断后逐一确认临时库归属再清理，勿按前缀批量删库。连接耗尽时先清理闲置进程，调整 `max_connections` 前评估内存与重启窗口。

## 危险操作与存储

**以下命令仅用于明确接受数据丢失的项目专属库。** 先停写并配套备份。`CONFIRM_DATABASE_NAME` 必须匹配连接串中解码后的库名；它不确认主机、端口或集群，勿常驻环境变量。

| 命令 | 影响 |
| --- | --- |
| `bun run db:clean` | 逐表 `DROP … CASCADE` 删除[列出的现行及遗留表](src/db/clean.ts)，再级联删除整个 `drizzle` schema；可能波及依赖对象，中断后可能只完成部分删除 |
| `bun run db:reset` | clean → migrate → 首个管理员 |
| `bun run db:reset:demo` | clean → migrate → 演示 seed；会重写固定名称的演示文件 |

清表不删除数据库、`citext` 或 `storage/`。应用内硬删除学生或任务会级联删除实验（含成绩、报告和提交快照）、波次、保存分析、抽样尝试。应用事务另清理关联审计明细，删除学生还会清理其会话和本人发起的记录；保留删除事件摘要。确认规则见[教学指南](docs/TEACHING.md)。

### 文件审计与清理

1. 确认库与目录配对、迁移完成。空库或错库可能把正常文件全部判为孤立。运行 `bun run storage:audit --verify-references`；默认 `storage:audit` 只列出孤立文件并警告缺失，附加参数才会因缺失引用文件返回非零。非法路径会被警告并跳过；遇到警告先查明原因，不要清理。
2. [审计脚本](scripts/audit-storage.ts)识别模板总体、附件和部分旧版 PDF、抽样文件引用，忽略 `.gitkeep`。确认已备份、逐项审阅孤立文件后，把本次输出的 token 赋给 shell 变量 `token`，执行 `bun run storage:clean --verify-references --confirm="${token:?}"`。token 只绑定孤立文件相对路径与大小，不绑定数据库或内容。删除不可回滚，操作后重新审计。
3. 不要手工清空目录或原地覆盖文件。审计与模板变更共用同库事务级 advisory lock，不能保护外部写入或跨库共享目录。未发布且未分配任务的模板可通过界面替换总体：写新文件，清空映射和字典、递增修订号并重置抽样和发放配置，提交后仅清理不再被引用的旧文件。

## 配套备份与恢复

**数据库与文件不可分开恢复。** 抽样结果通常保存行索引而非整行，冻结样本依赖提交时的总体文件字节。变量来源还包括字段角色和研究目标。即使文件同名，内容变化也可能导致 `SOURCE_CONFLICT` 或 `REPLAY_MISMATCH`。

在维护窗口停止应用和所有写库、写文件的进程。确认当前项目根目录与源库配对，记录应用提交、迁移版本及关键表行数。以下示例要求 `storage/` 是实际目录而非符号链接。Bun 加载 `.env` 不会给父 shell 设置变量；请在 shell 中安全设置 `DATABASE_URL` 和仓库外已建好的受限绝对目录 `backup_dir`，使用同一 UTC 时间戳：

```sh
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
(
  set -eu
  : "${DATABASE_URL:?}" "${backup_dir:?}" "${stamp:?}"
  umask 077
  test -d storage
  test ! -L storage
  mkdir "$backup_dir/$stamp"
  pg_dump "$DATABASE_URL" --format=custom --file="$backup_dir/$stamp/database.dump"
  tar -czf "$backup_dir/$stamp/storage.tar.gz" storage
  cd "$backup_dir/$stamp"
  sha256sum database.dump storage.tar.gz > SHA256SUMS
)
```

**恢复演练**：选定 `backup_dir` 和 `stamp`，准备独立、未迁移的空库 `RESTORE_DATABASE_URL`，以及已安装依赖、与备份版本匹配的独立项目绝对路径 `app_dir`。核对目标不是生产环境，`$app_dir/storage` 必须不存在。备份含账号及可能仍有效的会话，限制访问。任一步失败即停止，不要覆盖重试。

```sh
(
  set -eu
  : "${RESTORE_DATABASE_URL:?}" "${backup_dir:?}" "${stamp:?}" "${app_dir:?}"
  test -f "$app_dir/package.json"
  test ! -e "$app_dir/storage"
  test ! -L "$app_dir/storage"
  cd "$backup_dir/$stamp"
  sha256sum --check SHA256SUMS
  pg_restore --exit-on-error --no-owner --no-privileges \
    --dbname="$RESTORE_DATABASE_URL" database.dump
  tar -C "$app_dir" -xzf "$backup_dir/$stamp/storage.tar.gz"
  cd "$app_dir"
  export DATABASE_URL="$RESTORE_DATABASE_URL"
  bun run db:migrate
  bun run storage:audit --verify-references
)
```

恢复未复制原对象所有者和权限，复核运行角色授权。文件审计只验证路径存在性；另核对文件校验和、关键表行数、变量字典修订、`experiment.waves_data` 与 `experiment_wave`、保存分析和提交快照。上面的子 shell 退出后，须再次指定恢复目录和连接，仅在本机启动：

```sh
(cd "${app_dir:?}" && DATABASE_URL="${RESTORE_DATABASE_URL:?}" HOST=127.0.0.1 DEMO_MODE=0 BUILD_OUTDIR=dist bun run start)
```

抽检历史提交、分析附录、师生样本导出与附件下载后才接受备份。**不要在恢复库运行 `test:db`、演示 seed 或 reset。** 回归测试另建[隔离测试库](#隔离测试)，不能为通过测试清空恢复数据。

## Collation 版本

libc/ICU 升级后，若 PostgreSQL collation 版本不一致，应在停止写入并完成备份后**先 `REINDEX DATABASE <数据库>`，成功后才 `ALTER DATABASE <数据库> REFRESH COLLATION VERSION`**。只刷新版本不能修复索引。随后复查版本和大小写不敏感查询，并保留备份至验证完成。
