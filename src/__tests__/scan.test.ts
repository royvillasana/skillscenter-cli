import { describe, it, expect } from 'vitest';
import type { Fs, AgentAdapter } from '../fs.js';
import { runScan } from '../commands/scan.js';

const CLAUDE_DIR = '/home/user/.claude';
const SETTINGS_PATH = `${CLAUDE_DIR}/settings.json`;
const SKILLS_DIR = `${CLAUDE_DIR}/skills`;

const VALID_SKILL_MD = `---
name: stripe
description: Stripe best practices
sourceRepo: https://github.com/org/stripe-skill
version: 1.0.0
tags:
  - stripe
---
# Stripe Skill
`;

const PACKAGE_JSON = JSON.stringify({
  dependencies: { next: '^14.0.0' },
  devDependencies: {},
});

function makeFs(files: Record<string, string>, dirs: string[]): Fs {
  return {
    async readFile(path: string, _encoding: 'utf-8'): Promise<string> {
      if (path in files) return files[path]!;
      throw Object.assign(new Error(`ENOENT: ${path}`), { code: 'ENOENT' });
    },
    async writeFile(path: string, data: string): Promise<void> {
      files[path] = data;
    },
    async readdir(path: string): Promise<string[]> {
      if (dirs.includes(path)) {
        return Object.keys(files)
          .filter((f) => f.startsWith(path + '/'))
          .map((f) => f.slice(path.length + 1).split('/')[0])
          .filter((v, i, a) => a.indexOf(v) === i);
      }
      throw Object.assign(new Error(`ENOENT: ${path}`), { code: 'ENOENT' });
    },
    async mkdir(_path: string, _options?: { recursive?: boolean }): Promise<string | undefined> {
      if (!dirs.includes(_path)) dirs.push(_path);
      return undefined;
    },
    async stat(path: string): Promise<import('node:fs').Stats> {
      const isDir = dirs.includes(path);
      if (!isDir && !(path in files)) {
        throw Object.assign(new Error(`ENOENT: ${path}`), { code: 'ENOENT' });
      }
      return { isDirectory: () => isDir, isFile: () => !isDir } as unknown as import('node:fs').Stats;
    },
  };
}

const GEMINI_DIR = '/home/user/.gemini';

