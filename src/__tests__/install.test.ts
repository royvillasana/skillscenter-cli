import { describe, it, expect } from 'vitest';
import type { Fs } from '../fs.js';
import type { AgentAdapter } from '../fs.js';
import type { AgentInventory } from '@skillscenter/core';
import { runInstall } from '../commands/install.js';

const SKILL_CONTENT = `---\nname: My Skill\ndescription: A test skill\n---\n`;

function makeFs(
  files: Record<string, string>,
  dirs: string[],
): { fs: Fs; written: Record<string, string>; madeirs: string[] } {
  const written: Record<string, string> = {};
  const madeirs: string[] = [];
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
      madeirs.push(path);
      return undefined;
    },
    async stat(path: string): Promise<import('node:fs').Stats> {
      const allFiles = { ...files, ...written };
      const isDir =
        dirs.includes(path) ||
        madeirs.includes(path) ||
        Object.keys(allFiles).some((f) => f.startsWith(path + '/'));
      if (!isDir && !(path in allFiles)) {
        const err = Object.assign(new Error(`ENOENT: ${path}`), { code: 'ENOENT' });
        throw err;
      }
      return { isDirectory: () => isDir } as import('node:fs').Stats;
    },
  };
  return { fs: fakeFs, written, madeirs };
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

describe('runInstall', () => {
  it('copies SKILL.md from source adapter to target agent dir', async () => {
    const { fs, written } = makeFs(
      { [`${CLAUDE_DIR}/skills/my-skill/SKILL.md`]: SKILL_CONTENT },
      [CLAUDE_DIR, `${CLAUDE_DIR}/skills`, `${CLAUDE_DIR}/skills/my-skill`, CODEX_DIR],
    );
    const adapters = [
      makeAdapter('claude-code', CLAUDE_DIR, ['my-skill']),
      makeAdapter('codex-cli', CODEX_DIR, []),
    ];

    const errors: string[] = [];
    await runInstall(
      { slug: 'my-skill', targetAgent: 'codex-cli' },
      { fs, adapters, stderr: (m) => errors.push(m) },
    );

    expect(written[`${CODEX_DIR}/skills/my-skill/SKILL.md`]).toBe(SKILL_CONTENT);
    expect(errors).toHaveLength(0);
  });

  it('errors when skill is not found in any adapter', async () => {
    const { fs } = makeFs({}, [CLAUDE_DIR, CODEX_DIR]);
    const adapters = [
      makeAdapter('claude-code', CLAUDE_DIR, []),
      makeAdapter('codex-cli', CODEX_DIR, []),
    ];

    let exitCode = 0;
    await expect(
      runInstall(
        { slug: 'unknown-skill', targetAgent: 'codex-cli' },
        { fs, adapters, stderr: () => {}, exit: (code) => { exitCode = code; throw new Error('exit'); } },
      ),
    ).rejects.toThrow('exit');
    expect(exitCode).not.toBe(0);
  });

  it('errors when target agent directory does not exist', async () => {
    const { fs } = makeFs(
      { [`${CLAUDE_DIR}/skills/my-skill/SKILL.md`]: SKILL_CONTENT },
      [CLAUDE_DIR, `${CLAUDE_DIR}/skills`, `${CLAUDE_DIR}/skills/my-skill`],
    );
    const adapters = [makeAdapter('claude-code', CLAUDE_DIR, ['my-skill'])];

    let exitCode = 0;
    await expect(
      runInstall(
        { slug: 'my-skill', targetAgent: 'codex-cli' },
        { fs, adapters, stderr: () => {}, exit: (code) => { exitCode = code; throw new Error('exit'); } },
      ),
    ).rejects.toThrow('exit');
    expect(exitCode).not.toBe(0);
  });

  it('is idempotent — overwrites existing file without error', async () => {
    const { fs, written } = makeFs(
      {
        [`${CLAUDE_DIR}/skills/my-skill/SKILL.md`]: SKILL_CONTENT,
        [`${CODEX_DIR}/skills/my-skill/SKILL.md`]: 'old content',
      },
      [
        CLAUDE_DIR, `${CLAUDE_DIR}/skills`, `${CLAUDE_DIR}/skills/my-skill`,
        CODEX_DIR, `${CODEX_DIR}/skills`, `${CODEX_DIR}/skills/my-skill`,
      ],
    );
    const adapters = [
      makeAdapter('claude-code', CLAUDE_DIR, ['my-skill']),
      makeAdapter('codex-cli', CODEX_DIR, ['my-skill']),
    ];

    await runInstall(
      { slug: 'my-skill', targetAgent: 'codex-cli' },
      { fs, adapters, stderr: () => {} },
    );

    expect(written[`${CODEX_DIR}/skills/my-skill/SKILL.md`]).toBe(SKILL_CONTENT);
  });

  it('resolves source from first adapter that has the skill (first-match wins)', async () => {
    const contentA = '# From A';
    const contentB = '# From B';
    const GEMINI_DIR = '/home/.gemini';
    const { fs, written } = makeFs(
      {
        [`${CLAUDE_DIR}/skills/my-skill/SKILL.md`]: contentA,
        [`${GEMINI_DIR}/skills/my-skill/SKILL.md`]: contentB,
      },
      [
        CLAUDE_DIR, `${CLAUDE_DIR}/skills`, `${CLAUDE_DIR}/skills/my-skill`,
        GEMINI_DIR, `${GEMINI_DIR}/skills`, `${GEMINI_DIR}/skills/my-skill`,
        CODEX_DIR,
      ],
    );
    const adapters = [
      makeAdapter('claude-code', CLAUDE_DIR, ['my-skill']),
      makeAdapter('gemini-cli', GEMINI_DIR, ['my-skill']),
      makeAdapter('codex-cli', CODEX_DIR, []),
    ];

    await runInstall(
      { slug: 'my-skill', targetAgent: 'codex-cli' },
      { fs, adapters, stderr: () => {} },
    );

    expect(written[`${CODEX_DIR}/skills/my-skill/SKILL.md`]).toBe(contentA);
  });
});
