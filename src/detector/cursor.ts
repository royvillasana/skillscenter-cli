import { homedir } from 'node:os';
import { join } from 'node:path';
import type { AgentInventory } from '@skillscenter/core';
import type { Fs } from '../fs.js';
import { detectSkillsFromDir, dirExists } from './shared.js';

export async function detectCursorAgent(
  fs: Fs,
  cursorDir: string = join(homedir(), '.cursor'),
): Promise<AgentInventory | null> {
  if (!(await dirExists(cursorDir, fs))) return null;

  const skills = await detectSkillsFromDir(cursorDir, fs);

  return {
    agentType: 'cursor',
    detectedPath: cursorDir,
    skills,
    mcps: [],
  };
}
