import { homedir } from 'node:os';
import { join } from 'node:path';
import type { AgentInventory } from '@skillscenter/core';
import type { Fs } from '../fs.js';
import { detectSkillsFromDir, dirExists } from './shared.js';

export async function detectCodexCliAgent(
  fs: Fs,
  codexDir: string = join(homedir(), '.codex'),
): Promise<AgentInventory | null> {
  if (!(await dirExists(codexDir, fs))) return null;

  const skills = await detectSkillsFromDir(codexDir, fs);

  return {
    agentType: 'codex-cli',
    detectedPath: codexDir,
    skills,
    mcps: [],
  };
}
