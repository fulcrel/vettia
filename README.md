# AI Interview

开源、面向所有技术岗位的 **AI 时代自动化技术一面平台**。

不再用八股文或手写算法筛选工程师，而是让候选人在本机用最顺手的 IDE 与任意 AI 工具解决真实端到端工程问题、本地跑通并在录屏中演示；最终自动产出基于 **40/40/20 三维正交评判标准（思维与问题定义 40% + 架构与系统设计 40% + AI 协同与落地验证 20%，BARS L1~L4 锚定 + 按职级门槛 + 四条硬红线程序化裁决）** 的正式《技术一面面试评价报告》（详见 [评判标准文档](./docs/EVALUATION_RUBRIC.md)）。

## 核心特性

- **零依赖开箱启动**：基于 Node.js 内置 SQLite（WAL）与本地磁盘存储，单命令 30 秒即可完整运行（内置 2 道“精简题面 + 隐藏 Rubric”示范题）。
- **多平台 AI 模型网关（控制台可视化配置 + 一键测通）**：
  - 原生支持 **OpenAI 兼容协议**（OpenAI、阿里云百炼 DashScope、DeepSeek、火山方舟、OpenRouter、Ollama/vLLM 本地模型、任意自建网关）、**Anthropic Native（Claude）** 与 **Google Gemini Native**。
  - 支持开启多模态视觉分析（抽样过程关键帧辅助评审），也兼容纯文本模型或零 API Key 的本地启发式复核模式。
- **防“整段复制给 Coding Agent 通关”的题库设计与 Chat 出题助手**：
  - 拆分 **公开题面**（简明真实、保留合理模糊地带）与 **隐藏评分标准 `hidden_rubric`**（仅面试官与 AI 评审可见，接口层严格剥离，绝不下发给候选人）。
  - 控制台内置 **AI 对话出题与调优助手（Chat）**，通过多轮对话创建新题或改写现有题目，一键应用到题目表单。
- **高容错双轨录屏与实事求是的证据评估**：
  - 10 秒实时分片上传 + IndexedDB 断网续传（不可用时自动降级直传）+ 20 秒首片看门狗 + 误关屏幕共享自愈续录。
  - **30 秒 Canvas 关键帧双轨冗余**：即使极端浏览器编码异常导致主视频轨失败，后台仍完整保留过程关键帧画廊。
  - **实事求是的置信度声明**：报告首屏显式核算视频覆盖率、关键帧张数与代码完整性；如关键数据缺失实质影响了判断，直接标红声明“置信度低/影响判断”，严禁编造或粉饰。
- **一次性有效期安全链接**：
  - 256-bit 高熵令牌仅存 `SHA-256` 哈希；开始前不泄题面；开考即原子作废（防转发，第二设备返回 `410`）并签发单场 `HttpOnly` Cookie 兼顾同浏览器刷新恢复。
  - 拖拽本地项目文件夹自动过滤 `node_modules`、`.git`、`dist`、`target`、`.venv` 打包上传，服务端防 Zip Slip / Zip Bomb 校验。

## 快速开始

### 前置依赖

- Node.js `>= 22.12.0`
- `pnpm`
- `ffmpeg`（用于合并与修复 `MediaRecorder` WebM 分段索引）

### 本地运行

```bash
pnpm install
cp .env.example .env
pnpm dev
```

打开 [http://127.0.0.1:3200/admin](http://127.0.0.1:3200/admin)：
1. 按引导创建首个管理员账号；
2. 点击顶部 **“AI 模型设置”** 选择你的模型平台（如百炼 / OpenAI / DeepSeek / Claude / Gemini / Ollama），测试连通并保存；
3. 在 **“题库 & Chat出题”** 中用对话生成或微调题目；
4. 在 **“面试记录”** 中创建面试并一键复制一次性邀请文案发给候选人。

### Docker Compose 部署

```bash
docker compose up -d --build
```

生产环境置于 HTTPS 反向代理后时，请在环境变量中设置 `COOKIE_SECURE=true` 和公网 `APP_BASE_URL`。

## 测试与构建

```bash
pnpm typecheck
pnpm test
pnpm build
```

## 开源协议

[MIT](./LICENSE)
