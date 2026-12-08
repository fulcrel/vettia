<h1 align="center">Vettia</h1>

<p align="center">
  <strong>面向 AI 时代的开源自部署技术一面平台 — 让候选人在本机用任意 IDE 与 AI 工具解决真实工程问题，自动产出 40/40/20 结构化正式面评报告。</strong>
</p>

<p align="center">
  <a href="https://fulcrel.com/vettia"><img src="https://img.shields.io/badge/demo-fulcrel.com%2Fvettia-4f46e5" alt="在线交互演示" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/github/license/fulcrel/vettia" alt="Apache-2.0 License" /></a>
  <a href="https://github.com/fulcrel/vettia/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/fulcrel/vettia/ci.yml?label=CI" alt="CI Status" /></a>
  <a href="https://github.com/fulcrel/vettia/releases"><img src="https://img.shields.io/github/v/release/fulcrel/vettia?include_prereleases" alt="Release" /></a>
  <img src="https://img.shields.io/badge/node-%3E%3D22.12-339933?logo=node.js&logoColor=white" alt="Node >= 22.12" />
</p>

<p align="center">
  <a href="https://fulcrel.com/vettia"><strong>在线交互演示</strong></a> ·
  <a href="./README.md">English</a> ·
  <a href="./README_CN.md">简体中文</a> ·
  <a href="./docs/EVALUATION_RUBRIC.md">40/40/20 评判标准</a> ·
  <a href="./SECURITY.md">安全说明</a>
</p>

<p align="center">
  <img src="./docs/assets/demo.gif" alt="Vettia 交互演示 — 40/40/20 面试评价报告与代码工作台" width="100%" />
</p>

---

## 为什么做 Vettia？

传统的研发一面往往陷入两个极端：要么禁用 AI 考背诵算法（与真实工程脱节），要么发一份无过程记录的 Take-Home 作业（候选人整段丢给 Coding Agent 生成后根本看不出思考深度与代码掌控力）。

**Vettia** 采用更贴近 AI 时代真实研发的方式：面试官一键签发**带有效期的一次性安全链接**；候选人在本机使用最顺手的语言、IDE 和任意 AI 工具解决刻意留白的端到端工程题、本地跑通并录屏演示；后台自动产出严格区分“对人能力评价”与“客观交付证据”的**《技术一面面试评价报告》**。

| 对比维度 | 传统算法刷题平台 | 普通 Take-Home 作业 | 实时视频写代码 | **Vettia** |
|---|---|---|---|---|
| 允许本机 IDE 与任意 AI 工具 | 通常禁用 | 允许 | 部分受限 | **原生鼓励，直接考察协作能力** |
| 岗位与语言限制 | 仅限指定语言/题型 | 不限 | 不限 | **全技术岗通用（CLI / Web / 任意栈）** |
| 过程可追溯性 | 仅敲键记录 | 无过程记录 | 需全程盯屏 | **双轨录屏 + 30 秒关键帧冗余** |
| 防 Agent 一键通关 | 无 | 靠人工经验 | 靠临场追问 | **公开题面与服务端暗标 `hidden_rubric` 严格隔离** |
| 链接防转发与泄露 | 账号体系 | 极易泄露转发 | 会议链接 | **256-bit 令牌仅存哈希，开考即原子作废** |
| 部署与隐私成本 | 云端 SaaS | 手动管理 | 云端 SaaS | **单进程 Node + SQLite WAL，完全本地自部署** |

### 诚实的适用边界（Non-Goals）
- **不提供云端 IDE 或服务端代码执行沙箱**：候选人在本机开发并录屏演示，服务端绝不执行不可信代码。
- **不做侵入式监考插件**：仅使用浏览器标准 `getDisplayMedia`（明示授权），并支持一键永久销毁录屏与代码包。
- **定位中小团队与自部署场景**：零外置数据库（单机 SQLite WAL + 本地磁盘），开箱即用，不强制依赖 Postgres / Redis / 对象存储。
- **辅助决策而非替代面试官**：AI 输出带置信度声明（`HIGH` / `MEDIUM` / `LOW`）的结构化依据，最终“通过 / 待定 / 不通过”始终由面试官拍板。

