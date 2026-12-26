# 安全边界

**仅面向受信任内网；总体必须是合成或充分脱敏的数据。** 对已发布且分配给本班的任务，学生可查看变量字典和总体统计，还可重抽并导出入样行的全部字段。把某列标记为“标识符”只限制分析用途，不会从样本中隐藏该列。不能靠一次抽样、问卷未绑定某字段或不提供总体原文件下载来保护隐私。使用真实受限数据前须实现字段级披露控制和相应审计。

## 鉴权与账号

- 学生、教师新建或重置后的密码分别为学号、工号，管理员使用独立密码。系统不强制首次改密，请安排师生及时改密。密码计算使用 Bun 默认的 Argon2id，账号不存在或密码错误均返回 `401 INVALID_CREDENTIALS`。`429 AUTH_BUSY` 只表示[密码计算队列](docs/OPERATIONS.md#容量边界)已满；应用没有登录失败锁定，也不按账号或来源限速。
- 主动改密须验证当前密码，新旧不得相同。师生新密码至少 8 位，管理员新密码及首次初始化密码至少 12 位；均须含英文字母、数字和[规定的特殊字符](src/lib/password-policy.ts)，不能包含本人账号（归一化后忽略大小写）。
- 服务端按 `admin_session`、`teacher_session`、`student_session` 分别核对会话、角色和资源归属。[会话](src/server/user-session.ts)签发后固定有效 8 小时，Cookie 设置 `Path=/`、`HttpOnly`、`SameSite=Lax` 和到期时间，仅识别为 HTTPS 时加 `Secure`。登录签发前在事务内重新核对密码哈希；主动改密撤销该账号全部旧会话并签发新会话，重置或删除账号与清理会话在同一事务完成。
- 同角色标签页共享 Cookie。[客户端](src/lib/api-client.ts)用 `X-Expected-User-Id` 或原生资源 URL 的 `expected_user_id` 防串号，服务端发现不一致返回 `409 SESSION_CHANGED`。它们不是凭据，缺省时仍靠会话鉴权。禁止把会话 token 写入 URL 或本地存储；跨标签页仅广播身份变化标记。
- 登录、退出、主动改密或检测到身份变化后整页跳转。退出仅撤销当前会话，已失效也可成功；不主动清 Cookie，以免迟到的响应覆盖新登录。网络失败时若提示“尚未安全退出”，应重试，勿交接设备。

`DEV_AUTH_MODE` 只控制开发登录预填，不绕过鉴权；生产构建固定为 `"0"`。`DEMO_MODE=1` 是独立开关，可能把预填凭据写入前端并启用免登录的演示学生凭据端点。**正式教学须在构建与运行时都禁用演示模式**，不得公开演示环境。详见[运行与部署](docs/OPERATIONS.md#内部演示)。

## 文件与内容

- 不把 `storage/` 映射为公共静态目录。教师按模板所有权、学生按本班已分配且已发布的模板访问附件。普通下载为 `application/octet-stream`；显式 `mode=preview` 仅允许图片、视频和 PDF 内联，使用服务端推断的 MIME 和沙箱 CSP。支持单个字节范围请求。`/templates/` 下的公共模板则无需登录，勿放入私有资料。
- [附件上传](src/teacher/topic/file-utils.ts)限 PNG、JPG/JPEG、GIF、MP4、WebM、PDF、DOC/DOCX、PPT/PPTX。校验扩展名和签名，并检查 PDF 交叉引用、DOCX/PPTX 必要归档成员；这不等于病毒扫描。若改用独立文件域名或对象存储，需同时改造授权、存储访问和同源策略。
- 公告、模板说明、问卷开场和结束语、报告在服务端按[富文本标签白名单](src/server/rich-text.ts)清洗，不保留属性。样本 CSV 和成绩 XLSX 对可能触发公式的文本前缀作转义。硬删除及审计保留范围、配套备份见 [DATABASE.md](DATABASE.md#危险操作与存储)。

## HTTP 与部署

应用设置 CSP、同源嵌入限制、`nosniff`、Referrer/Permissions Policy 和同源资源策略。经路由包装的业务 API 响应设置 `Cache-Control: no-store, private`。代理不得缓存私有响应；TLS、转发头与 HSTS 见[发布检查](docs/OPERATIONS.md#发布检查)。

[请求校验](src/server/http.ts)按 HTTP 方法执行，对 `POST`、`PUT`、`PATCH`、`DELETE` 适用：

1. 拒绝 `Sec-Fetch-Site: cross-site` 或 `same-site`。有 `Origin` 必须同源；缺少时再检查 `Referer`；两者都没有时必须为 `Sec-Fetch-Site: same-origin`。冲突的来源不能用其他头抵消。
2. 常规写请求只要带请求体或声明 `Content-Type`，就必须为 `application/json`。仅教师导入学生、上传总体、上传附件三个 POST 要求 `multipart/form-data`。来源错误返回 403，媒体类型错误返回 415。

不要把所有 GET 当成无副作用探针：学生首次访问已开放的实验详情可能创建实验记录，HEAD 也会复用 GET 处理器。

## 依赖审计

依赖或锁文件变化必须运行：

```sh
bun audit
bun run audit:applicable
```

`audit:applicable` 是发布门禁，不能替代或隐藏完整的 `bun audit` 结果。仅接受开发依赖 `drizzle-kit` 间接引入的 esbuild 公告 [GHSA-67mh-4wv8-2f99](https://github.com/advisories/GHSA-67mh-4wv8-2f99) 和 [GHSA-g7r4-m6w7-qqqr](https://github.com/advisories/GHSA-g7r4-m6w7-qqqr)：项目不运行 esbuild 开发服务器，后一公告仅影响 Windows。[脚本](scripts/audit-dependencies.ts)只匹配包名和公告数字 ID；须人工核对依赖路径、平台和实际用途。若启用该服务器、改为 Windows 部署、公告 ID 或依赖路径变化，原接受立即失效。

### 2026-12-26 审计记录

**依赖审计门禁已通过，未增加豁免。** `sanitize-html@2.19.0` 和 `@types/sanitize-html@2.16.2` 共用 `htmlparser2@12.0.0`，锁文件将 `domutils` 更新至 `4.1.2`。`bun audit --production` 未发现公告，完整 `bun audit` 仍报告上述两条开发依赖公告。

下表记录[修复前基线](https://github.com/YUxiangLuo/wjwj/commit/b6c5eb7)中另外 7 条曾阻止发布的公告，供后续升级时核对依赖路径。

| 包与依赖路径 | 未获豁免的公告 | 复核要点 |
| --- | --- | --- |
| `sanitize-html@2.18.1`（直接依赖） | [GHSA-8g6g-w2rq-xcmc](https://github.com/advisories/GHSA-8g6g-w2rq-xcmc)，中危 | 公告涉及 SVG 动画属性。[服务端白名单](src/server/rich-text.ts)不允许 SVG 标签或任何属性。仅凭版本命中不能断言应用存在可利用的跨站脚本漏洞。 |
| `domutils@4.0.2`（经 `sanitize-html` → `htmlparser2`）及 `3.2.2`（经开发依赖 `@types/sanitize-html` → `htmlparser2`） | `1254456` 至 `1254460`、`1254538`，共 2 条高危、4 条中危 | 公告涉及处理复杂文档时的资源消耗。用 `bun why domutils` 核对两条路径，不能只检查开发依赖。 |

这份记录只反映当日的公告库和依赖版本。更新依赖后，复查锁文件和富文本回归测试，再重跑完整审计与 `bun run ci:local:full`。不能用历史测试报告代替候选版本的结果。
