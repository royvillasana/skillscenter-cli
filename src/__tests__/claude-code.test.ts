import { describe, it, expect } from 'vitest';
import type { Fs } from '../fs.js';
import { detectClaudeCodeAgent } from '../detector/claude-code.js';

function makeFs(files: Record<string, string | null>, dirs: string[]): Fs {
  return {
    async readFile(path: string, _encoding: 'utf-8'): Promise<string> {
      if (path in files) {
        const content = files[path];
        if (content === null) {
          const err = Object.assign(new Error(`ENOENT: no such file or directory, open '${path}'`), { code: 'ENOENT' });
          throw err;
        }
        return content;
      }
      const err = Object.assign(new Error(`ENOENT: no such file or directory, open '${path}'`), { code: 'ENOENT' });
      throw err;
    },
    async writeFile(_path: string, _data: string): Promise<void> {},
    async readdir(path: string): Promise<string[]> {
      if (dirs.includes(path)) {
        return Object.keys(files)
          .filter((f) => f.startsWith(path + '/'))
          .map((f) => f.slice(path.length + 1).split('/')[0])
          .filter((v, i, a) => a.indexOf(v) === i);
      }
      const err = Object.assign(new Error(`ENOENT: no such file or directory, scandir '${path}'`), { code: 'ENOENT' });
      throw err;
    },
    async mkdir(_path: string, _options?: { recursive?: boolean }): Promise<string | undefined> {
      return undefined;
    },
    async stat(path: string): Promise<import('node:fs').Stats> {
      const isDir = dirs.includes(path) || Object.keys(files).some((f) => f.startsWith(path + '/'));
      if (!isDir && !(path in files)) {
        const err = Object.assign(new Error(`ENOENT: no such file or directory, stat '${path}'`), { code: 'ENOENT' });
        throw err;
      }
      return {
        isDirectory: () => isDir,
        isFile: () => !isDir,
      } as unknown as import('node:fs').Stats;
    },
  };
}

const CLAUDE_DIR = '/home/user/.claude';
const SKILLS_DIR = `${CLAUDE_DIR}/skills`;
const SETTINGS_PATH = `${CLAUDE_DIR}/settings.json`;

const VALID_SKILL_MD = `---
name: stripe
description: Stripe best practices
sourceRepo: https://github.com/org/stripe-skill
version: 1.0.0
tags:
  - stripe
  - payments
---
# Stripe Skill
`;

describe('detectClaudeCodeAgent', () => {
  describe('skill detection', () => {
    it('returns one SkillEntry per valid SKILL.md with slug set to directory name', async () => {
      const fs = makeFs(
        {
          [`${SKILLS_DIR}/stripe/SKILL.md`]: VALID_SKILL_MD,
          [SETTINGS_PATH]: '{}',
        },
        [CLAUDE_DIR, SKILLS_DIR, `${SKILLS_DIR}/stripe`],
      );

      const result = await detectClaudeCodeAgent(CLAUDE_DIR, fs);

      expect(result.skills).toHaveLength(1);
      expect(result.skills[0].slug).toBe('stripe');
      expect(result.skills[0].name).toBe('stripe');
    });

    it('returns empty skills array when skills directory is missing', async () => {
      const fs = makeFs(
        { [SETTINGS_PATH]: '{}' },
        [CLAUDE_DIR],
      );

      const result = await detectClaudeCodeAgent(CLAUDE_DIR, fs);

      expect(result.skills).toEqual([]);
    });

    it('skips skill subdirectory with invalid SKILL.md and returns others', async () => {
      const fs = makeFs(
        {
          [`${SKILLS_DIR}/stripe/SKILL.md`]: VALID_SKILL_MD,
          [`${SKILLS_DIR}/broken/SKILL.md`]: 'no frontmatter here',
          [SETTINGS_PATH]: '{}',
        },
        [CLAUDE_DIR, SKILLS_DIR, `${SKILLS_DIR}/stripe`, `${SKILLS_DIR}/broken`],
      );

      const result = await detectClaudeCodeAgent(CLAUDE_DIR, fs);

      expect(result.skills).toHaveLength(1);
      expect(result.skills[0].slug).toBe('stripe');
    });

    it('skips skill subdirectory with missing SKILL.md', async () => {
      const fs = makeFs(
        {
          [`${SKILLS_DIR}/stripe/SKILL.md`]: VALID_SKILL_MD,
          [SETTINGS_PATH]: '{}',
        },
        [CLAUDE_DIR, SKILLS_DIR, `${SKILLS_DIR}/stripe`, `${SKILLS_DIR}/no-skill-md`],
      );

      const result = await detectClaudeCodeAgent(CLAUDE_DIR, fs);

      expect(result.skills).toHaveLength(1);
      expect(result.skills[0].slug).toBe('stripe');
    });
  });

  describe('MCP detection', () => {
    it('returns one McpEntry per mcpServers entry', async () => {
      const fs = makeFs(
        {
          [SETTINGS_PATH]: JSON.stringify({ mcpServers: { github: {}, stripe: {} } }),
        },
        [CLAUDE_DIR, SKILLS_DIR],
      );

      const result = await detectClaudeCodeAgent(CLAUDE_DIR, fs);

      expect(result.mcps).toHaveLength(2);
      expect(result.mcps.map((m) => m.name).sort()).toEqual(['github', 'stripe']);
    });

    it('returns empty mcps when settings.json has no mcpServers key', async () => {
      const fs = makeFs(
        { [SETTINGS_PATH]: JSON.stringify({ hooks: {} }) },
        [CLAUDE_DIR, SKILLS_DIR],
      );

      const result = await detectClaudeCodeAgent(CLAUDE_DIR, fs);

      expect(result.mcps).toEqual([]);
    });

    it('returns empty mcps when settings.json does not exist', async () => {
      const fs = makeFs({}, [CLAUDE_DIR, SKILLS_DIR]);

      const result = await detectClaudeCodeAgent(CLAUDE_DIR, fs);

      expect(result.mcps).toEqual([]);
    });

    it('returns empty mcps when settings.json is malformed JSON', async () => {
      const fs = makeFs(
        { [SETTINGS_PATH]: 'not-valid-json{{{' },
        [CLAUDE_DIR, SKILLS_DIR],
      );

      const result = await detectClaudeCodeAgent(CLAUDE_DIR, fs);

      expect(result.mcps).toEqual([]);
    });
  });

  describe('AgentInventory shape', () => {
    it('sets agentType to "claude-code" and detectedPath to the input claudeDir', async () => {
      const fs = makeFs(
        { [SETTINGS_PATH]: '{}' },
        [CLAUDE_DIR, SKILLS_DIR],
      );

      const result = await detectClaudeCodeAgent(CLAUDE_DIR, fs);

      expect(result.agentType).toBe('claude-code');
      expect(result.detectedPath).toBe(CLAUDE_DIR);
    });
  });
});
