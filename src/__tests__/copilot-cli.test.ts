import { describe, it, expect } from 'vitest';
import type { Fs } from '../fs.js';
import { detectCopilotCliAgent } from '../detector/copilot-cli.js';

const COPILOT_DIR = '/home/user/.config/github-copilot';
const SKILLS_DIR = `${COPILOT_DIR}/skills`;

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

describe('detectCopilotCliAgent', () => {
  it('returns AgentInventory with agentType copilot-cli when config dir exists', async () => {
    const fs = makeFs({}, [COPILOT_DIR]);
    const result = await detectCopilotCliAgent(fs, COPILOT_DIR);
    expect(result).not.toBeNull();
    expect(result!.agentType).toBe('copilot-cli');
    expect(result!.detectedPath).toBe(COPILOT_DIR);
  });

  it('returns null when config dir does not exist', async () => {
    const fs = makeFs({}, []);
    const result = await detectCopilotCliAgent(fs, COPILOT_DIR);
    expect(result).toBeNull();
  });

  it('populates skills when skills dir exists', async () => {
    const fs = makeFs(
      { [`${SKILLS_DIR}/stripe/SKILL.md`]: VALID_SKILL_MD },
      [COPILOT_DIR, SKILLS_DIR, `${SKILLS_DIR}/stripe`],
    );
    const result = await detectCopilotCliAgent(fs, COPILOT_DIR);
    expect(result!.skills).toHaveLength(1);
    expect(result!.skills[0].slug).toBe('stripe');
  });

  it('returns empty skills when skills dir is missing', async () => {
    const fs = makeFs({}, [COPILOT_DIR]);
    const result = await detectCopilotCliAgent(fs, COPILOT_DIR);
    expect(result!.skills).toEqual([]);
  });
});
