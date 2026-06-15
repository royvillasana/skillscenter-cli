import { homedir } from 'node:os';
import { join } from 'node:path';
import type { AgentInventory } from '@skillscenter/core';
import type { Fs } from '../fs.js';
import { detectSkillsFromDir, dirExists } from './shared.js';

export async function detectCopilotCliAgent(
  fs: Fs,
  copilotDir: string = join(homedir(), '.config', 'github-copilot'),
): Promise<AgentInventory | null> {
  if (!(await dirExists(copilotDir, fs))) return null;

  const skills = await detectSkillsFromDir(copilotDir, fs);

  return {
    agentType: 'copilot-cli',
    detectedPath: copilotDir,
    skills,
    mcps: [],
  };
}
