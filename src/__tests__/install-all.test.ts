import { describe, it, expect } from 'vitest';
import type { Fs } from '../fs.js';
import type { AgentAdapter } from '../fs.js';
import type { AgentInventory } from '@skillscenter/core';
import { runInstallAll } from '../commands/install-all.js';

const SKILL_A = `---\nname: Skill A\ndescription: First skill\n---\n`;
const SKILL_B = `---\nname: Skill B\ndescription: Second skill\n---\n`;

function makeFs(
  files: Record<string, string>,
  dirs: string[],
): { fs: Fs; written: Record<string, string>; madedirs: string[] } {
  const written: Record<string, string> = {};
  const madedirs: string[] = [];
  const fakeFs: Fs = {
    async readFile(path: string, _encoding: 'utf-8'): Promise<string> {
      if (path in files) return files[path];
      const err = Object.assign(new Error(`ENOENT: ${path}`), { code: 'ENOENT' });
      throw err;
    },
    async writeFile(path: string, data: string): Promise<void> {
      written[path] = data;
    },
    async readdir(path: string): Promise<string[]> {
      if (dirs.includes(path)) {
        return [...Object.keys(files), ...Object.keys(written)]
          .filter((f) => f.startsWith(path + '/'))
          .map((f) => f.slice(path.length + 1).split('/')[0])
          .filter((v, i, a) => a.indexOf(v) === i);
      }
      const err = Object.assign(new Error(`ENOENT: ${path}`), { code: 'ENOENT' });
      throw err;
    },
    async mkdir(path: string, _options?: { recursive?: boolean }): Promise<string | undefined> {
      madedirs.push(path);
      return undefined;
    },
    async stat(path: string): Promise<import('node:fs').Stats> {
      const allFiles = { ...files, ...written };
      const isDir =
        dirs.includes(path) ||
        madedirs.includes(path) ||
        Object.keys(allFiles).some((f) => f.startsWith(path + '/'));
      if (!isDir && !(path in allFiles)) {
        const err = Object.assign(new Error(`ENOENT: ${path}`), { code: 'ENOENT' });
        throw err;
      }
      return { isDirectory: () => isDir } as import('node:fs').Stats;
    },
  };
  return { fs: fakeFs, written, madedirs };
}

function makeAdapter(agentType: string, agentDir: string, skills: string[]): AgentAdapter {
  return {
    async detect(): Promise<AgentInventory | null> {
      return {
        agentType: agentType as AgentInventory['agentType'],
        detectedPath: agentDir,
        skills: skills.map((slug) => ({ slug, name: slug, description: '', sourceRepo: '' })),
        mcps: [],
      };
    },
  };
}

const CLAUDE_DIR = '/home/.claude';
const CODEX_DIR = '/home/.codex';

