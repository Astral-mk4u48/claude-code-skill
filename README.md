# Claude Code Task Automation

A developer workbench for authoring, validating, and exporting recurring Claude Code skills (`SKILL.md`, guarded Bash runners, and hook schedules) without hand-writing YAML frontmatter or brittle shell wrappers.

## Architecture & Features

I built this tool around a deterministic compilation pipeline so every parameter, cron schedule, and multi-step guard condition is validated before it touches a repository:

- **Recursive-Descent Condition Parser (`src/lib/condition-parser.ts`)**: Tokenizes and builds an AST for step guard expressions (`==`, `!=`, `>`, `>=`, `<`, `<=`, `&&`, `||`, `!`, `contains`, and nested parentheses), reporting column-accurate syntax errors and evaluating conditions live against runtime variables.
- **5-Field Cron Analyzer (`src/lib/cron.ts`)**: Validates schedule fields, produces a readable UTC summary, and computes the next upcoming run timestamps without external cron dependencies.
- **Multi-File Skill Compiler & Security Linter (`src/lib/skill-compiler.ts`)**: Compiles a validated specification into a standards-compliant `SKILL.md`, an executable `run-<slug>.sh` wrapper (`set -euo pipefail`, `--dry-run`, and iteration caps), and a `claude-hooks.json` schedule snippet while flagging unbalanced shell quotes, missing `Bash` permissions, and unsafe command patterns.
- **Binary ZIP Archiver & Reverse Importer (`src/lib/zip.ts`, `/api/import`)**: Streams a zero-dependency PKZIP archive with UNIX executable bits on the shell runner and parses existing `SKILL.md` files back into the workbench.
- **Starter Presets**: Ships with three ready-to-compile workflows (Weekly Project Review, Daily Coding Habit, and Monthly Code Review) plus keyboard shortcuts (`Ctrl+Enter`, `Alt+1..4`, `?`).

```mermaid
flowchart LR
  UI["Workbench UI (React 19 + Next.js)"] -->|"POST /api/compile"| API["Next.js Route Handlers (Zod + Pino)"]
  UI -->|"POST /api/validate-condition"| API
  UI -->|"POST /api/export-zip"| API
  API --> RL["Sliding Window Rate Limiter"]
  RL -. "Optional Upstash REST" .-> Redis[("Upstash Redis")]
  API --> Parser["Condition AST Parser & Cron Analyzer"]
  Parser --> Compiler["Skill Compiler & Security Auditor"]
  Compiler --> Zip["PKZIP Archiver"]
  Zip -->|"application/zip"| UI
```

## Trade-offs & Known Limitations

- **Rate Limiter Storage**: I implemented an Upstash Redis REST pipeline for distributed sliding-window limits with a bounded in-memory `Map` fallback when Redis env vars are unset. In a multi-region production deployment under heavy traffic, I would mandate Upstash Redis or edge KV so per-IP counters stay consistent across serverless isolates.
- **Condition Grammar Scope**: The recursive-descent guard parser intentionally supports pure boolean/comparison expressions and string `contains` rather than arbitrary JavaScript evaluation (`eval`). That eliminates code-injection risks in the API while covering real CI/git workflow guards.
- **No Cloud Persistence**: Skill specs live in the browser session and export directly to local `.claude/skills/` files or `.zip` bundles so sensitive repo paths and custom prompts never need to be stored in a hosted database.

## Local Setup

```bash
git clone https://github.com/Astral-mk4u48/claude-code-skill.git
cd claude-code-skill
cp .env.example .env.local
npm install
npm run dev
```

Run the full verification pipeline (lint, strict TypeScript check, Vitest unit and API integration tests, and production build):

```bash
npm run verify
```

## Deployment

- **Live Production App**: https://claude-code-skill.vercel.app
- **Health Probe**: `/api/healthz`
- **Primary API Endpoints**: `GET /api/presets`, `POST /api/compile`, `POST /api/validate-condition`, `POST /api/import`, `POST /api/export-zip`

## License

MIT
