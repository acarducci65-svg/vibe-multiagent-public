# Vibe Multiagent 🤖⚡

<p align="center">
  <img src="demo/control-room-demo.gif" alt="Vibe Multiagent Live Control Room" width="100%">
</p>

[![CI](https://github.com/acarducci65-svg/vibe-multiagent-public/actions/workflows/ci.yml/badge.svg)](https://github.com/acarducci65-svg/vibe-multiagent-public/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Claude Code Skill](https://img.shields.io/badge/Claude_Code-skill-d97757?logo=anthropic)](https://docs.anthropic.com/en/docs/claude-code)
[![Antigravity Skill](https://img.shields.io/badge/Antigravity-skill-4285F4?logo=google)](https://github.com/google)
[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A5_18.0-339933?logo=nodedotjs)](https://nodejs.org)
[![Contributor Covenant](https://img.shields.io/badge/Contributor%20Covenant-2.1-4baaaa.svg)](CODE_OF_CONDUCT.md)

> **Framework and Skill for initializing, coordinating, and orchestrating multi-agent AI development teams with Claude Code, Antigravity (AGY), and OpenAI Codex CLI.**

`vibe_multiagent` is a universal skill for AI-assisted software development, specifically designed to orchestrate teams of autonomous local coding agents on flat-rate CLI subscriptions (zero pay-per-token API consumption). It provides strict role separation, mechanical safety guardrails (hooks), a real-time visual Control Room (`dashboard.html`), and complete auditability via the local filesystem and Git.

> 💡 **Dogfooding & Transparency**: This entire framework, test suite, and mechanical guardrail system were conceived, engineered, and battle-tested autonomously in a multi-agent workflow by the AI agents themselves (**Google Antigravity AGY**, **Claude Code**, and **OpenAI Codex CLI**) under the continuous human architectural direction and supervision of **Alessandro Carducci** (strictly adhering to the *Human-in-the-Loop* / Director principle).

[Documentazione in Italiano (Italian Documentation)](README.md)

> ⭐ **Find this framework useful?** Please consider giving it a star on GitHub — it helps more developers and teams discover the project!

---

## 🚀 What's new in v3.2.0

- **Claude Code**. Claude Mod v4 uses the native Mod API in Claude Code `2.1.337`. The runner applies the permission profile through `--permission-mode`, `--permission-prompts none`, `--allowedTools` and `--disallowedTools`, and loads the Mod with `--plugin-dir`. Telemetry aggregates costs and usage from `result` events in the JSONL logs.
- **Antigravity (AGY)**. The runner sends the prompt over stdin with `-p --input-format text`. Hooks use `systemMessage` for the role reminder at `SessionStart` and for quota alerts at `PreInvocation`. The `Stop` hook checks the active task checkpoint and flags empty handovers. `mcp_config.json` registers the Control Room for AGY.
- **Codex**. The runner adds `--skip-git-repo-check` outside Git repositories. The adapter supports read-only `codex exec review` and `--ephemeral` for new turns without a persistent session. The [OpenAI DOTS pilot](#openai-dots) imports proposals into the local Mailbox.
- **Release compatibility**. Claude Code `2.1.337+` for Mod v4 and the new flags, Codex CLI `0.171.0+`, and AGY `1.5.24+` (`1.5.28+` for `agy login --status` in preflight). Preflight also provides `--json` output and checks the Mod with `claude plugin validate`.

---

## OpenAI DOTS

Dot is an always-on cloud agent in ChatGPT. In the `vibe-multiagent` pilot, Dot acts as an asynchronous supervisor across authorized sources and prepares proposals for the local Orchestrator. [OpenAI introduction](https://openai.com/index/introducing-dots/)

1. Given a JSON proposal with `schema_version: 1`, `proposal_id`, `project`, `objective`, `acceptance_criteria` and `expires_at` (an ISO timestamp with a time zone), run these commands from the skill directory:

   ```text
   node tools/mail-router.mjs import-dot --file <proposal.json> --project <expected-project> --to <orchestrator> --coord <coord-dir>
   node tools/mail-router.mjs route --coord <coord-dir>
   ```

2. The router checks the project and expiration, rejects replays of the same ID in the Mailbox, and delivers a FIPA-lite message with the `propose` act and untrusted provenance (`trusted: false`). Keep the Mailbox archive to preserve deduplication.
3. Before proceeding, the local Orchestrator checks the expiration again, evaluates the proposal, and decides whether to open a TASK v2. Dispatch and integration follow local governance. For a Codex session derived from an approved proposal, pass the runner `--thread-source vibe-dot`. The flag records provenance and the Orchestrator retains approval authority.

### Use cases

- **Overnight CI and PR triage**. For a web/API monorepo, Dot summarizes failed pull request checks and proposes a task to reproduce the first error in the morning.
- **Changelog and dependency monitoring**. Dot flags a new library version and proposes a compatibility check with a list of tests to rerun.
- **Escalation while away**. When an example pipeline fails repeatedly, Dot can alert the person responsible through an authorized channel and prepare a proposal for local follow-up.
- **When to avoid Dot**. For an urgent release that requires access to credentials or restricted logs, work directly with the local Orchestrator and the release owner.

**Pilot compatibility**. With `codex-cli 0.171.0`, use the local Mailbox import. Interactive `/dot` requires a later release that exposes the command. The pilot works independently of that command.

---

## Release history v3.0.0

- **Multi-provider runner with explicit permissions**: `--agent claude|codex|agy` and `--profile read-only|workspace-write`. For Claude the runner writes a scoped allowlist to `.claude/settings.local.json`; `--dangerously-*` flags are gone from ordinary dispatches (bypass only via `--director-override` backed by a signed `DIRECTOR_OVERRIDE` entry in `DECISIONS.md`). Native commands: `claude -p --output-format stream-json --verbose`, `codex exec --json --sandbox <profile> -` (prompt via stdin), `agy -p --output-format stream-json`.
- **Native cross-provider resume**: `--resume` picks up the session recorded in `.coord/state/sessions.json`, only when provider, cwd and profile match.
- **CLI preflight** (`tools/preflight.mjs`, also `--json`): minimum versions (`claude >= 2.1.318`, `codex >= 0.171.0`, `agy >= 1.5.16`), credential expiry, `.gitattributes`, `.agent/` vs `.agents/`, `ELECTRON_RUN_AS_NODE`.
- **Claude Mod v3** (Claude Code `2.1.318+`): gate on `Bash`, `PowerShell` and `PreSkillShellCommand`; checkpoint after successful execution; `PreCompact` and `WorktreeCreate` / `WorktreeRemove` hooks (`.coord/state/worktrees.json`).
- **AGY 2.0 guardrails**: `agy-gate.mjs` and `hooks.json` also cover `write_file` / `edit_file`.
- **Control Room as an MCP App**: `mcp.json` registers the `vibe-control-room` STDIO server (`tools/mcp-control-room.mjs`, zero dependencies) with the `ui://vibe-multiagent/control-room.html` resource and the `open_control_room` (Antigravity `aux_pane` / global entrypoints) and `get_fleet_state` tools. The dashboard adds a **Resume Sessions & Active Worktrees** panel.
- **Models**: Gemini 4 (`Neon`, `Hydrogen`, `Carbon`, `Orchestrator`, verify with `agy models`), Codex `gpt-6.2-sol`, Claude Code `2.1.318+`.
- **Global cross-tool discovery**: `~/.agents/skills/vibe-multiagent` is picked up by Claude Code, Codex and AGY. `.agents/` (plural) is the canonical convention.
- **12-module** deterministic, 100% offline test suite (`npm test`).

---

## 🎯 Key Objectives

1. **Multi-Environment Architecture**: Seamlessly operate inside **VS Code**, inside **Google Antigravity IDE**, or across **Independent Terminals**.
2. **Three Independent Quotas**: Work across Anthropic (Claude), Google (AGY), and OpenAI (Codex) quotas. Never get stalled when one vendor hits rate limits.
3. **Rigorous Integration Gate**: Only the designated **Lead Orchestrator** validates and marks tasks as `INTEGRATED` after personally re-running all test suites and verifications.
4. **Mechanical Guardrails**: Pre-tool hooks automatically block unapproved `git push`, production deploys, schema migrations, and out-of-bounds deletions.
5. **Interactive Visual Control Room**: Standalone, dark-mode HTML5 dashboard (`.coord/dashboard.html`) and log streaming runner (`runner.mjs`) to eliminate the "black box" effect of background agent sessions.
6. **Zero External Dependencies**: All core telemetry and gate tools run on standard Node.js without third-party npm runtime dependencies.
7. **Formal Governance Contracts, 4-Level Circuit Breaker & FIPA-lite Mailbox (v2.1)**: TASK v2 and HANDOVER v2 protocols with machine-readable JSON Schema validation (`tools/validate-handover.mjs`), 4-level anti-loop Circuit Breaker (`healthy` → `steering` → `constrained` → `stopped`), single-writer asynchronous FIPA-lite Mailbox (`tools/mail-router.mjs`), offline relational SVG Memory Graph in the Control Room, immutable technical debt registry (`FINDINGS.md`), three-way gap analysis synthesis, and hardened security gates.

---

## 🏗️ The Three Operational Topologies

| # | Environment | Host Environment | Lead Orchestrator & Integrator | Collaborating Executors | Key Characteristics |
|---|---|---|---|---|---|
| **A** | **VS Code + Claude Extension** | VS Code | **Claude Code** *(Lead & Integrator)* | Codex CLI, AGY CLI | Primary workflow inside VS Code with Claude extension. |
| **B** | **Antigravity IDE** | Antigravity IDE | **AGY** *(Dispatcher & Integrator)* | Claude CLI, Codex CLI | AGY dispatches tasks in background; hooks enforce safety via `.agents/hooks.json`. |
| **C** | **Separate Terminals** | Independent Shells | **Claude Code** *(Lead & Integrator)* | Codex CLI, AGY CLI | Maximum visual separation with asynchronous file-based coordination. |

---

## 📦 Quick Installation

Clone or copy this repository into your agent's skills directory:

### For Claude Code
```bash
# Linux/macOS
git clone https://github.com/acarducci65-svg/vibe-multiagent-public.git ~/.claude/skills/vibe_multiagent

# Windows (PowerShell)
git clone https://github.com/acarducci65-svg/vibe-multiagent-public.git "$HOME\.claude\skills\vibe_multiagent"
```

### For Antigravity IDE (Native Slash Command `/vibe-multiagent`)
In Antigravity, install as a **Global Plugin** (recommended for IDE-wide slash command support) or directly in a single **workspace**:

```powershell
# Option 1 (Recommended) - Global Antigravity Plugin:
New-Item -ItemType Directory -Path "$HOME\.gemini\config\plugins\vibe-multiagent\skills" -Force
git clone https://github.com/acarducci65-svg/vibe-multiagent-public.git "$HOME\.gemini\config\plugins\vibe-multiagent\skills\vibe-multiagent"
Copy-Item "$HOME\.gemini\config\plugins\vibe-multiagent\skills\vibe-multiagent\plugin.json" "$HOME\.gemini\config\plugins\vibe-multiagent\plugin.json"

# Option 2 - Project-Specific Workspace:
git clone https://github.com/acarducci65-svg/vibe-multiagent-public.git .agents/skills/vibe-multiagent
```
*(After installing globally, restart Antigravity or reload window to index the slash command)*

---

## 🚀 How to Launch Project Setup

In any new project or existing repository:

### In Claude Code:
```text
start project with vibe_multiagent
```

### In Antigravity IDE (AGY):
Use the native slash command:
```text
/vibe-multiagent
```
*(or via natural language: `start project setup with vibe-multiagent`)*

The orchestrator reads `setup_skill.md` and begins the interactive 12-question interview to establish project scope, boundaries, agent roles, and verification strategies:

1. **Question 0 — Folder & Git**: Identifies the absolute project path and coordination folder name (default `.coord/`). If Git is not initialized, prompts to initialize it.
2. **Question 0-bis — Environment & Topology**: Selects Environment A (VS Code), Environment B (Antigravity IDE), or Environment C (Separate Terminals).
3. **Question 1 — Purpose & Value**: Identifies the core problem being solved, the target audience, and the observable criteria for Version 1 success.
4. **Question 2 — Users & Platforms**: Target platforms (web, desktop Electron, mobile, CLI) and prioritized user experience.
5. **Question 3 — Data & Privacy Boundaries**: Presence of sensitive/personal data, local vs. cloud storage, and non-negotiable privacy boundaries.
6. **Question 4 — Stack & Technical Constraints**: Mandatory, preferred, or forbidden technologies (runtime, DB, libraries) and hosting cost limits.
7. **Question 5 — Core Entities & Data Flows**: The 3–5 foundational application entities and how data flows between them.
8. **Question 6 — Integrations**: Which third-party services or files enter Version 1 and which are explicitly out of scope.
9. **Question 7 — Architecture & Testing Strategy**: Architectural pattern, decoupling level, testing harness, and mandatory gates before release.
10. **Question 8 — Development Lifecycle & Deployment**: Branching policy, CI/CD pipeline, staging/production environments, and human-only deployment gates.
11. **Question 9 — Agents, Providers & Quota Strategy**:
    - Authenticated CLIs (`claude`, `agy`, `codex`).
    - **Provider vs Model Evaluation**: Strict data boundary assessment (e.g. Sonnet run inside Antigravity routes through Google infrastructure, not Anthropic).
    - Rate limit fallback policy: who replaces whom, and which critical tasks must **not** be substituted but wait for quota reset.
12. **Question 10 — Initial Milestone & Reserved Decisions**: Sprint 1 scope, initial task breakdown, and decisions reserved exclusively for the human user (Director).

---

## 🔍 System Technical Preflight

Before presenting the setup proposal, the skill performs automated preflight diagnostics on the local environment:

```text
[Preflight Check]
├── 1. CLI Executable Resolution (fixed absolute path vs. environment PATH)
├── 2. Contaminated Terminal Session Detection (ELECTRON_RUN_AS_NODE)
├── 3. .gitattributes Configuration Verification (LF normalization on Windows)
└── 4. (Environment B) Global Hook Integrity and .agents/ Directory Verification
```

- **Stale PATH Resolution**: On Windows, if a CLI tool was recently installed but is missing from the active terminal session, the skill checks standard install paths (`%LOCALAPPDATA%\agy\bin`, `%USERPROFILE%\.claude\...`, global npm), avoiding false-negative warnings.
- **EOL Normalization**: Ensures `.gitattributes` contains `* text=auto eol=lf` to prevent build and test failures caused by accidental CRLF conversions.

---

## 📝 Proposal, Approval & Generated Files

At the end of the interview, the agent presents a **formal summary document** containing:
- Chosen operational environment (A, B, or C) and assigned agent roles.
- Allowed and prohibited boundaries for each role.
- Architecture summary and non-negotiable constraints.
- Complete list of files to be generated.

> **Golden Rule**: No file is written to disk until the human user provides **explicit approval** ("Yes" or requested edits).

### Generated Project Structure:
```text
my-project/
├── AGENTS.md                 # Operating protocol and non-negotiable constraints
├── .agents/                  # (Environment B only - Antigravity IDE)
│   ├── hooks.json            # SessionStart, PreToolUse, PostToolUse, PreInvocation, and Stop hooks
│   └── rules/
│       └── multiagent-coordinator.md # Permanent workspace rule for Dispatcher/Integrator
└── .coord/                   # Project coordination directory
    ├── PROJECT.md            # Single source of truth for business and architecture
    ├── CURRENT_SPRINT.md     # Active milestone, closing gate checklist, and risks
    ├── FINDINGS.md           # Immutable technical debt & blocker registry (P0-P3)
    ├── DECISIONS.md          # Architectural Decision Records (D-001, D-002, ...)
    ├── DISPATCH.md           # (Environment B) Manual for AGY dispatcher with Runaway Protection
    ├── agents/
    │   ├── technical-review/agent.md   # Codex role definition (if enabled)
    │   └── ui-review/agent.md          # AGY role definition (if enabled)
    ├── tasks/
    │   └── T-001.md          # TASK v2 specification with governance metadata & 4-level ACs
    ├── handover/             # HANDOVER v2 reports with SHA256 invariants matrix
    └── scripts/              # Local operational scripts (preflight-audit, smoketest, controller)
```

---

## 🛡️ Mechanical Guardrails and Safety Hooks

Critical rules and prohibitions are never left to stochastic model memory; they are strictly enforced by deterministic Node.js scripts hooked into agent lifecycles:

### 1. For Antigravity IDE (`.agents/hooks.json`)
- **`agy-gate.mjs` (`PreToolUse`)**:
  - **Immediate Deny**: Blocks unapproved `git push`, `npm publish`, remote access commands (`ssh`, `scp`), destructive infrastructure commands (`docker compose down`, `rclone delete`), schema migrations, and permission skips (`--dangerously-skip-permissions`).
  - **Force Ask**: Prompts for mandatory human confirmation for modifications to sensitive files (`.env*`, `deploy/**`, `docker-compose*.yml`, CI/CD configs under `.github/`) and deletions outside the project workspace.
- **`agy-checkpoint.mjs` (`PostToolUse`)**: On every file modification, automatically appends `- Facts: <date> — modified: <file> — last commit: <hash>` into the `Resume Checkpoint` of the active `IN CORSO` task.
- **`agy-quota-banner.mjs`**. Uses `systemMessage` for the role reminder at `SessionStart` and for quota alerts at `PreInvocation` when relevant.
- **`Stop` hook**. Calls `agy-gate.mjs --event Stop` to request continuation when the active task lacks a checkpoint or an existing handover is empty.
- **`.agents/rules/multiagent-coordinator.md` (Workspace Rule)**: Permanent hierarchical rule loaded into the Antigravity system prompt forbidding direct application code modifications without an approved task specification.

### 2. For Claude Code (`tools/claude-mod/` — Claude Code `2.1.337+`)

The runner loads Claude Mod v4 on each native dispatch with `--plugin-dir`. The Mod registers pre-execution gates for Bash, PowerShell, and skill shell commands, updates the checkpoint after successful changes, and displays the sprint and active task through `$.ui.status`.

To start Claude with the Mod from the skill directory:

```bash
claude --plugin-dir ./tools/claude-mod
```

---

## 📋 Formal Governance Contracts, Circuit Breaker & v2.1 Enhancements

Version 2.1 formalizes rigorous, verifiable, and machine-validated contracts to eliminate superficial completion claims and agent thrashing:

### 1. TASK v2 Contract
- **Governance Metadata**: Explicit headers for `Reviewer:`, `Integrator:`, `Sensitive: (Yes/No)`, `Decision:`, and an enforced `Execution Budget: 3`.
- **4 Formal Verification Levels for Acceptance Criteria**:
  - `CONFIGURATO` (Configured): Environment, secrets, and dependencies properly set up.
  - `ESEGUITO` (Executed): Code implemented and executed.
  - `VERIFICATO` (Verified): Tests pass with exit code 0 and matching observable evidence.
  - `COLLAUDATO` (Validated): End-to-end integration proven and functional.
- **Integration Log**: Reserved section populated exclusively by the Lead Integrator containing re-executed test commands, git commits, and formal sign-off.

### 2. HANDOVER v2 Contract & Machine-Readable JSON Schema Validator
- **Rigid JSON Schema**: The HANDOVER v2 structure is formalized in `tools/schemas/handover-v2.schema.json`.
- **Deterministic CLI Validator**: `node tools/validate-handover.mjs <handover-file>` validates handovers 100% offline prior to code integration.
- **Criteria Matrix**: Every acceptance criterion is explicitly cross-referenced with its status (`✅ Passed`, `⚪ N/A`, `⚠️ Partial`).
- **Git Commit & Branch Tracking**: Mandatory tracking of git commit hash and working branch.
- **Mandatory *"Not executed, and why"* Section**: Explicit accountability for incomplete scope or deferred work.
- **Invariants Matrix with SHA256 Hashes**: Cryptographic or structural integrity checks on core files to prevent silent regressions.

### 3. 4-Level Circuit Breaker & Runaway Protection
To prevent runaway executions, thrashing loops, or uncontrolled token exhaustion:
- **4-Stage Progressive Circuit Breaker**:
  1. `healthy` (Nominal call 1): Standard execution with full toolset access.
  2. `steering` (Retry 1 after error/loop): Automatic injection of focused corrective instructions into prompt context.
  3. `constrained` (Retry 2): Restricted perimeter with high-impact or destructive tools disabled.
  4. `stopped` (Retry 3 / 4 calls total): **Deterministic Breaker Trip**. Complete freeze, task switched to `SOSPESO`, and human Director notification emitted.
- **Git Worktree Isolation**: `--worktree <path>` flag in `runner.mjs` to physically separate concurrent agent worktrees without `.git/index` contention.
- **Lease Tracking & Telemetry**: `--dispatch-id <id>` flag to deterministically correlate logs, background processes, and breaker state.

### 4. Asynchronous FIPA-lite Mailbox & Single-Writer Concurrency
- **Isolated Directory Topology**: Mailbox workspace in `.coord/mail/` structured into `agents/<agent>/outbox/`, `inbox/`, and `archive/`.
- **Dedicated Router CLI**: `node tools/mail-router.mjs` with `send`, `route`, and `drain` commands.
- **FIPA-lite Protocol**: Structured JSON messages with `performative` (`request`, `inform`, `agree`, `refuse`, `failure`), `conversationId`, `sender`, `recipient`, `timestamp`, and `content`.
- **Single-Writer Guarantee & Atomic Delivery**: Each agent only writes to its dedicated outbox; router performs atomic filesystem deliveries with retry on Windows/OneDrive to prevent race conditions.

### 5. Technical Debt & Blocker Registry (`FINDINGS.md`)
- Immutable registry categorized by severity (`P0 - Blocker`, `P1 - High`, `P2 - Medium`, `P3 - Low`).
- **Milestone Closing Gate**: No milestone may be closed if open P0 findings remain, or if open P1 findings lack a Director-approved mitigation plan.

### 6. Three-Way Gap Analysis Protocol
- Structured 3-stage synthesis (AGY/Claude/Codex independent diagnoses -> Cross-gap synthesis -> Unified master plan) to resolve complex architectural divergence.

---

## 🔄 Task Lifecycle and Quota Policy

```text
       ┌──────────┐
       │  PRONTO  │ (Ready)
       └────┬─────┘
            │  (Assign owner + initialize Resume Checkpoint)
            ▼
       ┌──────────┐      (Error / Quota Exhaustion)     ┌──────────┐
       │ IN CORSO ├────────────────────────────────────►│ SOSPESO  │ (Suspended)
       └────┬─────┘                                     └────┬─────┘
            │                                                │ (Substitution or reset)
            │ (Work completed + Handover v2 written)         │
            ▼                                                │
       ┌────────────┐                                        │
       │ CONSEGNATO │◄───────────────────────────────────────┘
       └────┬───────┘ (Delivered)
            │
            ▼
       ┌─────────────┐
       │ IN VERIFICA │ ◄── Review Gate (Lead Integrator re-runs tests & verifies invariants)
       └─────┬───────┘
             │  (All verifications pass + git commit recorded)
             ▼
       ┌───────────┐
       │ INTEGRATO │ (Integrated)
       └───────────┘
```

### Quota Exhaustion Policy
In task files (`TASK.md`), substitution trade-offs are evaluated across two explicit dimensions:
1. **Cost — Capability**: Estimated velocity or quality drop when delegating to a secondary model.
2. **Cost — Assurance**: Methodological promises lost (e.g. strict independence between code author and test author). If the assurance loss is unacceptable, the task specifies:
   ```text
   Fallback Agent: no substitution, wait for quota reset
   ```

---

## 🛡️ Operational Lessons & Real-World Field Experience

This protocol directly incorporates empirical lessons learned from complex multi-agent production projects:

1. **Filesystem Reality vs Process Exit Code**:
   - An agent (e.g. Codex CLI) can exit with code 1 simply because rate limits triggered in the final second, despite having already completed code, tests, and handover with 100% success. The orchestrator **must always inspect `git status` and modified files** before declaring a task aborted.
2. **Codex CLI Robustness**:
   - **Model Forcing (`-m`)**: Explicitly designate models (e.g. `-m gpt-6-astra` or `-m gpt-5.6-terra`) and periodically review via `codex --version`.
   - **Headless Authorization**: Prompts must explicitly declare non-interactive mode to prevent agents waiting indefinitely for interactive terminal confirmation.
   - **Sandbox & Vitest**: Codex sandbox lacks network access (`npm install` is disabled) and restricts child processes. To execute Vitest cleanly without `spawn EPERM`, use `npx vitest run --configLoader runner <file>`.
3. **AGY CLI Robustness**:
   - **Dynamic Shell Command Limits**: Exact character matching in `command(...)` makes pre-authorizing shell commands difficult due to formatting variations (slashes, stdout redirection). Prioritize headless AGY CLI for tasks with static input files already on disk (`read_file`) or pre-approved deterministic commands.
   - **Real Model Names (`agy models`)**: Always query supported models with `agy models` (Gemini 4 family: `Neon`, `Hydrogen`, `Carbon`, `Orchestrator`) before forcing `--model`.
   - **Out-of-Scope Command Guardrail**: Explicitly forbid running full repository test suites or heavy unrelated commands inside task prompts to prevent timeouts.
   - **Mandatory Handover**: Mandate that writing the handover report is the final tool call before ending the session.
   - **Diagnosis via Transcript**: If an execution stalls with `"jetski: no output produced"`, inspecting `transcript.jsonl` under `PLANNER_RESPONSE` pinpointed the blocked command within 60 seconds.
4. **Git Coordination in Shared Working Tree**:
   - While a delegated executor works in the working tree, the Integrator **does not run Git write commands** (`commit`, `add`, `switch`, `merge`), avoiding `index.lock` collisions.
   - The Integrator positions the repository on the target branch; the executor edits files without touching Git.
5. **Primary Source Discipline (Anti-Paraphrasing)**:
   - No agent may turn paraphrased summaries from previous handovers into project rules: primary sources must always be verified directly.
   - Tasks must state parameters and schemas explicitly to expose discrepancies before code implementation.
6. **Re-verification of Workarounds**:
   - Every architectural record in `DECISIONS.md` introducing a temporary workaround must include an explicit re-verification trigger or expiration date.
7. **Windows / OneDrive Filesystem Resilience**:
   - Automatic retry handling for transient concurrent file locks on `.git/`.

---

## 🎮 Visual Control Room & Real-Time Log Streaming (`.coord/dashboard.html`)

In multi-agent sessions, background processes can feel like an opaque "black box". `vibe_multiagent` solves this with an **interactive local Control Room**:

- **Standalone HTML5 Dashboard**: Located in `.coord/dashboard.html`, runs completely offline with zero npm dependencies or external CDNs.
- **Fleet Telemetry**: Real-time animated cards showing which agent is working (`Claude Code`, `Codex CLI`, `Antigravity AGY`), active tasks, and recent actions.
- **Real-Time Log Stream**: Multiplexed by `tools/runner.mjs`, allows switching between task tabs to read stdout/stderr with auto-scrolling.
- **Sprint Kanban**: Tracks tasks across states (`PRONTO`, `IN CORSO`, `CONSEGNATO`, `INTEGRATO`, `SOSPESO`), reserved files touched, and completed milestones.
- **Quota & Provider Gauges**: Visual gauges monitoring 5-hour and 7-day quota thresholds.
- **Relational SVG Memory Graph (v2.1)**: Interactive relational network graph rendered 100% offline (zero CDNs, zero external libraries) to visualize dependencies between decisions (`DECISIONS.md`), findings (`FINDINGS.md`), milestones, and tasks.
- **Dynamic Circuit Breaker Badge (v2.1)**: Real-time visual monitoring of agent health and breaker levels (`healthy`, `steering`, `constrained`, `tripped`).
- **Integrated Mailbox Panel (v2.1)**: Dashboard view to inspect in-flight FIPA-lite messages, agent notifications, and delivery queues.

### 🕹️ Try the Interactive Sandbox Demo (`demo/`)
This repository includes a standalone, zero-setup interactive demo simulating a live sprint with synthetic telemetry:
- **Windows**: Double-click `demo/apri-demo.cmd` to instantly launch the sandbox in your default browser.
- **Linux/macOS**: Open `demo/dashboard.html` in any browser.

---

## 🔒 Privacy, Security & Legal Notices

### 1. Privacy Model and Local Execution
- **Zero Hidden Telemetry & 100% Local Execution**: `vibe_multiagent` does not collect user data, prompt contents, or project code. The entire framework runs **exclusively on your local filesystem**. The optional script `tools/quota-anthropic.mjs` is **disabled by default**; only if explicitly enabled with `VIBE_ANTHROPIC_QUOTA=1`, it queries `api.anthropic.com` using your local CLI token to retrieve rate-limit percentages. No project code or conversations are ever transmitted. See [SECURITY.md](SECURITY.md) for full details.
- **Zero Secrets in Repository**: No credentials, passwords, or API keys are stored in the codebase or templates.
- **Provider Data Boundaries**: Interview Question 9 explicitly differentiates *model* from *provider*, preventing proprietary internal code from routing through unauthorized third-party infrastructure.

### 2. Trademark Disclaimers
- **Anthropic®**, **Claude®**, and **Claude Code®** are registered trademarks of Anthropic PBC.
- **OpenAI®**, **ChatGPT®**, and **Codex®** are registered trademarks of OpenAI, Inc.
- **Google®** and **Antigravity®** are registered trademarks of Google LLC.
- **Microsoft®**, **Windows®**, and **Visual Studio Code / VS Code®** are registered trademarks of Microsoft Corporation.

*`vibe_multiagent` is an independent, community-driven open-source project and is not affiliated with, endorsed by, sponsored by, or officially supported by Anthropic, Google, OpenAI, or Microsoft.*

### 3. Limitation of Liability
The software is provided "AS IS", without warranty of any kind, express or implied. The user retains full control and ultimate responsibility for all actions, shell commands executed by orchestrated CLIs, and repository modifications.

---

## 🧪 Running Unit Tests

Verify the entire suite of mechanical guardrails and telemetry tools locally with one command:
```bash
npm test
```

Or execute individual test modules directly (all deterministic & 100% offline):
```bash
node tools/test/agy-gate.test.mjs
node tools/test/agy-checkpoint.test.mjs
node tools/test/quota-anthropic.test.mjs
node tools/test/agy-quota-banner.test.mjs
node tools/test/telemetry.test.mjs
node tools/test/runner.test.mjs
node tools/test/dashboard.test.mjs
node tools/test/claude-mod.test.mjs
node tools/test/mail-router.test.mjs
node tools/test/validate-handover.test.mjs
```

---

## 📂 Repository Structure

```text
vibe-multiagent/
├── .github/
│   └── workflows/
│       └── ci.yml                # Cross-platform CI pipeline (Ubuntu, Windows, macOS)
├── .gitattributes                # Cross-platform LF line-ending normalization
├── .gitignore                    # Git ignore rules for telemetry and temp files
├── package.json                  # Package definition (v3.0.0) and npm test scripts
├── plugin.json                   # Antigravity IDE plugin manifest (v3.0.0)
├── mcp.json                      # vibe-control-room MCP App server registration (v3.0)
├── LICENSE                       # MIT License (Alessandro Carducci)
├── SECURITY.md                   # Security policy and quota transparency disclosures
├── CONTRIBUTING.md               # External contributor workflow and standards
├── CODE_OF_CONDUCT.md            # Contributor Covenant v2.1 code of conduct
├── README.md                     # Comprehensive Italian documentation (v3.0.0)
├── README.en.md                  # Comprehensive English documentation (v3.0.0)
├── SKILL.md                      # Primary entry point for Claude Code (v3.0)
├── setup_skill.md                # Full 12-question interview & setup protocol (v3.0)
├── demo/                         # Standalone interactive Control Room sandbox
│   ├── apri-demo.cmd             # Windows 1-click launcher
│   ├── dashboard.html            # Offline interactive sandbox dashboard (with Memory Graph SVG)
│   ├── state.js                  # Simulated multi-agent sprint telemetry
│   ├── social-preview.png        # Official 1280x640 GitHub preview card
│   └── control-room-demo.gif     # High-definition animated showcase
├── scripts/
│   └── generate_social_preview.ps1 # Social preview card generator script
├── templates/                    # Production templates for generated projects
│   ├── AGENTS.md.template
│   ├── AGENT_ROLE.md.template
│   ├── CURRENT_SPRINT.md.template # Sprint milestone with closing gate checklist
│   ├── dashboard.html.template   # Interactive visual Control Room (dark mode with Memory Graph SVG)
│   ├── DECISIONS.md.template
│   ├── DISPATCH.md.template      # AGY Dispatcher manual with 4-level Circuit Breaker
│   ├── FINDINGS.md.template      # Immutable technical debt & blocker registry (P0-P3)
│   ├── HANDOVER.md.template      # HANDOVER v2 with SHA256 invariants matrix & JSON schema
│   ├── hooks.json.template       # Antigravity hook configuration (Environment B)
│   ├── multiagent-rule.md.template # Antigravity permanent workspace rule (Environment B)
│   ├── PROJECT.md.template
│   ├── TASK.md.template          # TASK v2 with governance headers & 4 verification levels
│   └── scripts/                  # Automation & diagnostic utility templates
│       ├── preflight-audit.py.template     # Environment, file & git sanity check
│       ├── smoketest.ps1.template          # Fast PowerShell smoke test for Windows
│       └── service-controller.bat.template # Background service lifecycle script
└── tools/                        # Antigravity hooks, Claude Mod, runner, mailbox & validators
    ├── claude-mod/               # In-process Claude Mod v4 (Claude Code 2.1.337+)
    │   ├── .claude-plugin/plugin.json
    │   └── hooks/
    │       ├── hooks.json
    │       └── register.js       # tool.call interceptor, checkpointing & status bar
    ├── agy-gate.mjs              # PreToolUse guardrail with remote command & sensitive file block
    ├── agy-checkpoint.mjs        # PostToolUse on-disk fact checkpointing
    ├── agy-quota-banner.mjs      # SessionStart role reminder and PreInvocation quota alerts
    ├── quota-anthropic.mjs       # Claude quota sensor (opt-in VIBE_ANTHROPIC_QUOTA=1)
    ├── runner.mjs                # Multi-provider runner: profiles, resume, 4-level Circuit Breaker, worktrees
    ├── preflight.mjs             # CLI & workspace preflight (v3.0)
    ├── mcp-control-room.mjs      # Control Room MCP App server (v3.0)
    ├── mail-router.mjs           # FIPA-lite async messaging router & single-writer concurrency
    ├── validate-handover.mjs     # Deterministic offline validator for HANDOVER v2
    ├── schemas/                  # Formal machine-readable JSON schemas
    │   └── handover-v2.schema.json
    ├── telemetry.mjs             # Telemetry engine with canonical task IDs, mailbox & breaker state
    └── test/                     # Automated unit test suite (10 test suites, 100% GREEN)
        ├── claude-mod.test.mjs
        ├── agy-gate.test.mjs
        ├── agy-checkpoint.test.mjs
        ├── agy-quota-banner.test.mjs
        ├── quota-anthropic.test.mjs
        ├── runner.test.mjs
        ├── telemetry.test.mjs
        ├── dashboard.test.mjs
        ├── mail-router.test.mjs
        └── validate-handover.test.mjs
```

---

## 🤝 Community, Contributing & Code of Conduct

We warmly welcome contributions, bug reports, and suggestions from the community:
- Read our [Contributing Guidelines](CONTRIBUTING.md) to understand standards (zero runtime dependencies, deterministic test suite, and local privacy hygiene).
- To foster an open and inclusive community, all participation is governed by our [Code of Conduct](CODE_OF_CONDUCT.md) (adapted from Contributor Covenant v2.1).
- For security and vulnerability reporting, refer to our [Security Policy](SECURITY.md).

---

## 📄 License

Distributed under the **MIT License** © 2026 Alessandro Carducci. See [LICENSE](LICENSE) for details.
