# 心理健康助手（Mental Health Assistant）

基于 Spring Boot + Vue 3 的 AI 心理健康服务平台，包含 AI 心理咨询、情绪日记分析、心理健康知识库、数据统计与文件上传等模块。

## 技术栈

**后端**

- Java 17 / Spring Boot 4.0.9 / Maven 多模块（`mental-common`、`mental-pojo`、`mental-server`）
- Spring Security 7 + JWT（jti 黑名单存 Redis）
- MyBatis + PageHelper
- MySQL 8、Redis 7
- Spring AI（DeepSeek 对话模型）
- 阿里云 OSS（浏览器直传 + PostObject 签名，支持私有桶）

**前端**

- Vue 3 + Vite 7
- Element Plus
- Axios（统一拦截器：HTTP 200 + 业务 code）

## 目录结构

```
.
├─ backend/                 # 后端 Maven 工程
│  ├─ pom.xml
│  ├─ mental-common/        # 通用工具、异常、统一返回、JWT
│  ├─ mental-pojo/          # DTO / VO / Entity
│  └─ mental-server/        # Controller / Service / Mapper / 配置
├─ frontend/                # 前端 Vue 工程
├─ database/                # 数据库脚本（schema + 种子数据）
├─ docs/                    # 接口文档等
├─ deploy/                  # 可选：本地部署编排
└─ README.md
```

## 功能模块

- **用户与鉴权**：注册、登录、退出登录（Redis jti 黑名单）、管理员与普通用户权限区分
- **AI 心理咨询**：会话管理、流式对话、咨询记录查询（管理员可查看全部）
- **情绪日记**：日记增删改查、异步情绪分析（任务行 + 内容快照 + 行锁，不改动原表结构与前端）
- **知识库**：分类树、文章分页/详情、管理端文章增删改查、发布与下线、阅读量统计
- **文件上传**：封面图经后端签发凭证后由浏览器直传 OSS，确认接口写入文件台账
- **数据统计**：咨询、日记等运营数据概览

## 快速开始

### 环境要求

| 依赖 | 版本 |
| --- | --- |
| JDK | 17+ |
| Maven | 3.9+ |
| MySQL | 8.x |
| Redis | 7.x |
| Node.js | 18+ |

### 1. 初始化数据库

```bash
# 创建数据库
mysql -uroot -p -e "CREATE DATABASE IF NOT EXISTS mental_health_assistant DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;"

# 导入表结构与种子数据（已脱敏）
mysql -uroot -p mental_health_assistant < database/schema.sql
```

导入后自带演示账号，密码均为 `123456`：

| 账号 | 角色 |
| --- | --- |
| `admin` | 管理员 |
| `user002` | 普通用户 |

### 2. 配置后端

默认激活 `dev` 环境（`spring.profiles.active: dev`），本地配置放在：

```
backend/mental-server/src/main/resources/application-dev.yml
```

该文件已被 `.gitignore` 忽略，**不要提交**。需要填写：

```yaml
spring:
  datasource:
    url: jdbc:mysql://127.0.0.1:3306/mental_health_assistant
    username: <数据库用户名>
    password: <数据库密码>
  data:
    redis:
      host: 127.0.0.1
      port: 6379
      password: <Redis 密码，无则留空>
  ai:
    deepseek:
      api-key: <DeepSeek API Key>

nie:
  jwt:
    secret: <Base64 编码的 HS256 密钥>
  oss:
    endpoint: <OSS Endpoint，如 oss-cn-beijing.aliyuncs.com>
    access-key-id: <AccessKeyId>
    access-key-secret: <AccessKeySecret>
    bucket-name: <Bucket 名称>
    cdn-domain: <CDN 域名，未配置留空>
```

> 使用 OSS 直传时，需要在 OSS 控制台为该 Bucket 配置跨域（CORS）：来源为前端地址（如 `http://localhost:5173`），方法至少包含 `POST`，暴露 `ETag`、`x-oss-request-id`。

### 3. 启动后端

```bash
cd backend
mvn -DskipTests package
java -jar mental-server/target/mental-server-0.0.1-SNAPSHOT.jar
```

默认端口 `8080`。若本机 Redis 尚未启动，可临时关闭对话记忆的自动建表：

```bash
java -jar mental-server/target/mental-server-0.0.1-SNAPSHOT.jar \
  --spring.ai.chat.memory.repository.redis.initialize-schema=false
```

### 4. 启动前端

```bash
cd frontend
npm install
npm run dev
```

访问 `http://localhost:5173`，Vite 已将 `/api` 代理到 `http://localhost:8080`。

## 接口文档

见 [docs/API.md](docs/API.md)。接口统一返回：

```json
{ "code": "200", "msg": "操作成功", "data": {} }
```

鉴权失败时 HTTP 状态仍为 200，业务码为 `401`；前端拦截器据此跳转登录。

## 安全说明

- 数据库口令、JWT 密钥、DeepSeek Key、OSS 密钥等仅存放于本地 `application-dev.yml`，仓库中不包含任何真实凭据。
- 上传采用后端签发 PostObject 凭证 + 限制 key 前缀 / Content-Type / 大小，浏览器直传后由后端 `HEAD` 校验并落台账。
