#!/usr/bin/env node
import { Command } from 'commander';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { readFileSync, existsSync } from 'node:fs';

import { nodeFsAdapter } from './fs.js';
import { runScan, ADAPTERS } from './commands/scan.js';
import { installHook, uninstallHook, hookStatus, runHookRun, installHookForAgent, RECOMMENDATIONS_PATH } from './commands/hook.js';
import { setToken } from './commands/auth.js';
import { runPush } from './commands/push.js';
import { runInstall } from './commands/install.js';
import { runInstallAll } from './commands/install-all.js';

const program = new Command();

program
  .name('skillscenter')
  .description('SkillsCenter CLI — scan your local AI agent setup')
  .version('0.0.1');

// ── scan ─────────────────────────────────────────────────────────────────────

program
  .command('scan')
  .description('Scan the local AI agent setup and write an inventory')
  .option('--dry-run', 'Run detection without writing inventory to disk', false)
  .option('--quiet', 'Suppress human-readable stderr output', false)
  .action(async (opts: { dryRun: boolean; quiet: boolean }) => {
    const cwd = process.cwd();

    const projectFiles: Record<string, string> = {};
    for (const name of ['package.json', 'pnpm-lock.yaml', 'yarn.lock', 'package-lock.json']) {
      const p = join(cwd, name);
      if (existsSync(p)) {
        projectFiles[name] = readFileSync(p, 'utf-8');
      }
    }

    const result = await runScan(
      { dryRun: opts.dryRun, quiet: opts.quiet },
      { projectFiles, fs: nodeFsAdapter, adapters: ADAPTERS },
    );

    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  });

// ── push ─────────────────────────────────────────────────────────────────────

program
  .command('push')
  .description('Push the local inventory to the SkillsCenter API')
  .option('--token <token>', 'Supabase access token (overrides ~/.skillscenter/auth.json)')
  .option('--dry-run', 'Show what would be pushed without making a network request', false)
  .action(async (opts: { token?: string; dryRun: boolean }) => {
    const exitCode = await runPush(
      { token: opts.token, dryRun: opts.dryRun },
      {
        fs: nodeFsAdapter,
        fetch: globalThis.fetch,
        stdout: (msg) => process.stdout.write(msg),
        stderr: (msg) => process.stderr.write(msg),
      },
    );
    process.exit(exitCode);
  });

// ── install ───────────────────────────────────────────────────────────────────

program
  .command('install <skill-slug>')
  .description('Copy a locally-installed skill to another agent')
  .requiredOption('--to <agent-type>', 'Target agent type (e.g. codex-cli, cursor, gemini-cli)')
  .action(async (slug: string, opts: { to: string }) => {
    await runInstall(
      { slug, targetAgent: opts.to },
      {
        fs: nodeFsAdapter,
        adapters: ADAPTERS,
        stderr: (msg) => process.stderr.write(msg + '\n'),
        stdout: (msg) => process.stderr.write(msg + '\n'),
      },
    );
  });

// ── install-all ───────────────────────────────────────────────────────────────

program
  .command('install-all')
  .description('Copy all locally-installed skills from one agent to another')
  .requiredOption('--from <agent-type>', 'Source agent type (e.g. claude-code, codex-cli)')
  .requiredOption('--to <agent-type>', 'Target agent type (e.g. codex-cli, cursor, gemini-cli)')
  .action(async (opts: { from: string; to: string }) => {
    await runInstallAll(
      { fromAgent: opts.from, toAgent: opts.to },
      {
        fs: nodeFsAdapter,
        adapters: ADAPTERS,
        stderr: (msg) => process.stderr.write(msg + '\n'),
        stdout: (msg) => process.stdout.write(msg + '\n'),
      },
    );
  });

// ── auth ─────────────────────────────────────────────────────────────────────

const authCmd = program.command('auth').description('Manage SkillsCenter authentication');

authCmd
  .command('set-token <token>')
  .description('Store a Supabase access token in ~/.skillscenter/auth.json')
  .action(async (token: string) => {
    await setToken(token, nodeFsAdapter);
    process.stdout.write('Token saved to ~/.skillscenter/auth.json\n');
  });

// ── hook ─────────────────────────────────────────────────────────────────────

const hookCmd = program.command('hook').description('Manage the SkillsCenter SessionStart hook');

const settingsPath = join(homedir(), '.claude', 'settings.json');

hookCmd
  .command('run')
  .description('Run the SkillsCenter SessionStart hook — reads recommendations cache and outputs context')
  .action(() => {
    runHookRun({
      readCache: () => {
        try {
          return readFileSync(RECOMMENDATIONS_PATH, 'utf-8');
        } catch {
          return null;
        }
      },
      stdout: (msg) => process.stdout.write(msg),
    });
  });

hookCmd
  .command('install')
  .description('Install the SkillsCenter hook (default: Claude Code)')
  .option('--agent <agent>', 'Target agent: claude-code (default), gemini-cli, cursor, codex-cli')
  .action(async (opts: { agent?: string }) => {
    const agent = opts.agent ?? 'claude-code';
    const geminiSettingsPath = join(homedir(), '.gemini', 'settings.json');
    await installHookForAgent(agent, nodeFsAdapter, {
      claudeSettingsPath: settingsPath,
      geminiSettingsPath,
      stderr: (msg) => process.stderr.write(msg),
    });
    if (agent === 'claude-code' || !opts.agent) {
      process.stderr.write('SkillsCenter hook installed.\n');
    }
  });

hookCmd
  .command('uninstall')
  .description('Remove the SkillsCenter hook from ~/.claude/settings.json')
  .action(async () => {
    await uninstallHook(settingsPath, nodeFsAdapter);
    process.stderr.write('SkillsCenter hook removed.\n');
  });

hookCmd
  .command('status')
  .description('Check whether the SkillsCenter hook is installed')
  .action(async () => {
    const installed = await hookStatus(settingsPath, nodeFsAdapter);
    if (installed) {
      process.stdout.write('SkillsCenter hook: installed\n');
    } else {
      process.stdout.write('SkillsCenter hook: not installed\n');
    }
  });

program.parseAsync(process.argv).catch((err: unknown) => {
  process.stderr.write(`Error: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
