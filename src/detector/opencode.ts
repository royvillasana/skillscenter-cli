import { homedir } from 'node:os';
import { join } from 'node:path';
import type { AgentInventory } from '@skillscenter/core';
import type { Fs } from '../fs.js';
import { detectSkillsFromDir, dirExists } from './shared.js';

export async function detectOpenCodeAgent(
  fs: Fs,
  openCodeDir: string = join(homedir(), '.opencode'),
): Promise<AgentInventory | null> {
  if (!(await dirExists(openCodeDir, fs))) return null;

  const skills = await detectSkillsFromDir(openCodeDir, fs);

  return {
    agentType: 'opencode',
    detectedPath: openCodeDir,
    skills,
    mcps: [],
  };
}
