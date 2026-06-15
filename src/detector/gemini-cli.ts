import { homedir } from 'node:os';
import { join } from 'node:path';
import type { AgentInventory } from '@skillscenter/core';
import type { Fs } from '../fs.js';
import { detectSkillsFromDir, dirExists } from './shared.js';

export async function detectGeminiCliAgent(
  fs: Fs,
  geminiDir: string = join(homedir(), '.gemini'),
): Promise<AgentInventory | null> {
  if (!(await dirExists(geminiDir, fs))) return null;

  const skills = await detectSkillsFromDir(geminiDir, fs);

  return {
    agentType: 'gemini-cli',
    detectedPath: geminiDir,
    skills,
    mcps: [],
  };
}
