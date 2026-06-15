import { detectStack } from '@skillscenter/core';
import type { ScanResult } from '@skillscenter/core';
import type { AgentInventory } from '@skillscenter/core';
import type { Fs, AgentAdapter } from '../fs.js';
import { detectClaudeCodeAgent } from '../detector/claude-code.js';
import { detectGeminiCliAgent } from '../detector/gemini-cli.js';
import { detectCopilotCliAgent } from '../detector/copilot-cli.js';
import { detectOpenCodeAgent } from '../detector/opencode.js';
import { detectCursorAgent } from '../detector/cursor.js';
import { detectCodexCliAgent } from '../detector/codex-cli.js';
import { writeInventory } from '../writer.js';
import { homedir } from 'node:os';
import { join } from 'node:path';

interface ScanOptions {
  dryRun: boolean;
  quiet: boolean;
}

interface ScanDeps {
  projectFiles: Record<string, string>;
  fs: Fs;
  adapters: AgentAdapter[];
}

export const ADAPTERS: AgentAdapter[] = [
  { detect: (fs) => detectClaudeCodeAgent(join(homedir(), '.claude'), fs) },
  { detect: (fs) => detectGeminiCliAgent(fs) },
  { detect: (fs) => detectCopilotCliAgent(fs) },
  { detect: (fs) => detectOpenCodeAgent(fs) },
  { detect: (fs) => detectCursorAgent(fs) },
  { detect: (fs) => detectCodexCliAgent(fs) },
];

export async function runScan(options: ScanOptions, deps: ScanDeps): Promise<ScanResult> {
  const { dryRun, quiet } = options;
  const { projectFiles, fs, adapters } = deps;

  const inventoryResults = await Promise.all(adapters.map((a) => a.detect(fs)));
  const inventory = inventoryResults.filter((r): r is AgentInventory => r !== null);

  const stack = detectStack(projectFiles);

  const result: ScanResult = {
    inventory,
    stack,
    scannedAt: new Date().toISOString(),
  };

  const inventoryPath = join(homedir(), '.skillscenter', 'inventory.json');
  await writeInventory(result, inventoryPath, fs, dryRun);

  if (!quiet) {
    const skillCount = inventory.reduce((sum: number, inv: AgentInventory) => sum + inv.skills.length, 0);
    const mcpCount = inventory.reduce((sum: number, inv: AgentInventory) => sum + inv.mcps.length, 0);
    process.stderr.write(
      `SkillsCenter scan complete\n` +
        `  Skills: ${skillCount}\n` +
        `  MCPs:   ${mcpCount}\n` +
        `  Stack:  ${stack.packageManager}\n`,
    );
  }

  return result;
}
