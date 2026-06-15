# SkillsCenter CLI

**Scan your AI coding agents, push your skill inventory to the cloud, and replicate skills across agents — all from one command.**

[![npm version](https://img.shields.io/npm/v/@skillscenter/cli)](https://www.npmjs.com/package/@skillscenter/cli)
[![Node.js >=20](https://img.shields.io/badge/node-%3E%3D20-brightgreen)](https://nodejs.org)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

---

## What is SkillsCenter?

SkillsCenter is a platform for discovering, sharing, and managing **skills** — reusable prompt files (like `SKILL.md`) that extend the capabilities of AI coding agents such as Claude Code, Codex CLI, Cursor, and others.

The CLI is the bridge between your local agent setup and the SkillsCenter dashboard. It detects which agents you have installed, reads their skills and MCP servers, and syncs that inventory to your account.

---

## Installation

**Requires Node.js ≥ 20**

```bash
# Install globally
npm install -g @skillscenter/cli

# Or run without installing
npx @skillscenter/cli@latest scan
```

### Windows

Open PowerShell or Windows Terminal and run the same commands above. Agent config paths are resolved automatically — no manual path adjustments needed.

### Build from source

```bash
git clone https://github.com/royvillasana/skillscenter-cli
cd skillscenter-cli
npm install
npm run build
node dist/index.js --help
```

---

## Quick start

```bash
# 1. Save your API token (get it from skillscenter.dev/dashboard)
skillscenter auth set-token <your-token>

# 2. Scan your local agents
skillscenter scan

# 3. Push your inventory to the dashboard
skillscenter push
```

---

## Commands

### `skillscenter scan`

Detect all AI agents installed on your machine and list their skills and MCP servers. Outputs a JSON inventory to stdout.

```bash
skillscenter scan
skillscenter scan --dry-run   # detect without writing to disk
skillscenter scan --quiet     # suppress informational output
```

| Option | Description |
|---|---|
| `--dry-run` | Run detection without writing the inventory file |
| `--quiet` | Suppress human-readable stderr output |

---

### `skillscenter push`

Push your scanned inventory to the SkillsCenter dashboard. Requires an API token saved via `auth set-token` or passed with `--token`.

```bash
skillscenter push
skillscenter push --token sk_live_abc123   # one-off token override
skillscenter push --dry-run               # validate payload without sending
```

| Option | Description |
|---|---|
| `--token <token>` | Override the stored API token for this push |
| `--dry-run` | Show what would be sent without making a network request |

---

### `skillscenter install <slug> --to <agent>`

Copy a single skill from the agent it lives in to another agent's skills directory.

```bash
skillscenter install commit --to codex-cli
skillscenter install review-pr --to cursor
```

| Option | Description |
|---|---|
| `--to <agent>` | Target agent type (see [Supported agents](#supported-agents)) |

---

### `skillscenter install-all --from <agent> --to <agent>`

Copy **every** skill from one agent to another in a single command — no need to run `install` once per skill.

```bash
skillscenter install-all --from claude-code --to codex-cli
skillscenter install-all --from claude-code --to cursor
```

| Option | Description |
|---|---|
| `--from <agent>` | Source agent type |
| `--to <agent>` | Target agent type |

Per-skill results (copied / skipped / error) are printed to stderr. The command exits 0 if at least one skill was copied successfully.

---

### `skillscenter auth set-token <token>`

Save your SkillsCenter API token to `~/.skillscenter/auth.json` so you don't need to pass `--token` on every push.

```bash
skillscenter auth set-token sk_live_abc123
```

Get your token from [skillscenter.dev/dashboard](https://skillscenter.dev/dashboard).

---

### `skillscenter hook`

Manage a post-scan hook that automatically pushes your inventory whenever your AI agent starts a new session.

```bash
# Install the hook (defaults to Claude Code)
skillscenter hook install

# Install for a specific agent
skillscenter hook install --agent gemini-cli

# Check whether the hook is active
skillscenter hook status

# Trigger the hook manually (scan + push)
skillscenter hook run

# Remove the hook
skillscenter hook uninstall
```

| Subcommand | Description |
|---|---|
| `hook install [--agent <agent>]` | Install post-scan hook for the given agent |
| `hook uninstall` | Remove the installed hook |
| `hook status` | Show whether the hook is installed |
| `hook run` | Manually trigger the hook |

---

## Supported agents

The CLI auto-detects the following AI coding agents:

| Agent | Skills path |
|---|---|
| `claude-code` | `~/.claude/skills/` |
| `codex-cli` | `~/.codex/skills/` |
| `gemini-cli` | `~/.gemini/skills/` |
| `copilot-cli` | `~/.copilot/skills/` |
| `opencode` | `~/.opencode/skills/` |
| `cursor` | `~/.cursor/skills/` |

---

## How skills work

A skill is a directory inside an agent's `skills/` folder containing a `SKILL.md` file — a markdown prompt file the agent loads automatically. For example:

```
~/.claude/skills/
  commit/
    SKILL.md      ← loaded by Claude Code as the /commit skill
  review-pr/
    SKILL.md
```

SkillsCenter indexes these files so you can discover skills shared by the community, replicate your own setup across agents, and keep your inventory in sync.

---

## Contributing

Pull requests are welcome. For significant changes, please open an issue first to discuss what you'd like to change.

```bash
git clone https://github.com/royvillasana/skillscenter-cli
cd skillscenter-cli
npm install
npm test
```

---

## License

MIT
