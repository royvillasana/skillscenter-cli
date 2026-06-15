import { parseSkillFrontmatter } from '@skillscenter/core';
import type { SkillEntry } from '@skillscenter/core';
import type { Fs } from '../fs.js';

/** Scans <agentDir>/skills/ for SKILL.md files and returns parsed SkillEntry[]. */
export async function detectSkillsFromDir(agentDir: string, fs: Fs): Promise<SkillEntry[]> {
  const skillsDir = `${agentDir}/skills`;

  let entries: string[];
  try {
    entries = await fs.readdir(skillsDir);
  } catch {
    return [];
  }

  const skills: SkillEntry[] = [];
  for (const entry of entries) {
    let content: string;
    try {
      content = await fs.readFile(`${skillsDir}/${entry}/SKILL.md`, 'utf-8');
    } catch {
      continue;
    }
    const result = parseSkillFrontmatter(content);
    if (!result.ok) continue;
    skills.push({
      slug: entry,
      name: result.data.name,
      description: result.data.description,
      sourceRepo: result.data.sourceRepo ?? '',
      version: result.data.version,
    });
  }
  return skills;
}

/** Reads raw SKILL.md content for a given slug from agentDir/skills/<slug>/SKILL.md. Returns null if not found. */
export async function readSkillFile(agentDir: string, slug: string, fs: Fs): Promise<string | null> {
  try {
    return await fs.readFile(`${agentDir}/skills/${slug}/SKILL.md`, 'utf-8');
  } catch {
    return null;
  }
}

/** Returns true if the given directory exists and is a directory. */
export async function dirExists(path: string, fs: Fs): Promise<boolean> {
  try {
    const stat = await fs.stat(path);
    return stat.isDirectory();
  } catch {
    return false;
  }
}
