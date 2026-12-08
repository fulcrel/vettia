<h1 align="center">Vettia</h1>

<p align="center">
  <strong>Self-hosted, AI-era technical screening platform — let candidates solve real tasks in their own IDE &amp; AI tools, and get a structured 40/40/20 evaluation report automatically.</strong>
</p>

<p align="center">
  <a href="https://fulcrel.com/vettia"><img src="https://img.shields.io/badge/demo-fulcrel.com%2Fvettia-4f46e5" alt="Live Interactive Demo" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/github/license/fulcrel/vettia" alt="Apache-2.0 License" /></a>
  <a href="https://github.com/fulcrel/vettia/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/fulcrel/vettia/ci.yml?label=CI" alt="CI Status" /></a>
  <a href="https://github.com/fulcrel/vettia/releases"><img src="https://img.shields.io/github/v/release/fulcrel/vettia?include_prereleases" alt="Release" /></a>
  <img src="https://img.shields.io/badge/node-%3E%3D22.12-339933?logo=node.js&logoColor=white" alt="Node >= 22.12" />
</p>

<p align="center">
  <a href="https://fulcrel.com/vettia"><strong>Live Interactive Demo</strong></a> ·
  <a href="./README.md">English</a> ·
  <a href="./README_CN.md">简体中文</a> ·
  <a href="./docs/EVALUATION_RUBRIC.md">40/40/20 Rubric</a> ·
  <a href="./SECURITY.md">Security</a>
</p>

<p align="center">
  <img src="./docs/assets/demo.gif" alt="Vettia Interactive Walkthrough — 40/40/20 Evaluation Report & Code Workbench" width="100%" />
</p>

---

## Why Vettia?

Traditional technical screens either ban AI tools (testing memorized algorithms that no longer reflect daily engineering) or send unmonitored take-home assignments that can be solved in one prompt by a coding agent without revealing how the candidate thinks.

**Vettia** flips the first-round screen: give candidates a realistic, intentionally open-ended engineering problem via a **one-time expiring link**. They work locally with whatever language, IDE, and AI tools they prefer, record their screen and walkthrough, and submit their project folder. You receive a formal, auditable **40/40/20 Interview Evaluation Report** cleanly separated from code deliverables and process evidence.

| Dimension | Algorithm Platforms | Unmonitored Take-Home | Live Coding Call | **Vettia** |
|---|---|---|---|---|
| Local IDE & any AI tools allowed | Usually blocked | Yes | Partial | **Yes (first-class)** |
| Language / stack agnostic | Limited set | Yes | Yes | **Any language / CLI / Web** |
| Process visibility (screen + snapshots) | Keystrokes only | None | Live only | **Dual-track video + 30s snapshots** |
| Anti-prompt-dump hidden rubric | No | Manual | Manual | **Split public prompt & server-only `hidden_rubric`** |
| Anti-forwarding one-time links | Account-based | Easy to share | Calendar invite | **256-bit hash-only token, burned on start** |
| Self-hosted & zero external DB | Cloud SaaS | Manual | Cloud SaaS | **Single Node.js + SQLite WAL + local disk** |

### Honest Scope & Non-Goals
- **Not a cloud IDE or code-execution sandbox**: Candidates build and demonstrate on their own machine. The server never executes untrusted candidate code.
- **Not intrusive proctoring spyware**: Uses standard browser `getDisplayMedia` with explicit consent and one-click media purge; does not install OS-level surveillance agents.
- **Designed for small-to-medium teams self-hosting**: Runs on a single Node.js instance with SQLite WAL and local storage (no Postgres/Redis/S3 required out of the box).
- **Not a replacement for human judgment**: Automated scoring is an evidence-backed briefing with explicit confidence statements (`HIGH` / `MEDIUM` / `LOW`); interviewers always make the final decision.

---

## 30-Second Quick Start

