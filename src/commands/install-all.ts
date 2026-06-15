import type { Fs, AgentAdapter } from '../fs.js';
import { readSkillFile, dirExists } from '../detector/shared.js';

interface InstallAllOptions {
  fromAgent: string;
  toAgent: string;
}

interface InstallAllDeps {
  fs: Fs;
  adapters: AgentAdapter[];
  stderr: (msg: string) => void;
  stdout?: (msg: string) => void;
  exit?: (code: number) => never;
}

export async function runInstallAll(opts: InstallAllOptions, deps: InstallAllDeps): Promise<void> {
  const { fromAgent, toAgent } = opts;
  const { fs, adapters, stderr } = deps;
  const exit = deps.exit ?? ((code) => { process.exit(code); }) as (code: number) => never;

  const inventories = await Promise.all(adapters.map((a) => a.detect(fs)));

  const sourceInventory = inventories.find((inv) => inv?.agentType === fromAgent);
  if (!sourceInventory) {
    stderr(`Error: source agent '${fromAgent}' is not detected on this machine.`);
    exit(1);
    return;
  }

  const targetInventory = inventories.find((inv) => inv?.agentType === toAgent);
  if (!targetInventory) {
    stderr(`Error: target agent '${toAgent}' is not detected on this machine.`);
    exit(1);
    return;
  }

  const sourceDir = sourceInventory.detectedPath;
  const targetDir = targetInventory.detectedPath;

  if (!(await dirExists(targetDir, fs))) {
    stderr(`Error: target agent directory '${targetDir}' does not exist.`);
    exit(1);
    return;
  }

  // Read skills dir from source to discover all slugs
  let slugs: string[];
  try {
    slugs = await fs.readdir(`${sourceDir}/skills`);
  } catch {
    slugs = [];
  }

  for (const slug of slugs) {
    const content = await readSkillFile(sourceDir, slug, fs);
    if (content === null) continue;

    try {
      const destDir = `${targetDir}/skills/${slug}`;
      await fs.mkdir(destDir, { recursive: true });
      await fs.writeFile(`${destDir}/SKILL.md`, content);
      stderr(`✓ copied '${slug}'`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      stderr(`✗ error '${slug}': ${msg}`);
    }
  }
}
