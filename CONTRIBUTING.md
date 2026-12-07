# Contributing to Vettia

Thank you for your interest in contributing to **Vettia**! Contributions of code, bug reports, LLM provider adapters, and especially **zero-barrier open-ended interview problem ideas** are very welcome.

## Local Development

Prerequisites: Node.js `>= 22.12.0`, `pnpm` (`11+`), and `ffmpeg`.

```bash
pnpm install
cp .env.example .env
pnpm seed:demo   # Optional: seed 2 zero-API-key demo evaluation reports
pnpm dev
```

## Verification Checklist Before Opening a PR

Please make sure all checks pass locally:

```bash
pnpm typecheck
pnpm test
pnpm build
```

## Contributing New Built-In Interview Problems

Vettia focuses on **60-minute open-ended project prompts** that act as a microscope for a candidate's product scoping, architecture design, logical rigor, and AI collaboration — not memorized algorithms or narrow sub-module puzzles.

A strong built-in problem in `src/lib/seed.ts` should meet four criteria:
1. **Zero domain barrier**: Any engineer (regardless of stack or industry) should fully understand the scenario within 10 seconds.
2. **Concrete carrier, open design space**: Give a real everyday product/tool without prescribing a rigid feature checklist.
3. **Language & stack agnostic**: Buildable locally in 60 minutes as a Web app, CLI, or lightweight service in any language.
4. **Sharp server-only `hidden_rubric`**: Clearly define L1/L2 vs. L3/L4 observation signals across **D1 (40%)**, **D2 (40%)**, and **D3 (20%)** without leaking them into `description_md`.

## Security Reports

Please do not open public issues for security vulnerabilities. Follow [SECURITY.md](./SECURITY.md).