---

## 30 秒快速开始

> **只想先体验界面？** 直接在浏览器打开免部署 **[在线交互式 40/40/20 面评工作台 Demo](https://fulcrel.com/vettia)**。

### 方式一：Docker Compose（推荐，内置 Node 22 与 `ffmpeg`）

```bash
git clone https://github.com/fulcrel/vettia.git
cd vettia
docker compose up -d --build
```

打开 **[http://localhost:3200/admin](http://localhost:3200/admin)** 创建首个管理员账号，点击 **“载入演示样例”** 即可在**零 API Key** 下直接预览完整的 40/40/20 面试评价报告与全宽代码工作台。

### 方式二：本地开发运行

前置依赖：Node.js `>= 22.12.0`（使用内置 `node:sqlite`）、`pnpm`、`ffmpeg`。

```bash
pnpm install
cp .env.example .env
pnpm dev
```

也可通过 CLI 预置 2 场脱敏演示场次（1 份高级工程师高分通过样例 + 1 份 R2 根本能力红线淘汰样例）：

```bash
pnpm seed:demo
```

<details>
<summary><strong>生产环境 HTTPS 配置说明</strong></summary>

部署在 Nginx / Caddy / Traefik 等 HTTPS 反向代理后时，请在 `.env` 或 `docker-compose.yml` 中配置 `COOKIE_SECURE=true` 与公网 `APP_BASE_URL`。

</details>

---

## 核心特性

- **40/40/20 三维正交评判体系（80% 人的根本能力 + 20% AI 协同与落地）**
  - **D1 思维与问题定义（40%）**：抓问题本质、收敛留白假设、核心逻辑与边界推理严密。
  - **D2 架构与系统设计（40%）**：抽象克制清晰、选型贴合约束、通才视角打通容错与端到端闭环。
  - **D3 AI 协同与落地验证（20%）**：用上下文约束驾驭 AI、审查清理幻觉冗余、测试与演示闭环。
  - 内置确定性裁决引擎：BARS L1–L4 行为锚定 + 按目标职级门槛（初中级 / 高级 / 资深架构师）+ 4 条硬红线（R1 偏题、R2 根本能力一票否决、R3 合规风险、R4 关键证据缺失降级），详见 [评判标准文档](./docs/EVALUATION_RUBRIC.md)。
- **三域解耦的面评工作台**
  - **面试评价报告**、**交付代码与录屏**、**题目与审计** 独立分层；HL / LL 严禁混入文件数、麦克风等交付元数据。
  - 关键证据缺失时诚实降级置信度（`LOW`），绝不编造评分；支持一键复制 Markdown 正式面评粘贴进飞书 / 招聘系统。
- **零理解门槛开放项目题库（内置 5 道经典项目）与 Chat 出题助手**
  - 开箱内置 **5 道人人秒懂、不挑行业年限的开放项目题**：《咖啡/奶茶店自助点单与出餐进度系统》《聚餐/旅行多人 AA 记账与结算工具》《轻量在线问卷/活动报名与统计工具》《短链接生成与访问统计工具》《多人聚会约时间/在线投票工具》——用 60 分钟原型全面展现产品设计、MVP 减法、架构抽象与逻辑严密性。
  - 拆分公开题面（载体具体、做法开放、不列死板功能清单）与仅内部可见的隐藏暗标 `hidden_rubric`（接口层对候选人严格剥离），并内置多轮对话出题助手按 40/40/20 标准快速生成或调优题目。
- **高容错双轨录屏与本机文件夹直传**
  - 10 秒实时分片上传 + IndexedDB 断网续传（不可用时自动降级直传）+ 20 秒首片看门狗 + 误关屏幕共享自愈续录。
  - **30 秒 Canvas 关键帧双轨冗余**：即使极端浏览器编码异常导致主视频轨失败，后台仍完整保留过程关键帧画廊。
  - 拖拽本地项目文件夹自动过滤 `node_modules`、`.git`、`dist`、`target`、`.venv` 打包上传，服务端防 Zip Slip / Zip Bomb 校验。
- **多平台 AI 模型网关（控制台可视化配置 + 一键测通）**
  - 原生支持 **OpenAI 兼容协议**（OpenAI、阿里云百炼 DashScope、DeepSeek、火山方舟、OpenRouter、Ollama / vLLM 及自建网关）、**Anthropic Native（Claude）** 与 **Google Gemini Native**。
  - 兼容多模态关键帧视觉分析、推理模型，也支持零 API Key 纯人工复核模式。

---

## 更多界面预览

<details>
<summary><strong>40/40/20 正式面试评价报告（高清静态大图）</strong></summary>
<p>
  <img src="./docs/assets/report-overview.png" alt="Vettia 40/40/20 面试评价报告工作台" width="100%" />
</p>
</details>

<details>
<summary><strong>全宽代码浏览器与交付证据工作台（支持文件名过滤与 AI 引用标记）</strong></summary>
<p>
  <img src="./docs/assets/code-workbench.png" alt="全宽代码浏览器与交付证据工作台" width="100%" />
</p>
</details>

<details>
<summary><strong>面试官管理控制台（面试记录、一键演示样例、题库与模型设置）</strong></summary>
<p>
  <img src="./docs/assets/admin-console.png" alt="面试官管理控制台" width="100%" />
</p>
</details>

---

## 系统架构与安全流向

```mermaid
flowchart LR
  Admin["面试官 / HR 控制台"] -->|创建场次| Token["256-bit 一次性令牌（仅存 SHA-256 哈希）"]
  Token -->|开考原子作废 + HttpOnly Cookie| Candidate["候选人本机 IDE + 浏览器"]
  Candidate -->|10s WebM 分片 + 30s 关键帧| Store["本地磁盘 + SQLite WAL"]
  Candidate -->|自动过滤依赖 ZIP 代码包| Store
  Store -->|ffmpeg 合并 + 核心源码采样| LLM["多平台 AI 模型网关"]
  LLM --> Verdict["40/40/20 确定性门槛与红线引擎"]
  Verdict --> Report["正式面试评价报告 + 全宽证据工作台"]
```

---

## 测试与构建

```bash
pnpm typecheck   # TypeScript 类型检查
pnpm test        # 12 项核心安全与生命周期单元测试
pnpm build       # Next.js 生产构建
```

---

## 托管云与企业私有化需求（早期征集）

Vettia 核心版采用 **Apache-2.0** 协议永久开源免费自部署。如果你们团队需要免运维的**托管云版本**（按面试场次买断额度包、不收月租）或**企业私有化能力**（SSO/OIDC、多面试官 RBAC 权限、飞书招聘 / Moka / Greenhouse ATS 集成、Postgres + S3 集群存储），欢迎在 [GitHub Discussions](https://github.com/fulcrel/vettia/discussions/1) 告诉我们你的招聘量与核心诉求。

---

## 相关项目

- [mindskill](https://github.com/fulcrel/mindskill) — 可审计、可测试的 AI Agent 人格与方法论编译器，将经过核验的文档、笔记与对话提炼为可移植 Agent Skills（零外部依赖）。
- [aqueduct](https://github.com/heyudev/aqueduct) — 基于 vLLM 的 OpenAI 兼容大模型推理网关，统一签发 Key、路由与配额（可直接作为 Vettia 的自建模型后端）。
- [keyward](https://github.com/heyudev/keyward) — 本地自部署的浏览器端加密密码管理器（PBKDF2-SHA256 + AES-256-GCM，服务端只存密文、主密码不落盘）。

## 开源协议

[Apache-2.0](./LICENSE) — Copyright © 2026 Fulcrel.
