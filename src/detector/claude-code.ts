import { parseSkillFrontmatter } from '@skillscenter/core';
import type { AgentInventory, McpEntry, SkillEntry } from '@skillscenter/core';
import type { Fs } from '../fs.js';

export async function detectClaudeCodeAgent(
  claudeDir: string,
  fs: Fs,
): Promise<AgentInventory> {
  const skills = await detectSkills(claudeDir, fs);
  const mcps = await detectMcps(claudeDir, fs);

  return {
    agentType: 'claude-code',
    detectedPath: claudeDir,
    skills,
    mcps,
  };
}

async function detectSkills(claudeDir: string, fs: Fs): Promise<SkillEntry[]> {
  const skillsDir = `${claudeDir}/skills`;

  let entries: string[];
  try {
    entries = await fs.readdir(skillsDir);
  } catch {
    return [];
  }

  const skills: SkillEntry[] = [];

  for (const entry of entries) {
    const skillMdPath = `${skillsDir}/${entry}/SKILL.md`;
    let content: string;
    try {
      content = await fs.readFile(skillMdPath, 'utf-8');
    } catch {
      continue;
    }

    const result = parseSkillFrontmatter(content);
    if (!result.ok) {
      continue;
    }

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

async function detectMcps(claudeDir: string, fs: Fs): Promise<McpEntry[]> {
  const settingsPath = `${claudeDir}/settings.json`;

  let raw: string;
  try {
    raw = await fs.readFile(settingsPath, 'utf-8');
  } catch {
    return [];
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }

  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    !('mcpServers' in parsed) ||
    typeof (parsed as Record<string, unknown>).mcpServers !== 'object' ||
    (parsed as Record<string, unknown>).mcpServers === null
  ) {
    return [];
  }

  const mcpServers = (parsed as Record<string, Record<string, unknown>>).mcpServers;

  return Object.keys(mcpServers).map((name): McpEntry => ({ name }));
}
