import { describe, it, expect } from 'vitest';
import type { Fs } from '../fs.js';
import { detectCursorAgent } from '../detector/cursor.js';

const CURSOR_DIR = '/home/user/.cursor';
const SKILLS_DIR = `${CURSOR_DIR}/skills`;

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

function makeFs(files: Record<string, string>, dirs: string[]): Fs {
  return {
    async readFile(path: string, _encoding: 'utf-8'): Promise<string> {
      if (path in files) return files[path]!;
      throw Object.assign(new Error(`ENOENT: ${path}`), { code: 'ENOENT' });
    },
    async writeFile(_path: string, _data: string): Promise<void> {},
    async readdir(path: string): Promise<string[]> {
      if (dirs.includes(path)) {
        return Object.keys(files)
          .filter((f) => f.startsWith(path + '/'))
          .map((f) => f.slice(path.length + 1).split('/')[0])
          .filter((v, i, a) => a.indexOf(v) === i);
      }
      throw Object.assign(new Error(`ENOENT: ${path}`), { code: 'ENOENT' });
    },
    async mkdir(_path: string): Promise<string | undefined> { return undefined; },
    async stat(path: string): Promise<import('node:fs').Stats> {
      const isDir = dirs.includes(path);
      if (!isDir && !(path in files)) {
        throw Object.assign(new Error(`ENOENT: ${path}`), { code: 'ENOENT' });
      }
      return { isDirectory: () => isDir, isFile: () => !isDir } as unknown as import('node:fs').Stats;
    },
  };
}

describe('detectCursorAgent', () => {
  it('returns AgentInventory with agentType cursor when ~/.cursor/ exists', async () => {
    const fs = makeFs({}, [CURSOR_DIR]);
    const result = await detectCursorAgent(fs, CURSOR_DIR);
    expect(result).not.toBeNull();
    expect(result!.agentType).toBe('cursor');
    expect(result!.detectedPath).toBe(CURSOR_DIR);
  });

  it('returns null when ~/.cursor/ does not exist', async () => {
    const fs = makeFs({}, []);
    const result = await detectCursorAgent(fs, CURSOR_DIR);
    expect(result).toBeNull();
  });

  it('populates skills when skills dir exists', async () => {
    const fs = makeFs(
      { [`${SKILLS_DIR}/stripe/SKILL.md`]: VALID_SKILL_MD },
      [CURSOR_DIR, SKILLS_DIR, `${SKILLS_DIR}/stripe`],
    );
    const result = await detectCursorAgent(fs, CURSOR_DIR);
    expect(result!.skills).toHaveLength(1);
    expect(result!.skills[0].slug).toBe('stripe');
  });

  it('returns empty skills when skills dir is missing', async () => {
    const fs = makeFs({}, [CURSOR_DIR]);
    const result = await detectCursorAgent(fs, CURSOR_DIR);
    expect(result!.skills).toEqual([]);
  });
});
