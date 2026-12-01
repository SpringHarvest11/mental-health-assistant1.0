# 心理健康 AI 助手 · 前后端接口文档

> **版本**：v1.1  
> **更新日期**：2026-12-01  
> **适用范围**：`mental-server`（后端）与 `ai-vue`（前端）  
> **基础地址**：`http://localhost:8080/api`

本文档按「先约定、再总览、后详情」组织，每个接口都标明了权限、调用位置、请求参数与响应结构，可直接作为联调与测试依据。

---

## 目录

- [1. 全局约定](#1-全局约定)
- [2. 数据字典](#2-数据字典)
- [3. 接口总览](#3-接口总览)
- [4. 接口详情](#4-接口详情)
  - [4.1 认证模块](#41-认证模块)
  - [4.2 知识库模块](#42-知识库模块)
  - [4.3 心理咨询模块](#43-心理咨询模块)
  - [4.4 情绪日记模块](#44-情绪日记模块)
  - [4.5 数据分析模块](#45-数据分析模块)
- [5. 流式对话（SSE）协议](#5-流式对话sse协议)
- [6. 联调注意事项](#6-联调注意事项)
- [7. 前端调用索引](#7-前端调用索引)

---

## 1. 全局约定

### 1.1 基础信息

| 项 | 值 |
|---|---|
| 前端 Axios `baseURL` | `/api`（`src/utils/request.js`） |
| 开发环境代理 | Vite 将 `/api` 原样代理到 `http://localhost:8080`，**不做路径重写** |
| 后端路由前缀 | `/api` |
| 请求超时 | 普通请求 5 秒；文件直传与 SSE 不走 Axios 超时 |
| 数据格式 | 普通接口 JSON；OSS 直传 `multipart/form-data`；AI 对话 `text/event-stream` |

### 1.2 认证方式

- 登录成功后前端把 `token` 存入 `localStorage`；
- 之后所有 Axios 请求自动携带请求头 **`token: <token>`**（不是 `Authorization`）；
- 用户角色由 `userType` 区分：`1` 普通用户，`2` 管理员；
- 部分接口支持**匿名访问**（见 [1.7](#17-权限与匿名访问)），带 token 访问时仍会识别用户身份。

### 1.3 统一响应结构

除 SSE 外，所有接口统一返回：

```json
{
  "code": "200",
  "msg": "操作成功",
  "data": {}
}
```

| 字段 | 类型 | 说明 |
|---|---|---|
| `code` | string | **必须是字符串**，`"200"` 表示成功 |
| `msg` | string | 提示信息，失败时展示给用户 |
| `data` | any | 业务数据；无数据时为 `null` |

**常见 code**

| code | 含义 | 典型场景 |
|---|---|---|
| `"200"` | 成功 | 正常返回 |
| `"401"` | 未登录 / token 失效 | 缺少 token、token 过期或被加入黑名单 |
| `"400"` | 参数错误 | `@Valid` 校验失败，`data` 中有具体字段提示 |
| `"500"` | 系统错误 | 未捕获异常（兜底） |
| `"BUSINESS_ERROR"` | 业务异常 | 密码错误、分类不存在、无权限操作等 |

> ⚠️ 前端拦截器使用严格相等 `data.code === '200'` 判断成功，后端若返回数字 `200` 会导致所有接口失效。

**前端拦截器行为**（`src/utils/request.js`）

| 后端 code | 前端表现 |
|---|---|
| `"200"` | 直接返回 `data` 字段，业务代码无需再解包 |
| `"401"` | 提示 `msg`，清除本地登录信息并跳转 `/auth/login` |
| 其他 | 返回完整 Axios 响应对象，由页面自行判断 |

### 1.4 业务异常与参数校验

业务异常（`BusinessException`）统一返回：

```json
{ "code": "BUSINESS_ERROR", "msg": "用户名已存在", "data": null }
```

参数校验失败（`@Valid`）返回 `code = "400"`，`data` 为逗号拼接的字段提示：

```json
{ "code": "400", "msg": "参数错误", "data": "文章标题不能为空" }
```

### 1.5 分页约定

响应统一为 `PageResult`：

```json
{ "records": [], "total": 0 }
```

不同页面的请求参数命名不同，后端均已兼容：

| 场景 | 请求参数 | 默认值 / 上限 |
|---|---|---|
| 后台文章管理 | `currentPage`、`size` | 第 1 页，每页 10 条（>10 时按 10 处理） |
| 前台知识库 | `currentPage`、`size`、`sortField`、`sortDirection` | 同上 |
| 用户端会话列表 | `pageNum`、`pageSize` | 第 1 页，每页 10 条 |
| 后台会话 / 情绪日志 | `current`、`size` | 第 1 页，每页 10 条 |

> 前端可能额外携带 `total` 等分页插件字段，后端忽略即可。

### 1.6 文件与图片

- 图片统一通过 **OSS 直传**（见 [4.2.3](#423-oss-直传上传封面)），后端只签发凭证与确认落库；
- `confirm` 返回的 `filePath` 为相对路径 `/upload/<key>`（配置了 CDN 域名时为 CDN 绝对地址）；
- 前端用 `resolveImageUrl()` 拼接展示：以 `http` 开头原样使用，否则拼上 `http://localhost:8080`；
- `GET /upload/**` 为图片入口（公开），未配置 CDN 时后端 302 跳转到 OSS 签名地址。

### 1.7 权限与匿名访问

| 权限级别 | 说明 |
|---|---|
| 公开 | 无需 token：登录、注册、图片入口 |
| 可选登录 | 无 token 可访问，带 token 时识别身份：文章分页、文章详情 |
| 需登录 | 其余接口；缺少或无效 token 返回 `code = "401"` |
| 管理员 | 需 `userType = 2`，否则业务异常「无权限操作」 |

### 1.8 时间格式

- 日期时间统一为字符串 `YYYY-MM-DD HH:mm:ss`（如 `createdAt`、`updatedAt`、`publishedAt`）；
- 情绪日记的 `diaryDate` 为 `YYYY-MM-DD`；
- 会话标题由前端生成，形如 `小暖AI助手 - 2026/12/1 15:30:00`。

---

## 2. 数据字典

| 枚举 | 取值 | 说明 |
|---|---|---|
| `userType` | `1` 普通用户；`2` 管理员 | 路由分流与权限判断依据 |
| `gender` | `0` 未设置；`1` 男；`2` 女 | 注册时前端固定传 `0` |
| 文章 `status` | `0` 草稿；`1` 已发布；`2` 已下线 | 响应中必须是**数字** |
| `senderType` | `1` 用户；`2` AI 助手 | 消息发送方 |
| `riskLevel` | `0` 正常；`1` 关注；`2` 预警；`3` 危机 | 情绪风险等级 |
| `moodScore` | `1` ~ `10` | 情绪评分 |
| `sleepQuality` | `1` ~ `5` | 睡眠质量 |
| `stressLevel` | `1` ~ `5` | 压力水平 |
| `dominantEmotion` | 开心、平静、焦虑、悲伤、兴奋、疲惫、惊讶、困惑 | 前端固定 8 个选项 |
| AI `primaryEmotion` | 快乐、平静、兴奋、满足、愤怒、悲伤、焦虑、恐惧、沮丧、压力等 | 前端按标签着色 |
| 会话 `status` | `ACTIVE`（正式会话）等 | `start` 不能返回 `TEMP` |
| `sortField` | `publishedAt`、`readCount` | 前台文章排序字段 |
| `sortDirection` | `desc`、`asc` | 排序方向 |
| `moodScreRange` | `"1-3"`、`"4-6"`、`"7-10"` | 后台情绪评分区间（字段名沿用前端拼写） |
| 上传 `businessType` | `ARTICLE` | 由后端转小写作为目录前缀 |
| 上传 `businessField` | `cover` | 同上 |

---

## 3. 接口总览

共 **22 个接口**：

| # | 模块 | 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|---|---|
| 1 | 认证 | POST | `/api/user/login` | 公开 | 登录 |
| 2 | 认证 | POST | `/api/user/add` | 公开 | 注册 |
| 3 | 认证 | POST | `/api/user/logout` | 登录 | 退出登录 |
| 4 | 知识库 | GET | `/api/knowledge/category/tree` | 登录 | 分类树 |
| 5 | 知识库 | GET | `/api/knowledge/article/page` | 可选登录 | 文章分页 |
| 6 | 知识库 | POST | `/api/file/upload/policy` | 管理员 | 获取 OSS 直传凭证 |
| 7 | 知识库 | POST | `/api/file/upload/confirm` | 管理员 | 确认上传完成 |
| 8 | 知识库 | POST | `/api/knowledge/article` | 管理员 | 新增文章 |
| 9 | 知识库 | GET | `/api/knowledge/article/{id}` | 可选登录 | 文章详情 |
| 10 | 知识库 | PUT | `/api/knowledge/article/{id}` | 管理员 | 更新文章 |
| 11 | 知识库 | PUT | `/api/knowledge/article/{id}/status` | 管理员 | 发布 / 下线 |
| 12 | 知识库 | DELETE | `/api/knowledge/article/{id}` | 管理员 | 删除文章 |
| 13 | 心理咨询 | POST | `/api/psychological-chat/session/start` | 登录 | 创建会话 |
| 14 | 心理咨询 | GET | `/api/psychological-chat/sessions` | 登录 | 会话分页 |
| 15 | 心理咨询 | GET | `/api/psychological-chat/sessions/{sessionId}/messages` | 登录 | 会话消息 |
| 16 | 心理咨询 | DELETE | `/api/psychological-chat/sessions/{sessionId}` | 登录 | 删除会话 |
| 17 | 心理咨询 | GET | `/api/psychological-chat/session/{sessionId}/emotion` | 登录 | 会话情绪分析 |
| 18 | 心理咨询 | POST | `/api/psychological-chat/stream` | 登录 | AI 流式对话（SSE） |
| 19 | 情绪日记 | POST | `/api/emotion-diary` | 登录 | 提交日记 |
| 20 | 情绪日记 | GET | `/api/emotion-diary/admin/page` | 管理员 | 日记分页 |
| 21 | 情绪日记 | DELETE | `/api/emotion-diary/admin/{id}` | 管理员 | 删除日记 |
| 22 | 数据分析 | GET | `/api/data-analytics/overview` | 管理员 | 后台数据总览 |

---

## 4. 接口详情

### 4.1 认证模块

#### 4.1.1 登录

> 校验「用户名或邮箱 + 密码」，成功后签发 JWT。

| 项 | 值 |
|---|---|
| 方法与路径 | `POST /api/user/login` |
| 权限 | 公开 |
| 请求类型 | `application/json` |
| 前端调用 | `src/api/admin.js` → `login()` |

**请求参数**

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `username` | string | 是 | 用户名或邮箱 |
| `password` | string | 是 | 密码 |

```json
{ "username": "admin", "password": "123456" }
```

**响应 data**（`UserLoginVO`）

| 字段 | 类型 | 说明 |
|---|---|---|
| `token` | string | JWT，为空视为登录失败 |
| `userInfo` | object | 用户信息，见下表 |
| `roleType` | string | 账号类型，`"1"` 普通用户 / `"2"` 管理员 |

`userInfo` 主要字段：

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | number | 用户 ID |
| `username` | string | 用户名 |
| `nickname` | string | 昵称 |
| `email` | string | 邮箱 |
| `phone` | string | 手机号 |
| `avatar` | string | 头像路径 |
| `gender` | number | 性别 |
| `userType` | number | `1` 普通用户 / `2` 管理员 |
| `status` | number | `0` 禁用 / `1` 正常 |

```json
{
  "code": "200",
  "msg": "操作成功",
  "data": {
    "token": "eyJhbGciOiJIUzI1NiJ9...",
    "roleType": "2",
    "userInfo": {
      "id": 1,
      "username": "admin",
      "nickname": "管理员",
      "email": "admin@example.com",
      "phone": "13800000000",
      "avatar": "/upload/avatar.png",
      "gender": 0,
      "userType": 2,
      "status": 1
    }
  }
}
```

**前端行为**：`userInfo.userType === 2` 跳后台 `/back/dashboard`，否则跳前台；`token` 与 `userInfo` 存入 `localStorage`。

---

#### 4.1.2 注册

> 注册普通用户，前端固定传 `userType = 1`。

| 项 | 值 |
|---|---|
| 方法与路径 | `POST /api/user/add` |
| 权限 | 公开 |
| 请求类型 | `application/json` |
| 前端调用 | `src/api/frontend.js` → `register()` |

**请求参数**

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `username` | string | 是 | 用户名（唯一） |
| `email` | string | 是 | 邮箱（唯一） |
| `nickname` | string | 否 | 昵称 |
| `phone` | string | 否 | 手机号 |
| `password` | string | 是 | 密码 |
| `confirmPassword` | string | 是 | 确认密码，后端校验一致 |
| `gender` | number | 否 | 默认 `0` |
| `userType` | number | 是 | 固定 `1` |

```json
{
  "username": "xiaozhang",
  "email": "xiaozhang@example.com",
  "nickname": "小张",
  "phone": "13800000001",
  "password": "123456",
  "confirmPassword": "123456",
  "gender": 0,
  "userType": 1
}
```

**成功响应**：`data` 为 `null`

```json
{ "code": "200", "msg": "操作成功", "data": null }
```

**失败场景**：两次密码不一致、用户名已存在、邮箱已使用，均返回 `code = "BUSINESS_ERROR"`：

```json
{ "code": "BUSINESS_ERROR", "msg": "用户名已存在", "data": null }
```

> 前端判断成功依赖 `data` 为空，注册接口请勿返回用户对象。

---

#### 4.1.3 退出登录

> 将当前 token 的 `jti` 写入 Redis 黑名单，剩余有效期结束后自动失效。

| 项 | 值 |
|---|---|
| 方法与路径 | `POST /api/user/logout` |
| 权限 | 登录 |
| 请求头 | `token: <token>` |
| 请求体 | 无 |
| 前端调用 | `src/api/admin.js` → `logout()` |

```json
{ "code": "200", "msg": "操作成功", "data": null }
```

前端不读取返回数据，成功即清除本地登录信息。

---

### 4.2 知识库模块

#### 4.2.1 文章分类树

> 返回启用的文章分类，供下拉选择使用。

| 项 | 值 |
|---|---|
| 方法与路径 | `GET /api/knowledge/category/tree` |
| 权限 | 登录（任意角色） |
| 请求参数 | 无 |
| 前端调用 | `src/api/admin.js` → `categoryTree()` |

**响应 data**：数组，前端只使用一层字段。

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | number | 分类 ID |
| `categoryName` | string | 分类名称 |
| `children` | array | 子分类，前端暂未使用 |

```json
{
  "code": "200",
  "msg": "操作成功",
  "data": [
    { "id": 1, "categoryName": "心理健康基础", "children": [] },
    { "id": 2, "categoryName": "情绪管理", "children": [] },
    { "id": 3, "categoryName": "压力缓解", "children": [] }
  ]
}
```

---

#### 4.2.2 文章分页

> 一个接口同时服务前台知识库与后台文章管理，按身份决定可见范围与排序。

| 项 | 值 |
|---|---|
| 方法与路径 | `GET /api/knowledge/article/page` |
| 权限 | 可选登录 |
| 前端调用 | 前台 `src/api/frontend.js` → `getKnowledgeList()`；后台 `src/api/admin.js` → `articlePage()` |

**查询参数**

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `currentPage` | number | 否 | 当前页，默认 1 |
| `size` | number | 否 | 每页条数，默认 10，超过 10 按 10 处理 |
| `title` | string | 否 | 标题模糊查询 |
| `categoryId` | number | 否 | 分类 ID |
| `status` | number | 否 | `0/1/2`，**仅管理员生效** |
| `sortField` | string | 否 | `publishedAt` 或 `readCount`，仅前台生效 |
| `sortDirection` | string | 否 | `asc` / `desc`，默认 `desc`，仅前台生效 |

**可见范围**

| 访问者 | 可见状态 | 排序 |
|---|---|---|
| 游客 / 普通用户 | 仅 `status = 1`（已发布） | 按入参，默认发布时间倒序 |
| 管理员 | 全部状态，可用 `status` 过滤 | 固定阅读量倒序 |

```bash
# 前台
GET /api/knowledge/article/page?currentPage=1&size=10&sortField=publishedAt&sortDirection=desc
# 后台
GET /api/knowledge/article/page?currentPage=1&size=10&title=焦虑&categoryId=1&status=1
```

**响应 data**（`PageResult<KnowledgeArticlePageVO>`）

| 字段 | 类型 | 说明 |
|---|---|---|
| `total` | number | 总条数 |
| `records` | array | 文章列表 |

`records[]` 字段：

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | string | 文章 ID（UUID） |
| `title` | string | 标题 |
| `coverImage` | string | 封面路径 |
| `categoryId` | number | 分类 ID |
| `categoryName` | string | 分类名称 |
| `authorName` | string | 作者名称 |
| `readCount` | number | 阅读量 |
| `status` | number | `0/1/2`，**必须是数字** |
| `updatedAt` | string | 更新时间 |
| `publishedAt` | string | 发布时间 |

```json
{
  "code": "200",
  "msg": "操作成功",
  "data": {
    "total": 36,
    "records": [
      {
        "id": "550e8400-e29b-41d4-a716-446655440001",
        "title": "如何缓解焦虑情绪",
        "coverImage": "/upload/article/cover/2026/12/8f2c9a1b.png",
        "categoryId": 2,
        "categoryName": "情绪管理",
        "authorName": "admin",
        "readCount": 128,
        "status": 1,
        "updatedAt": "2026-12-01 10:00:00",
        "publishedAt": "2026-11-30 09:00:00"
      }
    ]
  }
}
```

---

#### 4.2.3 OSS 直传（上传封面）

> 浏览器不经过后端传输文件：先向后端要签名凭证，再直接 POST 到 OSS，最后回调后端确认落库。
> 需要管理员身份，且 OSS Bucket 必须配置 CORS（允许前端来源 + `POST`）。

**整体流程**

```
前端                          后端                        阿里云 OSS
 |  POST /file/upload/policy    |                             |
 |----------------------------->| 生成 key / policy / 签名     |
 |<-----------------------------| { host, key, policy, ... }  |
 |  POST {host}  multipart/form-data（file 放最后）            |
 |------------------------------------------------------------>|
 |<------------------------------------------------------------| 200
 |  POST /file/upload/confirm   |                             |
 |----------------------------->| HEAD 校验大小，写文件台账      |
 |<-----------------------------| { filePath: "/upload/<key>" }|
```

**第一步：获取直传凭证**

| 项 | 值 |
|---|---|
| 方法与路径 | `POST /api/file/upload/policy` |
| 权限 | 管理员 |
| 请求类型 | `application/json` |
| 前端调用 | `src/api/admin.js` → `uploadPolicy()`（由 `uploadFile()` 内部调用） |

请求参数：

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `fileName` | string | 是 | 原始文件名，用于提取扩展名 |
| `businessType` | string | 是 | 固定 `ARTICLE` |
| `businessId` | string | 是 | 文章 ID；新建时前端生成 UUID |
| `businessField` | string | 是 | 固定 `cover` |

```json
{
  "fileName": "cover.jpg",
  "businessType": "ARTICLE",
  "businessId": "8f2c9a1b-3c4d-4e5f-9a6b-7c8d9e0f1a2b",
  "businessField": "cover"
}
```

限制条件（后端已写入 policy，OSS 会校验）：

- 扩展名仅支持 `jpg`、`jpeg`、`png`、`gif`、`webp`、`bmp`；
- 文件大小 1B ~ 5MB；
- `Content-Type` 必须与扩展名对应（如 `.jpg` → `image/jpeg`）；
- 对象 key 固定为 `article/cover/{yyyy}/{MM}/{32位uuid}.{ext}`。

响应 data（`UploadPolicyVO`）：

| 字段 | 类型 | 说明 |
|---|---|---|
| `host` | string | OSS Bucket 域名，直传目标地址 |
| `key` | string | 后端生成的对象 key |
| `policy` | string | Base64 编码的上传策略 |
| `signature` | string | OSS 签名 |
| `accessKeyId` | string | AccessKeyId（不含 Secret） |
| `contentType` | string | 与 policy 条件一致的 Content-Type |

```json
{
  "code": "200",
  "msg": "操作成功",
  "data": {
    "host": "https://<bucket>.oss-cn-beijing.aliyuncs.com",
    "key": "article/cover/2026/12/264f12b9c21f465da584ee27e2cc8d96.jpg",
    "policy": "<Base64>",
    "signature": "<签名>",
    "accessKeyId": "<AccessKeyId>",
    "contentType": "image/jpeg"
  }
}
```

**第二步：浏览器直传 OSS**

以 `multipart/form-data` POST 到 `host`，表单字段顺序如下（`file` 必须最后）：

| 字段 | 值 |
|---|---|
| `key` | 凭证中的 `key` |
| `policy` | 凭证中的 `policy` |
| `OSSAccessKeyId` | 凭证中的 `accessKeyId` |
| `signature` | 凭证中的 `signature` |
| `success_action_status` | `200` |
| `Content-Type` | 凭证中的 `contentType` |
| `file` | 文件本身（**最后追加**） |

> 直传使用原生 `fetch`，不要走 Axios 实例（`baseURL` 与 `token` 都是给后端用的）。
> Bucket 需配置跨域：来源包含前端地址（如 `http://localhost:5173`），方法至少 `POST`，暴露 `ETag`、`x-oss-request-id`。

**第三步：确认上传**

| 项 | 值 |
|---|---|
| 方法与路径 | `POST /api/file/upload/confirm` |
| 权限 | 管理员 |
| 请求类型 | `application/json` |
| 前端调用 | `src/api/admin.js` → `uploadConfirm()`（由 `uploadFile()` 内部调用） |

请求参数：

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `key` | string | 是 | 直传时使用的对象 key |
| `originalName` | string | 是 | 原始文件名 |
| `businessType` | string | 是 | 固定 `ARTICLE` |
| `businessId` | string | 是 | 文章 ID |
| `businessField` | string | 是 | 固定 `cover` |

```json
{
  "key": "article/cover/2026/12/264f12b9c21f465da584ee27e2cc8d96.jpg",
  "originalName": "cover.jpg",
  "businessType": "ARTICLE",
  "businessId": "8f2c9a1b-3c4d-4e5f-9a6b-7c8d9e0f1a2b",
  "businessField": "cover"
}
```

响应 data（`FileUploadVO`）：

| 字段 | 类型 | 说明 |
|---|---|---|
| `filePath` | string | 相对路径 `/upload/<key>`；配置 CDN 时为 CDN 绝对地址 |

```json
{
  "code": "200",
  "msg": "操作成功",
  "data": { "filePath": "/upload/article/cover/2026/12/264f12b9c21f465da584ee27e2cc8d96.jpg" }
}
```

后端确认逻辑：校验 key 格式与前缀 → `HEAD` 检查对象是否存在及大小 → 写入 `sys_file_info` 台账；任一步失败会回删对象并返回业务异常。

---

#### 4.2.4 新增文章

> 管理员创建文章，默认状态为「已发布」。

| 项 | 值 |
|---|---|
| 方法与路径 | `POST /api/knowledge/article` |
| 权限 | 管理员 |
| 请求类型 | `application/json` |
| 前端调用 | `src/api/admin.js` → `createArticle()` |

**请求参数**（`ArticleCreateDTO`）

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `id` | string | 否 | 前端生成的 UUID；不传则由后端生成 |
| `title` | string | 是 | 标题，≤ 200 字符 |
| `content` | string | 是 | 富文本 HTML，≤ 5000 字符 |
| `coverImage` | string | 否 | 封面路径（`confirm` 返回的 `filePath`） |
| `categoryId` | number | 是 | 分类 ID，必须存在且启用 |
| `summary` | string | 否 | 摘要，≤ 1000 字符 |
| `tags` | string | 否 | 标签，逗号分隔，如 `情绪管理,焦虑` |

```json
{
  "id": "8f2c9a1b-3c4d-4e5f-9a6b-7c8d9e0f1a2b",
  "title": "如何缓解焦虑情绪",
  "content": "<p>正文 HTML</p>",
  "coverImage": "/upload/article/cover/2026/12/264f12b9c21f465da584ee27e2cc8d96.jpg",
  "categoryId": 2,
  "summary": "文章摘要",
  "tags": "情绪管理,焦虑,放松"
}
```

**响应 data**：文章 ID（string）

```json
{ "code": "200", "msg": "操作成功", "data": "8f2c9a1b-3c4d-4e5f-9a6b-7c8d9e0f1a2b" }
```

**业务约束**：分类不存在或停用返回「分类不存在或已停用」；ID 重复返回「文章已存在」。

---

#### 4.2.5 文章详情

> 前台阅读与后台编辑共用。普通用户阅读已发布文章时阅读量 +1。

| 项 | 值 |
|---|---|
| 方法与路径 | `GET /api/knowledge/article/{id}` |
| 权限 | 可选登录 |
| 路径参数 | `id`：文章 ID（string） |
| 前端调用 | 前台 `src/api/frontend.js` → `getKnowledgeDetail()`；后台 `src/api/admin.js` → `getArticleDetail()` |

**可见性**

| 访问者 | 可查看范围 | 阅读量 |
|---|---|---|
| 游客 / 普通用户 | 仅 `status = 1` | +1 |
| 管理员 | 全部状态（草稿、下线也可编辑） | 不变 |

非管理员访问未发布文章返回业务异常「文章不存在或暂未发布」。

**响应 data**（`KnowledgeArticleDetailVO`）

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | string | 文章 ID |
| `title` | string | 标题 |
| `summary` | string | 摘要 |
| `content` | string | 正文 HTML |
| `coverImage` | string | 封面路径 |
| `categoryId` | number | 分类 ID |
| `categoryName` | string | 分类名称 |
| `authorName` | string | 作者名称 |
| `readCount` | number | 阅读量 |
| `status` | number | `0/1/2` |
| `tags` | string | 逗号分隔标签 |
| `tagArray` | string[] | 标签数组，供前台展示与后台回显 |
| `createdAt` | string | 创建时间 |
| `updatedAt` | string | 更新时间 |
| `publishedAt` | string | 发布时间 |

```json
{
  "code": "200",
  "msg": "操作成功",
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440001",
    "title": "如何缓解焦虑情绪",
    "summary": "文章摘要",
    "content": "<p>正文 HTML</p>",
    "coverImage": "/upload/article/cover/2026/12/8f2c9a1b.png",
    "categoryId": 2,
    "categoryName": "情绪管理",
    "authorName": "admin",
    "readCount": 129,
    "status": 1,
    "tags": "情绪管理,焦虑",
    "tagArray": ["情绪管理", "焦虑"],
    "createdAt": "2026-11-30 09:00:00",
    "updatedAt": "2026-12-01 10:00:00",
    "publishedAt": "2026-11-30 09:00:00"
  }
}
```

---

#### 4.2.6 更新文章

> 更新文章内容，不修改状态、作者与发布时间。

| 项 | 值 |
|---|---|
| 方法与路径 | `PUT /api/knowledge/article/{id}` |
| 权限 | 管理员 |
| 路径参数 | `id`：文章 ID |
| 请求类型 | `application/json` |
| 前端调用 | `src/api/admin.js` → `updateArticle()` |

**请求参数**（`ArticleUpdateDTO`）

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `title` | string | 是 | 标题，≤ 200 字符 |
| `content` | string | 是 | 正文 HTML，≤ 5000 字符 |
| `coverImage` | string | 否 | 封面路径，传空串会置空 |
| `categoryId` | number | 是 | 分类 ID，必须存在且启用 |
| `summary` | string | 否 | 摘要 |
| `tags` | string | 否 | 逗号分隔标签 |

```json
{
  "title": "如何缓解焦虑情绪（修订版）",
  "content": "<p>正文 HTML</p>",
  "coverImage": "/upload/article/cover/2026/12/8f2c9a1b.png",
  "categoryId": 2,
  "summary": "文章摘要",
  "tags": "情绪管理,焦虑,正念"
}
```

**响应**：`data` 为 `null`

```json
{ "code": "200", "msg": "操作成功", "data": null }
```

---

#### 4.2.7 发布 / 下线

| 项 | 值 |
|---|---|
| 方法与路径 | `PUT /api/knowledge/article/{id}/status` |
| 权限 | 管理员 |
| 路径参数 | `id`：文章 ID |
| 前端调用 | `src/api/admin.js` → `changeArticleStatus()` |

**请求参数**

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `status` | number | 是 | `1` 发布；`2` 下线 |

```json
{ "status": 1 }
```

**说明**：发布时若 `publishedAt` 为空则补充为当前时间；下线不会清空发布时间。

**响应**：`data` 为 `null`。

---

#### 4.2.8 删除文章

> 物理删除；收藏表中的关联记录会级联删除。

| 项 | 值 |
|---|---|
| 方法与路径 | `DELETE /api/knowledge/article/{id}` |
| 权限 | 管理员 |
| 路径参数 | `id`：文章 ID |
| 请求体 | 无 |
| 前端调用 | `src/api/admin.js` → `deleteArticle()` |

**响应**：`data` 为 `null`；文章不存在时返回业务异常「文章不存在」。

---

### 4.3 心理咨询模块

#### 4.3.1 创建会话

> 开启一次咨询，保存用户首条消息，随后前端立即连接 SSE 获取 AI 回复。

| 项 | 值 |
|---|---|
| 方法与路径 | `POST /api/psychological-chat/session/start` |
| 权限 | 登录 |
| 请求类型 | `application/json` |
| 前端调用 | `src/api/frontend.js` → `startSession()` |

**请求参数**

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `initialMessage` | string | 是 | 用户第一条消息，≤ 500 字 |
| `sessionTitle` | string | 是 | 会话标题，前端生成，如 `小暖AI助手 - 2026/12/1 15:30:00` |

```json
{
  "initialMessage": "我最近总是睡不着，很焦虑",
  "sessionTitle": "小暖AI助手 - 2026/12/1 15:30:00"
}
```

**响应 data**

| 字段 | 类型 | 说明 |
|---|---|---|
| `sessionId` | string | 会话 ID，格式 `session_<数字id>` |
| `status` | string | 会话状态，正式会话为 `ACTIVE`，不能返回 `TEMP` |

```json
{
  "code": "200",
  "msg": "操作成功",
  "data": { "sessionId": "session_123", "status": "ACTIVE" }
}
```

> 后端在此接口持久化首条用户消息；前端只维护本地消息列表，不会重复提交。

---

#### 4.3.2 会话分页

> 用户端只看自己的会话；管理端可看全部会话。

| 项 | 值 |
|---|---|
| 方法与路径 | `GET /api/psychological-chat/sessions` |
| 权限 | 登录 |
| 前端调用 | 用户端 `src/api/frontend.js` → `getSessionList()`；管理端 `src/api/admin.js` → `getConsultationPage()` |

**查询参数**

| 场景 | 参数 |
|---|---|
| 用户端 | `pageNum`、`pageSize` |
| 管理端 | `current`、`size`（`total` 会被忽略） |

**响应 data**（`PageResult`）

`records[]` 字段：

| 字段 | 类型 | 使用端 | 说明 |
|---|---|---|---|
| `id` | number | 两端 | 会话数字 ID（消息、删除接口使用） |
| `sessionTitle` | string | 两端 | 会话标题 |
| `startedAt` | string | 用户端 | 开始时间 |
| `lastMessageTime` | string | 管理端 | 最后消息时间 |
| `lastMessageContent` | string | 两端 | 最后一条消息内容 |
| `messageCount` | number | 两端 | 消息数量 |
| `durationMinutes` | number | 用户端 | 会话时长（分钟） |
| `userNickname` | string | 管理端 | 用户昵称 |

```json
{
  "code": "200",
  "msg": "操作成功",
  "data": {
    "total": 1,
    "records": [
      {
        "id": 123,
        "sessionTitle": "小暖AI助手 - 2026/12/1 15:30:00",
        "startedAt": "2026-12-01 15:30:00",
        "lastMessageTime": "2026-12-01 15:45:00",
        "lastMessageContent": "谢谢你，我感觉好多了",
        "messageCount": 12,
        "durationMinutes": 15,
        "userNickname": "小张"
      }
    ]
  }
}
```

---

#### 4.3.3 会话消息

> 返回指定会话的全部消息，按时间正序。

| 项 | 值 |
|---|---|
| 方法与路径 | `GET /api/psychological-chat/sessions/{sessionId}/messages` |
| 权限 | 登录 |
| 路径参数 | `sessionId`：会话**数字 ID**（来自列表 `id`） |
| 前端调用 | `src/api/frontend.js` → `getSessionDetail()`；`src/api/admin.js` → `getSessionDetail()` |

**响应 data**：消息数组

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | number | 消息 ID |
| `senderType` | number | `1` 用户，`2` AI |
| `content` | string | 消息内容（AI 为 Markdown） |
| `createdAt` | string | 发送时间，字段名固定为 `createdAt` |

```json
{
  "code": "200",
  "msg": "操作成功",
  "data": [
    { "id": 1, "senderType": 1, "content": "我最近总是睡不着，很焦虑", "createdAt": "2026-12-01 15:30:10" },
    { "id": 2, "senderType": 2, "content": "听起来您最近承受了不少压力，愿意和我多说说吗？", "createdAt": "2026-12-01 15:30:15" }
  ]
}
```

---

#### 4.3.4 删除会话

| 项 | 值 |
|---|---|
| 方法与路径 | `DELETE /api/psychological-chat/sessions/{sessionId}` |
| 权限 | 登录 |
| 路径参数 | `sessionId`：会话**数字 ID** |
| 请求体 | 无 |
| 前端调用 | `src/api/frontend.js` → `deleteSession()` |

**响应**：`data` 为 `null`。

---

#### 4.3.5 会话情绪分析

> 对会话内容做情绪分析，返回主要情绪、风险等级与改善建议。

| 项 | 值 |
|---|---|
| 方法与路径 | `GET /api/psychological-chat/session/{sessionId}/emotion` |
| 权限 | 登录 |
| 路径参数 | `sessionId`：`session_<数字id>`（前端自动补前缀） |
| 前端调用 | `src/api/frontend.js` → `getSessionEmotion()` |

**响应 data**

| 字段 | 类型 | 说明 |
|---|---|---|
| `primaryEmotion` | string | 主要情绪，如 `焦虑` |
| `emotionScore` | number | 情绪强度 0~100 |
| `isNegative` | boolean | 是否负面情绪 |
| `riskLevel` | number | `0` 正常 / `1` 关注 / `2` 预警 / `3` 危机 |
| `riskDescription` | string | 风险描述 |
| `suggestion` | string | 温暖建议 |
| `improvementSuggestions` | string[] | 改善建议列表，**必须为数组** |

```json
{
  "code": "200",
  "msg": "操作成功",
  "data": {
    "primaryEmotion": "焦虑",
    "emotionScore": 65,
    "isNegative": true,
    "riskLevel": 2,
    "riskDescription": "近期焦虑水平偏高，建议适当休息并寻求专业帮助。",
    "suggestion": "试着做几次深呼吸，给自己一点放松的时间。",
    "improvementSuggestions": ["睡前减少使用手机", "尝试 10 分钟正念冥想", "白天进行 20 分钟散步"]
  }
}
```

> 页面直接访问 `improvementSuggestions.length`，返回 `null` 会报错；`riskLevel > 1` 时展示风险提示卡片。同一会话的分析结果会缓存，避免重复调用模型。

---

#### 4.3.6 AI 流式对话（SSE）

> 逐字返回 AI 回复，前端使用 `fetchEventSource` 直连。

| 项 | 值 |
|---|---|
| 方法与路径 | `POST /api/psychological-chat/stream` |
| 权限 | 登录 |
| 请求头 | `Content-Type: application/json`、`token: <token>`、`Accept: text/event-stream` |
| 响应类型 | `text/event-stream` |
| 前端调用 | `src/views/consultation.vue`（原生 `fetchEventSource`） |

**请求参数**

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `sessionId` | string | 是 | `session_<id>` 或创建接口返回的 ID |
| `userMessage` | string | 是 | 用户本轮消息，≤ 500 字 |

```json
{ "sessionId": "session_123", "userMessage": "我最近总是睡不着，很焦虑" }
```

**响应格式**

```
data: {"code":"200","data":{"content":"你好"}}

data: {"code":"200","data":{"content":"，我是小暖"}}

data: {"code":"200","data":{"content":"，愿意听你说说。"}}

event: done
data: {}
```

| 事件 | 说明 |
|---|---|
| 无 `event` 字段 | 增量内容，读取 `data.content` 追加到气泡 |
| `event: done` | 本次回复结束，前端停止接收并触发情绪分析 |
| `code` 非 `200` | 取 `message` 字段作为错误提示展示 |

**错误分片示例**

```
data: {"code":"500","message":"AI回复失败，请稍后重试"}
```

---

### 4.4 情绪日记模块

#### 4.4.1 提交情绪日记

| 项 | 值 |
|---|---|
| 方法与路径 | `POST /api/emotion-diary` |
| 权限 | 登录 |
| 请求类型 | `application/json` |
| 前端调用 | `src/api/frontend.js` → `addEmotionDiary()` |

**请求参数**

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `diaryDate` | string | 是 | 记录日期 `YYYY-MM-DD`，默认今天 |
| `moodScore` | number | 是 | 情绪评分 1~10 |
| `dominantEmotion` | string | 否 | 主要情绪，取值见数据字典 |
| `emotionTriggers` | string | 否 | 触发因素，≤ 1000 字 |
| `diaryContent` | string | 否 | 今日感想，≤ 2000 字 |
| `sleepQuality` | number | 否 | 睡眠质量 1~5 |
| `stressLevel` | number | 否 | 压力水平 1~5 |

```json
{
  "diaryDate": "2026-12-01",
  "moodScore": 8,
  "dominantEmotion": "开心",
  "emotionTriggers": "今天和朋友一起吃了顿饭",
  "diaryContent": "整体状态不错，晚上准备早点睡。",
  "sleepQuality": 4,
  "stressLevel": 2
}
```

**响应**：`data` 为 `null`；提交成功后前端提示并重置表单。

> AI 情绪分析由后台异步任务完成，写入 `aiEmotionAnalysis` 字段，不阻塞本次提交。

---

#### 4.4.2 后台情绪日志分页

| 项 | 值 |
|---|---|
| 方法与路径 | `GET /api/emotion-diary/admin/page` |
| 权限 | 管理员 |
| 前端调用 | `src/api/admin.js` → `getEmotionalPage()` |

**查询参数**

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `current` | number | 否 | 当前页（不是 `currentPage`） |
| `size` | number | 否 | 每页条数 |
| `userId` | number | 否 | 用户 ID |
| `moodScreRange` | string | 否 | `"1-3"`、`"4-6"`、`"7-10"`（字段名沿用前端拼写） |

```bash
GET /api/emotion-diary/admin/page?current=1&size=10&userId=10&moodScreRange=7-10
```

**响应 data**（`PageResult`）

`records[]` 字段：

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | number/string | 日记 ID（删除使用） |
| `userId` | number/string | 用户 ID |
| `username` | string | 用户名 |
| `nickname` | string | 昵称 |
| `diaryDate` | string | 记录日期 `YYYY-MM-DD` |
| `moodScore` | number | 情绪评分 1~10 |
| `dominantEmotion` | string | 主要情绪 |
| `emotionTriggers` | string | 触发因素 |
| `diaryContent` | string | 日记正文 |
| `sleepQuality` | number | 睡眠质量 1~5 |
| `stressLevel` | number | 压力水平 1~5 |
| `aiEmotionAnalysis` | string | AI 分析结果 **JSON 字符串**，异步生成前可能为空 |
| `createdAt` | string | 创建时间 |
| `updatedAt` | string | 更新时间 |

```json
{
  "code": "200",
  "msg": "操作成功",
  "data": {
    "total": 1,
    "records": [
      {
        "id": 1,
        "userId": 10,
        "username": "xiaozhang",
        "nickname": "小张",
        "diaryDate": "2026-12-01",
        "moodScore": 8,
        "dominantEmotion": "开心",
        "emotionTriggers": "今天和朋友一起吃了顿饭",
        "diaryContent": "整体状态不错，晚上准备早点睡。",
        "sleepQuality": 4,
        "stressLevel": 2,
        "aiEmotionAnalysis": "{\"primaryEmotion\":\"快乐\",\"emotionScore\":30,\"riskLevel\":0,\"isNegative\":false,\"suggestion\":\"保持当前节奏\",\"riskDescription\":\"暂无风险\",\"improvementSuggestions\":[\"规律作息\"]}",
        "createdAt": "2026-12-01 21:00:00",
        "updatedAt": "2026-12-01 21:00:00"
      }
    ]
  }
}
```

**`aiEmotionAnalysis` 解析后的字段**

| 字段 | 类型 | 说明 |
|---|---|---|
| `primaryEmotion` | string | 主要情绪 |
| `emotionScore` | number | 情绪强度 0~100 |
| `riskLevel` | number | 风险等级 0~3 |
| `isNegative` | boolean | 是否负面情绪 |
| `suggestion` | string | 专业建议 |
| `riskDescription` | string | 风险描述 |
| `improvementSuggestions` | string[] | 改善建议数组 |

> 前端会对该字段做 `JSON.parse`，所以必须是字符串；解析后直接遍历 `improvementSuggestions`，有值时必须是数组。

---

#### 4.4.3 删除情绪日记

| 项 | 值 |
|---|---|
| 方法与路径 | `DELETE /api/emotion-diary/admin/{id}` |
| 权限 | 管理员 |
| 路径参数 | `id`：日记 ID |
| 请求体 | 无 |
| 前端调用 | `src/api/admin.js` → `deleteEmotional()` |

**响应**：`data` 为 `null`。

---

### 4.5 数据分析模块

#### 4.5.1 后台数据总览

> 返回首页统计卡片与三张趋势图的数据。

| 项 | 值 |
|---|---|
| 方法与路径 | `GET /api/data-analytics/overview` |
| 权限 | 管理员 |
| 请求参数 | 无 |
| 前端调用 | `src/api/admin.js` → `getAnalyticsOverview()` |

**响应 data**

| 字段 | 类型 | 说明 |
|---|---|---|
| `systemOverview` | object | 顶部统计卡片 |
| `emotionTrend` | array | 情绪趋势折线图 |
| `consultationStats` | object | 咨询会话统计 |
| `userActivity` | array | 用户活跃度趋势 |

`systemOverview`：

| 字段 | 类型 | 说明 |
|---|---|---|
| `totalUsers` | number | 总用户数 |
| `activeUsers` | number | 活跃用户数 |
| `totalDiaries` | number | 情绪日志总数 |
| `todayNewDiaries` | number | 今日新增日记 |
| `totalSessions` | number | 咨询会话总数 |
| `todayNewSessions` | number | 今日新增会话 |
| `avgMoodScore` | number | 平均情绪评分（0~10） |

`emotionTrend[]`：

| 字段 | 类型 | 说明 |
|---|---|---|
| `date` | string | 日期，如 `2026-12-01` |
| `avgMoodScore` | number | 当日平均情绪评分 |
| `recordCount` | number | 当日记录数 |

`consultationStats`：

| 字段 | 类型 | 说明 |
|---|---|---|
| `totalSessions` | number | 总会话数 |
| `avgDurationMinutes` | number | 平均时长（分钟） |
| `dailyTrend` | array | 每日趋势：`{ date, sessionCount, userCount }` |

`userActivity[]`：

| 字段 | 类型 | 说明 |
|---|---|---|
| `date` | string | 日期 |
| `activeUsers` | number | 活跃用户数 |
| `newUsers` | number | 新增用户数 |
| `diaryUsers` | number | 记录日记的用户数 |
| `consultationUsers` | number | 发起咨询的用户数 |

```json
{
  "code": "200",
  "msg": "操作成功",
  "data": {
    "systemOverview": {
      "totalUsers": 100,
      "activeUsers": 50,
      "totalDiaries": 300,
      "todayNewDiaries": 10,
      "totalSessions": 80,
      "todayNewSessions": 5,
      "avgMoodScore": 7.2
    },
    "emotionTrend": [
      { "date": "2026-11-30", "avgMoodScore": 7.0, "recordCount": 12 },
      { "date": "2026-12-01", "avgMoodScore": 7.2, "recordCount": 10 }
    ],
    "consultationStats": {
      "totalSessions": 80,
      "avgDurationMinutes": 12,
      "dailyTrend": [
        { "date": "2026-11-30", "sessionCount": 8, "userCount": 6 },
        { "date": "2026-12-01", "sessionCount": 5, "userCount": 4 }
      ]
    },
    "userActivity": [
      { "date": "2026-11-30", "activeUsers": 20, "newUsers": 3, "diaryUsers": 10, "consultationUsers": 6 },
      { "date": "2026-12-01", "activeUsers": 18, "newUsers": 2, "diaryUsers": 9, "consultationUsers": 4 }
    ]
  }
}
```

> 四个顶层字段必须同时返回且结构完整，页面会在 `systemOverview` 存在后直接对数组调用 `.map`。

---

## 5. 流式对话（SSE）协议

### 5.1 时序

```
前端                              后端
 |  POST /session/start             |
 |--------------------------------->|  创建会话，保存首条用户消息
 |<---------------------------------|  { sessionId, status }
 |                                  |
 |  POST /stream (SSE)              |
 |--------------------------------->|  调用大模型，逐 token 输出
 |<--- data: {content:"..."} -------|
 |<--- data: {content:"..."} -------|
 |<--- event: done -----------------|
 |                                  |
 |  GET /session/{id}/emotion       |
 |--------------------------------->|  生成（或读取缓存的）情绪分析
 |<---------------------------------|
```

### 5.2 后端实现要求

1. HTTP 状态 200，响应头 `Content-Type: text/event-stream;charset=UTF-8`；
2. 每个分片以 `data: ` 开头，内容是 JSON 字符串，以空行结束；
3. 内容分片固定为 `{"code":"200","data":{"content":"增量文本"}}`；
4. 输出完成后必须发送 `event: done`，否则前端一直停留在「正在输入」；
5. 异常分片为 `{"code":"500","message":"错误说明"}`；
6. 生产环境需关闭代理缓冲（如 Nginx `X-Accel-Buffering: no`）并放宽长连接超时。

---

## 6. 联调注意事项

1. **code 必须是字符串**：成功为 `"200"`，登录失效为 `"401"`，前端用严格相等判断。
2. **鉴权失败仍是 HTTP 200**：后端在 body 中返回 `code = "401"`，不是 HTTP 401。
3. **token 请求头名为 `token`**：不是 `Authorization`；SSE 同样使用该头。
4. **文章状态类型**：请求参数可用字符串（Spring 自动转数字），响应中的 `status` 必须是数字。
5. **分页参数三套写法**：`currentPage/size`、`pageNum/pageSize`、`current/size`，后端已统一兼容。
6. **文章分页 `size` 上限为 10**：传更大值会按 10 返回。
7. **会话 ID 有两种形态**：列表/消息/删除用数字 `id`；创建返回、SSE、情绪分析用 `session_<id>`。
8. **注册成功必须返回空 data**；业务失败统一 `code = "BUSINESS_ERROR"`、说明在 `msg`。
9. **`improvementSuggestions` 必须是数组**：多处页面直接访问 `.length` 或 `v-for`。
10. **`aiEmotionAnalysis` 必须是 JSON 字符串**：前端会 `JSON.parse`，异步生成前可能为空，页面需判空。
11. **文章详情同时返回 `tags` 与 `tagArray`**：保证前台展示与后台编辑回显。
12. **文章 ID 为字符串（UUID）**：新增时前端可能先生成 ID，后端需兼容。
13. **情绪日志查询字段名是 `moodScreRange`**（前端拼写少了一个 `o`），后端按此接收。
14. **封面上传采用 OSS 直传**：`policy` → 浏览器 POST OSS → `confirm`；`file` 必须放在表单最后，`Content-Type` 与凭证保持一致。
15. **OSS 必须配置 CORS**：来源包含前端地址、方法至少 `POST`；否则浏览器报 `Failed to fetch`，但服务端/curl 能上传成功。
16. **图片路径不要硬编码域名**：`filePath` 可能是 `/upload/**` 相对路径或 CDN 绝对地址，统一交给 `resolveImageUrl()`。
17. **Axios 超时 5 秒**：直传与 SSE 走原生 `fetch`，不受影响；统计报表若变慢需评估。
18. **权限**：管理员接口在后端额外校验 `userType = 2`；无 token 返回 `401`，非管理员返回 `BUSINESS_ERROR`。

---

## 7. 前端调用索引

| 接口 | API 定义 | 页面 / 组件 |
|---|---|---|
| `POST /api/user/login` | `src/api/admin.js` → `login()` | `src/views/login.vue` |
| `POST /api/user/add` | `src/api/frontend.js` → `register()` | `src/views/register.vue` |
| `POST /api/user/logout` | `src/api/admin.js` → `logout()` | `src/components/Navbar.vue`、`FrontendLayout.vue` |
| `GET /api/knowledge/category/tree` | `src/api/admin.js` → `categoryTree()` | `src/views/knowledge.vue` |
| `GET /api/knowledge/article/page` | `src/api/admin.js` → `articlePage()`；`frontend.js` → `getKnowledgeList()` | `knowledge.vue`、`frontendKnowledge.vue` |
| `POST /api/file/upload/policy` | `src/api/admin.js` → `uploadPolicy()` | `ArticleDialog.vue`（经 `uploadFile()`） |
| `POST /api/file/upload/confirm` | `src/api/admin.js` → `uploadConfirm()` | `ArticleDialog.vue`（经 `uploadFile()`） |
| `POST /api/knowledge/article` | `src/api/admin.js` → `createArticle()` | `ArticleDialog.vue` |
| `GET /api/knowledge/article/{id}` | `src/api/admin.js` → `getArticleDetail()`；`frontend.js` → `getKnowledgeDetail()` | `knowledge.vue`、`articleDetail.vue` |
| `PUT /api/knowledge/article/{id}` | `src/api/admin.js` → `updateArticle()` | `ArticleDialog.vue` |
| `PUT /api/knowledge/article/{id}/status` | `src/api/admin.js` → `changeArticleStatus()` | `knowledge.vue` |
| `DELETE /api/knowledge/article/{id}` | `src/api/admin.js` → `deleteArticle()` | `knowledge.vue` |
| `POST /api/psychological-chat/session/start` | `src/api/frontend.js` → `startSession()` | `consultation.vue` |
| `GET /api/psychological-chat/sessions` | `frontend.js` → `getSessionList()`；`admin.js` → `getConsultationPage()` | `consultation.vue`、`consultations.vue` |
| `GET /api/psychological-chat/sessions/{id}/messages` | `frontend.js` → `getSessionDetail()`；`admin.js` → `getSessionDetail()` | `consultation.vue`、`consultations.vue` |
| `DELETE /api/psychological-chat/sessions/{id}` | `src/api/frontend.js` → `deleteSession()` | `consultation.vue` |
| `GET /api/psychological-chat/session/{id}/emotion` | `src/api/frontend.js` → `getSessionEmotion()` | `consultation.vue` |
| `POST /api/psychological-chat/stream` | 原生 `fetchEventSource` | `consultation.vue` |
| `POST /api/emotion-diary` | `src/api/frontend.js` → `addEmotionDiary()` | `emotionDiary.vue` |
| `GET /api/emotion-diary/admin/page` | `src/api/admin.js` → `getEmotionalPage()` | `emotional.vue` |
| `DELETE /api/emotion-diary/admin/{id}` | `src/api/admin.js` → `deleteEmotional()` | `emotional.vue` |
| `GET /api/data-analytics/overview` | `src/api/admin.js` → `getAnalyticsOverview()` | `dashboard.vue` |