describe('runInstallAll', () => {
  it('copies all skills from source agent to target agent', async () => {
    const { fs, written } = makeFs(
      {
        [`${CLAUDE_DIR}/skills/skill-a/SKILL.md`]: SKILL_A,
        [`${CLAUDE_DIR}/skills/skill-b/SKILL.md`]: SKILL_B,
      },
      [
        CLAUDE_DIR,
        `${CLAUDE_DIR}/skills`,
        `${CLAUDE_DIR}/skills/skill-a`,
        `${CLAUDE_DIR}/skills/skill-b`,
        CODEX_DIR,
      ],
    );
    const adapters = [
      makeAdapter('claude-code', CLAUDE_DIR, ['skill-a', 'skill-b']),
      makeAdapter('codex-cli', CODEX_DIR, []),
    ];

    const errors: string[] = [];
    await runInstallAll(
      { fromAgent: 'claude-code', toAgent: 'codex-cli' },
      { fs, adapters, stderr: (m) => errors.push(m) },
    );

    expect(written[`${CODEX_DIR}/skills/skill-a/SKILL.md`]).toBe(SKILL_A);
    expect(written[`${CODEX_DIR}/skills/skill-b/SKILL.md`]).toBe(SKILL_B);
    expect(errors.some((e) => e.includes('skill-a'))).toBe(true);
    expect(errors.some((e) => e.includes('skill-b'))).toBe(true);
  });

  it('errors when source agent is not detected', async () => {
    const { fs } = makeFs({}, [CODEX_DIR]);
    const adapters = [makeAdapter('codex-cli', CODEX_DIR, [])];

    let exitCode = 0;
    await expect(
      runInstallAll(
        { fromAgent: 'gemini-cli', toAgent: 'codex-cli' },
        {
          fs,
          adapters,
          stderr: () => {},
          exit: (code) => {
            exitCode = code;
            throw new Error('exit');
          },
        },
      ),
    ).rejects.toThrow('exit');
    expect(exitCode).not.toBe(0);
  });

  it('errors when target agent is not detected', async () => {
    const { fs } = makeFs(
      { [`${CLAUDE_DIR}/skills/skill-a/SKILL.md`]: SKILL_A },
      [CLAUDE_DIR, `${CLAUDE_DIR}/skills`, `${CLAUDE_DIR}/skills/skill-a`],
    );
    const adapters = [makeAdapter('claude-code', CLAUDE_DIR, ['skill-a'])];

    let exitCode = 0;
    await expect(
      runInstallAll(
        { fromAgent: 'claude-code', toAgent: 'codex-cli' },
        {
          fs,
          adapters,
          stderr: () => {},
          exit: (code) => {
            exitCode = code;
            throw new Error('exit');
          },
        },
      ),
    ).rejects.toThrow('exit');
    expect(exitCode).not.toBe(0);
  });

  it('is idempotent — overwrites existing files without error', async () => {
    const { fs, written } = makeFs(
      {
        [`${CLAUDE_DIR}/skills/skill-a/SKILL.md`]: SKILL_A,
        [`${CODEX_DIR}/skills/skill-a/SKILL.md`]: 'old content',
      },
      [
        CLAUDE_DIR,
        `${CLAUDE_DIR}/skills`,
        `${CLAUDE_DIR}/skills/skill-a`,
        CODEX_DIR,
        `${CODEX_DIR}/skills`,
        `${CODEX_DIR}/skills/skill-a`,
      ],
    );
    const adapters = [
      makeAdapter('claude-code', CLAUDE_DIR, ['skill-a']),
      makeAdapter('codex-cli', CODEX_DIR, ['skill-a']),
    ];

    const errors: string[] = [];
    await runInstallAll(
      { fromAgent: 'claude-code', toAgent: 'codex-cli' },
      { fs, adapters, stderr: (m) => errors.push(m) },
    );

    expect(written[`${CODEX_DIR}/skills/skill-a/SKILL.md`]).toBe(SKILL_A);
  });

  it('reports per-skill result line on stderr', async () => {
    const { fs } = makeFs(
      {
        [`${CLAUDE_DIR}/skills/skill-a/SKILL.md`]: SKILL_A,
        [`${CLAUDE_DIR}/skills/skill-b/SKILL.md`]: SKILL_B,
      },
      [
        CLAUDE_DIR,
        `${CLAUDE_DIR}/skills`,
        `${CLAUDE_DIR}/skills/skill-a`,
        `${CLAUDE_DIR}/skills/skill-b`,
        CODEX_DIR,
      ],
    );
    const adapters = [
      makeAdapter('claude-code', CLAUDE_DIR, ['skill-a', 'skill-b']),
      makeAdapter('codex-cli', CODEX_DIR, []),
    ];

    const lines: string[] = [];
    await runInstallAll(
      { fromAgent: 'claude-code', toAgent: 'codex-cli' },
      { fs, adapters, stderr: (m) => lines.push(m) },
    );

    expect(lines.length).toBe(2);
    expect(lines.every((l) => l.includes('skill-a') || l.includes('skill-b'))).toBe(true);
  });

  it('uses injected fs and adapters without touching real filesystem', async () => {
    const FAKE_DIR = '/fake/isolated';
    const FAKE_TARGET = '/fake/target';
    const { fs, written } = makeFs(
      { [`${FAKE_DIR}/skills/isolated-skill/SKILL.md`]: SKILL_A },
      [
        FAKE_DIR,
        `${FAKE_DIR}/skills`,
        `${FAKE_DIR}/skills/isolated-skill`,
        FAKE_TARGET,
      ],
    );
    const adapters = [
      makeAdapter('claude-code', FAKE_DIR, ['isolated-skill']),
      makeAdapter('codex-cli', FAKE_TARGET, []),
    ];

    await runInstallAll(
      { fromAgent: 'claude-code', toAgent: 'codex-cli' },
      { fs, adapters, stderr: () => {} },
    );

    expect(written[`${FAKE_TARGET}/skills/isolated-skill/SKILL.md`]).toBe(SKILL_A);
  });
});
