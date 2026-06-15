import type { Fs, AgentAdapter } from '../fs.js';
import { readSkillFile, dirExists } from '../detector/shared.js';

interface InstallOptions {
  slug: string;
  targetAgent: string;
}

interface InstallDeps {
  fs: Fs;
  adapters: AgentAdapter[];
  stderr: (msg: string) => void;
  stdout?: (msg: string) => void;
  exit?: (code: number) => never;
}

export async function runInstall(opts: InstallOptions, deps: InstallDeps): Promise<void> {
  const { slug, targetAgent } = opts;
  const { fs, adapters, stderr } = deps;
  const stdout = deps.stdout ?? ((msg: string) => process.stderr.write(msg + '\n'));
  const exit = deps.exit ?? ((code) => { process.exit(code); }) as (code: number) => never;

  // Detect all agents to find source content and target dir
  const inventories = await Promise.all(adapters.map((a) => a.detect(fs)));

  // Find target agent's detected path
  const targetInventory = inventories.find((inv) => inv?.agentType === targetAgent);
  if (!targetInventory) {
    stderr(`Error: target agent '${targetAgent}' is not detected on this machine.`);
    exit(1);
  }

  const targetDir = targetInventory!.detectedPath;
  if (!(await dirExists(targetDir, fs))) {
    stderr(`Error: target agent directory '${targetDir}' does not exist.`);
    exit(1);
  }

  // Find skill content in first source adapter that has it
  let content: string | null = null;
  for (const inv of inventories) {
    if (!inv || inv.agentType === targetAgent) continue;
    const found = await readSkillFile(inv.detectedPath, slug, fs);
    if (found !== null) {
      content = found;
      break;
    }
  }

  if (content === null) {
    stderr(`Error: skill '${slug}' is not installed in any detected agent.`);
    exit(1);
  }

  const destDir = `${targetDir}/skills/${slug}`;
  await fs.mkdir(destDir, { recursive: true });
  await fs.writeFile(`${destDir}/SKILL.md`, content as string);
  stdout(`✓ Installed '${slug}' to ${targetAgent} (${destDir}/SKILL.md)`);
}