describe('runScan', () => {
  it('produces a ScanResult with inventory, stack, and scannedAt on successful scan', async () => {
    const files: Record<string, string> = {
      [SETTINGS_PATH]: JSON.stringify({ mcpServers: { github: {} } }),
      [`${SKILLS_DIR}/stripe/SKILL.md`]: VALID_SKILL_MD,
      'package.json': PACKAGE_JSON,
      'pnpm-lock.yaml': '',
    };
    const dirs = [CLAUDE_DIR, SKILLS_DIR, `${SKILLS_DIR}/stripe`];
    const fs = makeFs(files, dirs);
    const adapters: AgentAdapter[] = [
      { detect: (f) => import('../detector/claude-code.js').then(m => m.detectClaudeCodeAgent(CLAUDE_DIR, f)) },
    ];

    const result = await runScan(
      { dryRun: false, quiet: true },
      { projectFiles: { 'package.json': PACKAGE_JSON, 'pnpm-lock.yaml': '' }, fs, adapters },
    );

    expect(result.scannedAt).toBeTruthy();
    expect(new Date(result.scannedAt).toISOString()).toBe(result.scannedAt);
    expect(result.inventory).toHaveLength(1);
    expect(result.stack.packageManager).toBe('pnpm');
  });

  it('returns empty inventory when no agents are installed', async () => {
    const files: Record<string, string> = { 'package.json': PACKAGE_JSON, 'pnpm-lock.yaml': '' };
    const fs = makeFs(files, []);
    const adapters: AgentAdapter[] = [
      { detect: (f) => import('../detector/gemini-cli.js').then(m => m.detectGeminiCliAgent(f, GEMINI_DIR)) },
    ];

    const result = await runScan(
      { dryRun: false, quiet: true },
      { projectFiles: { 'package.json': PACKAGE_JSON, 'pnpm-lock.yaml': '' }, fs, adapters },
    );

    expect(result.inventory).toEqual([]);
  });

  it('returns unknown packageManager when no package.json is present', async () => {
    const files: Record<string, string> = {
      [SETTINGS_PATH]: '{}',
    };
    const fs = makeFs(files, [CLAUDE_DIR, SKILLS_DIR]);
    const adapters: AgentAdapter[] = [
      { detect: (f) => import('../detector/claude-code.js').then(m => m.detectClaudeCodeAgent(CLAUDE_DIR, f)) },
    ];

    const result = await runScan(
      { dryRun: false, quiet: true },
      { projectFiles: {}, fs, adapters },
    );

    expect(result.stack.packageManager).toBe('unknown');
    expect(result.stack.frameworks).toEqual([]);
    expect(result.stack.services).toEqual([]);
  });

  it('does not write inventory file when --dry-run is set', async () => {
    const files: Record<string, string> = {
      [SETTINGS_PATH]: '{}',
      'package.json': PACKAGE_JSON,
    };
    const fs = makeFs(files, [CLAUDE_DIR, SKILLS_DIR]);
    const adapters: AgentAdapter[] = [
      { detect: (f) => import('../detector/claude-code.js').then(m => m.detectClaudeCodeAgent(CLAUDE_DIR, f)) },
    ];

    await runScan(
      { dryRun: true, quiet: true },
      { projectFiles: { 'package.json': PACKAGE_JSON }, fs, adapters },
    );

    const inventoryWritten = Object.keys(files).some((p) => p.includes('inventory.json'));
    expect(inventoryWritten).toBe(false);
  });

  it('writes inventory to the skillscenter dir when not dry-run', async () => {
    const files: Record<string, string> = {
      [SETTINGS_PATH]: '{}',
      'package.json': PACKAGE_JSON,
    };
    const fs = makeFs(files, [CLAUDE_DIR, SKILLS_DIR]);
    const adapters: AgentAdapter[] = [
      { detect: (f) => import('../detector/claude-code.js').then(m => m.detectClaudeCodeAgent(CLAUDE_DIR, f)) },
    ];

    await runScan(
      { dryRun: false, quiet: true },
      { projectFiles: { 'package.json': PACKAGE_JSON }, fs, adapters },
    );

    const inventoryPath = Object.keys(files).find((p) => p.endsWith('inventory.json'));
    expect(inventoryPath).toBeTruthy();
    const parsed = JSON.parse(files[inventoryPath!]!);
    expect(parsed.scannedAt).toBeTruthy();
  });

  it('merges inventory from multiple adapters when both agents are installed', async () => {
    const files: Record<string, string> = {
      [SETTINGS_PATH]: '{}',
      [`${GEMINI_DIR}/skills/stripe/SKILL.md`]: VALID_SKILL_MD,
      'package.json': PACKAGE_JSON,
    };
    const dirs = [CLAUDE_DIR, SKILLS_DIR, GEMINI_DIR, `${GEMINI_DIR}/skills`, `${GEMINI_DIR}/skills/stripe`];
    const fs = makeFs(files, dirs);
    const adapters: AgentAdapter[] = [
      { detect: (f) => import('../detector/claude-code.js').then(m => m.detectClaudeCodeAgent(CLAUDE_DIR, f)) },
      { detect: (f) => import('../detector/gemini-cli.js').then(m => m.detectGeminiCliAgent(f, GEMINI_DIR)) },
    ];

    const result = await runScan(
      { dryRun: true, quiet: true },
      { projectFiles: { 'package.json': PACKAGE_JSON }, fs, adapters },
    );

    expect(result.inventory).toHaveLength(2);
    expect(result.inventory.map((i) => i.agentType).sort()).toEqual(['claude-code', 'gemini-cli']);
  });
});
