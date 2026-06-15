import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Fs } from '../fs.js';

const RECOMMENDATIONS_PATH = join(homedir(), '.skillscenter', 'recommendations.json');

// --- Hook runner ---

export interface HookRunDeps {
  readCache: () => string | null;
  stdout: (msg: string) => void;
}

interface RecommendationCacheEntry {
  skillSlug: string;
  score: number;
  reason: string;
}

export function runHookRun(deps: HookRunDeps): void {
  const { readCache, stdout } = deps;

  const raw = readCache();
  if (!raw) return;

  let cache: { recommendations?: RecommendationCacheEntry[] };
  try {
    cache = JSON.parse(raw) as typeof cache;
  } catch {
    return;
  }

  const recs = (cache.recommendations ?? [])
    .filter((r) => r.score > 0)
    .slice(0, 3);

  if (recs.length === 0) return;

  const slugList = recs
    .map((r) => (r.reason ? `${r.skillSlug} (${r.reason})` : r.skillSlug))
    .join(', ');

  const note =
    `SkillsCenter: you may be missing skills relevant to this project: ${slugList}. ` +
    `Run \`npx skills add <owner>/<repo>\` to install. See https://skillscenter.dev for details.`;

  stdout(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'SessionStart',
        additionalContext: note,
      },
    }),
  );
}

export { RECOMMENDATIONS_PATH };

const SKILLSCENTER_COMMAND = 'skillscenter hook run';

interface HookEntry {
  matcher: string;
  hooks: Array<{ type: string; command: string }>;
}

interface ClaudeSettings {
  hooks?: {
    SessionStart?: HookEntry[];
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

const SKILLSCENTER_HOOK_ENTRY: HookEntry = {
  matcher: 'startup',
  hooks: [{ type: 'command', command: SKILLSCENTER_COMMAND }],
};

async function readSettings(settingsPath: string, fs: Fs): Promise<ClaudeSettings> {
  try {
    const raw = await fs.readFile(settingsPath, 'utf-8');
    return JSON.parse(raw) as ClaudeSettings;
  } catch {
    return {};
  }
}

async function writeSettings(settingsPath: string, settings: ClaudeSettings, fs: Fs): Promise<void> {
  await fs.writeFile(settingsPath, JSON.stringify(settings, null, 2));
}

function isSkillsCenterEntry(entry: HookEntry): boolean {
  return entry.hooks?.some((h) => h.command.includes('skillscenter')) ?? false;
}

export async function installHook(settingsPath: string, fs: Fs): Promise<void> {
  const settings = await readSettings(settingsPath, fs);

  if (!settings.hooks) {
    settings.hooks = {};
  }
  if (!settings.hooks.SessionStart) {
    settings.hooks.SessionStart = [];
  }

  const alreadyInstalled = settings.hooks.SessionStart.some(isSkillsCenterEntry);
  if (!alreadyInstalled) {
    settings.hooks.SessionStart.push(SKILLSCENTER_HOOK_ENTRY);
  }

  await writeSettings(settingsPath, settings, fs);
}

export async function uninstallHook(settingsPath: string, fs: Fs): Promise<void> {
  const settings = await readSettings(settingsPath, fs);

  if (!settings.hooks?.SessionStart) {
    return;
  }

  settings.hooks.SessionStart = settings.hooks.SessionStart.filter(
    (entry) => !isSkillsCenterEntry(entry),
  );

  await writeSettings(settingsPath, settings, fs);
}

export async function hookStatus(settingsPath: string, fs: Fs): Promise<boolean> {
  const settings = await readSettings(settingsPath, fs);
  return (settings.hooks?.SessionStart ?? []).some(isSkillsCenterEntry);
}

interface HookForAgentDeps {
  claudeSettingsPath: string;
  geminiSettingsPath: string;
  stderr: (msg: string) => void;
}

interface GeminiSettings {
  hooks?: {
    sessionStart?: Array<{ command: string }>;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

async function installGeminiHook(settingsPath: string, fs: Fs): Promise<void> {
  let settings: GeminiSettings = {};
  try {
    const raw = await fs.readFile(settingsPath, 'utf-8');
    settings = JSON.parse(raw) as GeminiSettings;
  } catch {
    // file does not exist — start fresh
  }

  if (!settings.hooks) {
    settings.hooks = {};
  }
  if (!settings.hooks.sessionStart) {
    settings.hooks.sessionStart = [];
  }

  const alreadyInstalled = settings.hooks.sessionStart.some((h) =>
    h.command.includes('skillscenter'),
  );
  if (!alreadyInstalled) {
    settings.hooks.sessionStart.push({ command: SKILLSCENTER_COMMAND });
  }

  await fs.writeFile(settingsPath, JSON.stringify(settings, null, 2));
}

export async function installHookForAgent(
  agent: string,
  fs: Fs,
  deps: HookForAgentDeps,
): Promise<void> {
  const { claudeSettingsPath, geminiSettingsPath, stderr } = deps;

  switch (agent) {
    case 'claude-code':
      await installHook(claudeSettingsPath, fs);
      break;
    case 'gemini-cli':
      await installGeminiHook(geminiSettingsPath, fs);
      break;
    case 'cursor':
      stderr(
        'Warning: Cursor has known sessionStart hook bugs — hook installation is not supported. See https://skillscenter.dev/docs/hooks for details.\n',
      );
      break;
    case 'codex-cli':
      stderr(
        'Warning: Codex CLI does not expose a hook API — hook installation is not supported. See https://skillscenter.dev/docs/hooks for details.\n',
      );
      break;
    default:
      await installHook(claudeSettingsPath, fs);
  }
}