> **Just want to inspect the UI first?** Try the zero-install **[Interactive 40/40/20 Evaluation Workbench Demo](https://fulcrel.com/vettia)** directly in your browser.

### Option 1: Docker Compose (Recommended — includes `ffmpeg` & Node 22)

```bash
git clone https://github.com/fulcrel/vettia.git
cd vettia
docker compose up -d --build
```

Open **http://localhost:3200/admin**, create your first admin account, and click **"载入演示样例" (Load Demo Samples)** to explore a complete 40/40/20 evaluation report and code workbench immediately — **no LLM API key required**.

### Option 2: Local Development

Prerequisites: Node.js `>= 22.12.0` (for built-in `node:sqlite`), `pnpm`, and `ffmpeg`.

```bash
pnpm install
cp .env.example .env
pnpm dev
```

Optional CLI command to pre-seed 2 anonymized demo evaluation reports (one Senior Strong Pass + one R2 Red-Line Reject):

```bash
pnpm seed:demo
```

<details>
<summary><strong>Production HTTPS Notes</strong></summary>

When deploying behind an HTTPS reverse proxy (Nginx / Caddy / Traefik), set `COOKIE_SECURE=true` and your public `APP_BASE_URL` in `.env` or `docker-compose.yml`.

</details>

---

## Key Capabilities

- **40/40/20 Orthogonal Evaluation Standard (80% Fundamentals / 20% AI Craft)**
  - **D1 Thinking & Problem Framing (40%)**: First-principles scoping, assumption convergence, edge-case rigor.
  - **D2 Architecture & System Design (40%)**: Clean abstractions, restrained trade-offs, cross-layer end-to-end delivery.
  - **D3 AI Collaboration & Verification (20%)**: Context steering, catching AI hallucinations/bloat, test & demo closure.
  - Deterministic server-side verdict engine enforces BARS L1–L4 anchors, target-level thresholds (`mid` / `senior` / `staff`), and hard red-lines (`R1` off-topic, `R2` fundamental fail veto, `R3` integrity risk, `R4` missing-evidence confidence cap). See [docs/EVALUATION_RUBRIC.md](./docs/EVALUATION_RUBRIC.md).
- **Strict Separation of Evaluation vs. Deliverables vs. Data Integrity**
  - Candidate `HL` / `LL` strictly evaluate the engineer — never polluted by file counts or microphone status.
  - Missing video or snapshots explicitly downgrade confidence (`LOW`) instead of fabricating scores.
  - One-click Markdown export for pasting directly into your ATS, Slack, Feishu, or Notion.
- **Open-Ended Problem Bank (5 Zero-Barrier Built-In Projects) & Chat Builder**
  - Ships with **5 concrete, zero-domain-barrier open project prompts** anyone understands in 10 seconds — revealing product design, MVP scoping, architecture abstraction, logical rigor, and AI steering without penalizing unfamiliar domain jargon: *Coffee Shop Order & Prep Board*, *Group AA Expense Splitter*, *Lightweight Survey & Form Builder*, *Short Link & Analytics Tool*, and *Group Event Scheduling / Live Poll*.
  - Separates candidate-visible `description_md` (clear project carrier, open design space, no rigid feature checklist) from server-only `hidden_rubric` (stripped at the API boundary), plus a multi-turn **Chat Problem Builder** aligned with 40/40/20.
- **Resilient Dual-Track Browser Recording & Local Folder Delivery**
  - 10s real-time chunk uploads + IndexedDB offline queue (with direct upload fallback) + 20s first-chunk watchdog + auto-resume if screen share closes accidentally.
  - **30s Canvas JPEG dual-track snapshots**: preserves a reviewable visual timeline even if a browser codec fails.
  - Drag-and-drop local folder auto-zips in browser while skipping `node_modules`, `.git`, `dist`, `target`, `.venv`, with server-side Zip Slip / Zip Bomb defense.
- **Multi-Provider LLM Gateway (Visual Setup + Connection Test)**
  - Supports **OpenAI-compatible APIs** (OpenAI, Aliyun Bailian / DashScope, DeepSeek, Volcengine, OpenRouter, Ollama / vLLM, custom gateways), **Anthropic Native (Claude)**, and **Google Gemini Native**.
  - Optional multimodal snapshot analysis, reasoning-model compatibility, or zero-API-key manual review mode.

---

## More Screenshots

<details>
<summary><strong>40/40/20 Evaluation Report Overview (High-Resolution Static View)</strong></summary>
<p>
  <img src="./docs/assets/report-overview.png" alt="Vettia 40/40/20 Evaluation Report Workbench" width="100%" />
</p>
</details>

<details>
<summary><strong>Full-Width Code &amp; Evidence Workbench (with AI citation tags &amp; file filter)</strong></summary>
<p>
  <img src="./docs/assets/code-workbench.png" alt="Full-Width Code Browser and Evidence Workbench" width="100%" />
</p>
</details>

<details>
<summary><strong>Admin Console (Sessions, 1-Click Demo Samples, Problem Bank &amp; LLM Settings)</strong></summary>
<p>
  <img src="./docs/assets/admin-console.png" alt="Vettia Admin Console" width="100%" />
</p>
</details>

---

## Architecture & Security Flow

```mermaid
flowchart LR
  Admin["Interviewer / HR Console"] -->|Create Session| Token["256-bit One-Time Token (SHA-256 Hash Only)"]
  Token -->|Burn on Start + HttpOnly Cookie| Candidate["Candidate Local IDE + Browser"]
  Candidate -->|10s WebM Chunks + 30s Snapshots| Store["Local Disk + SQLite WAL"]
  Candidate -->|Auto-Filtered ZIP Folder| Store
  Store -->|ffmpeg Merge + Core Code Sampling| LLM["Multi-Provider LLM Gateway"]
  LLM --> Verdict["40/40/20 Deterministic Rubric & Red-Line Engine"]
  Verdict --> Report["Structured Evaluation Report + Evidence Workbench"]
```

---

## Development & Testing

```bash
pnpm typecheck   # TypeScript strict check
pnpm test        # 12 unit tests (security, zip slip, ffmpeg merge, 40/40/20 verdict, demo seed)
pnpm build       # Production Next.js build
```

---

## Managed Cloud & Enterprise (Early Interest)

Vettia Core is free and open-source under **Apache-2.0** for self-hosting. If your team wants a zero-ops **Managed Cloud** (pay-per-interview credit packs, no monthly lock-in) or **Enterprise Self-Hosted** features (SSO/OIDC, multi-interviewer RBAC, Greenhouse / Lever / Feishu ATS integrations, Postgres + S3 storage), share your team size and workflow in [GitHub Discussions](https://github.com/fulcrel/vettia/discussions/1).

---

## Related Projects

- [mindskill](https://github.com/fulcrel/mindskill) — Auditable, testable persona compiler for AI agents that distills verified writings and notes into portable Agent Skills (zero dependencies).
- [aqueduct](https://github.com/heyudev/aqueduct) — OpenAI-compatible LLM inference gateway backed by vLLM with unified API keys, routing, and quotas (pairs directly with Vettia's custom gateway).
- [keyward](https://github.com/heyudev/keyward) — Self-hosted, browser-encrypted local password manager (PBKDF2-SHA256 + AES-256-GCM, zero plaintext master password on server).

## License

[Apache-2.0](./LICENSE) — Copyright © 2026 Fulcrel.
