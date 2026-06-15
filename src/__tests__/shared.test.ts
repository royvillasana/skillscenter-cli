import { describe, it, expect } from 'vitest';
import type { Fs } from '../fs.js';
import { readSkillFile } from '../detector/shared.js';

function makeFs(files: Record<string, string>, dirs: string[]): Fs {
  return {
    async readFile(path: string, _encoding: 'utf-8'): Promise<string> {
      if (path in files) return files[path];
      const err = Object.assign(new Error(`ENOENT: ${path}`), { code: 'ENOENT' });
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
      const err = Object.assign(new Error(`ENOENT: ${path}`), { code: 'ENOENT' });
      throw err;
    },
    async mkdir(_path: string, _options?: { recursive?: boolean }): Promise<string | undefined> {
      return undefined;
    },
    async stat(path: string): Promise<import('node:fs').Stats> {
      const isDir = dirs.includes(path) || Object.keys(files).some((f) => f.startsWith(path + '/'));
      if (!isDir && !(path in files)) {
        const err = Object.assign(new Error(`ENOENT: ${path}`), { code: 'ENOENT' });
        throw err;
      }
      return { isDirectory: () => isDir } as import('node:fs').Stats;
    },
  };
}

const AGENT_DIR = '/home/user/.claude';
const SKILL_CONTENT = `---\nname: My Skill\ndescription: A skill\n---\n`;

describe('readSkillFile', () => {
  it('returns raw SKILL.md content when file exists', async () => {
    const fs = makeFs(
      { [`${AGENT_DIR}/skills/my-skill/SKILL.md`]: SKILL_CONTENT },
      [AGENT_DIR, `${AGENT_DIR}/skills`, `${AGENT_DIR}/skills/my-skill`],
    );
    const result = await readSkillFile(AGENT_DIR, 'my-skill', fs);
    expect(result).toBe(SKILL_CONTENT);
  });

  it('returns null when skill directory exists but has no SKILL.md', async () => {
    const fs = makeFs(
      {},
      [AGENT_DIR, `${AGENT_DIR}/skills`, `${AGENT_DIR}/skills/my-skill`],
    );
    const result = await readSkillFile(AGENT_DIR, 'my-skill', fs);
    expect(result).toBeNull();
  });

  it('returns null when skill directory does not exist', async () => {
    const fs = makeFs({}, [AGENT_DIR, `${AGENT_DIR}/skills`]);
    const result = await readSkillFile(AGENT_DIR, 'nonexistent', fs);
    expect(result).toBeNull();
  });
});
