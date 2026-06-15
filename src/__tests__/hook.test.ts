import { describe, it, expect } from 'vitest';
import type { Fs } from '../fs.js';
import { installHook, uninstallHook, hookStatus, installHookForAgent } from '../commands/hook.js';

const SETTINGS_PATH = '/home/user/.claude/settings.json';

function makeFs(initialFiles: Record<string, string>): Fs & { files: Map<string, string> } {
  const files = new Map<string, string>(Object.entries(initialFiles));

  return {
    files,
    async readFile(path: string, _encoding: 'utf-8'): Promise<string> {
      const content = files.get(path);
      if (content === undefined) {
        throw Object.assign(new Error(`ENOENT: ${path}`), { code: 'ENOENT' });
      }
      return content;
    },
    async writeFile(path: string, data: string): Promise<void> {
      files.set(path, data);
    },
    async readdir(_path: string): Promise<string[]> {
      return [];
    },
    async mkdir(_path: string, _options?: { recursive?: boolean }): Promise<string | undefined> {
      return undefined;
    },
    async stat(path: string): Promise<import('node:fs').Stats> {
      if (!files.has(path)) {
        throw Object.assign(new Error(`ENOENT: ${path}`), { code: 'ENOENT' });
      }
      return { isDirectory: () => false, isFile: () => true } as unknown as import('node:fs').Stats;
    },
  };
}

const SKILLSCENTER_HOOK = {
  matcher: 'startup',
  hooks: [{ type: 'command', command: 'skillscenter hook run' }],
};

describe('installHook', () => {
  it('adds the SkillsCenter SessionStart hook on clean install', async () => {
    const fs = makeFs({ [SETTINGS_PATH]: JSON.stringify({}) });

    await installHook(SETTINGS_PATH, fs);

    const written = JSON.parse(fs.files.get(SETTINGS_PATH)!);
    expect(written.hooks?.SessionStart).toBeDefined();
    expect(written.hooks.SessionStart).toHaveLength(1);
    expect(written.hooks.SessionStart[0].hooks[0].command).toBe('skillscenter hook run');
  });

  it('is idempotent — does not add a duplicate entry', async () => {
    const initial = JSON.stringify({ hooks: { SessionStart: [SKILLSCENTER_HOOK] } });
    const fs = makeFs({ [SETTINGS_PATH]: initial });

    await installHook(SETTINGS_PATH, fs);

    const written = JSON.parse(fs.files.get(SETTINGS_PATH)!);
    const entries = written.hooks.SessionStart.filter(
      (e: { hooks: Array<{ command: string }> }) =>
        e.hooks?.some((h) => h.command === 'skillscenter hook run'),
    );
    expect(entries).toHaveLength(1);
  });

  it('appends to existing SessionStart entries without removing them', async () => {
    const otherHook = { matcher: 'startup', hooks: [{ type: 'command', command: 'echo hello' }] };
    const initial = JSON.stringify({ hooks: { SessionStart: [otherHook] } });
    const fs = makeFs({ [SETTINGS_PATH]: initial });

    await installHook(SETTINGS_PATH, fs);

    const written = JSON.parse(fs.files.get(SETTINGS_PATH)!);
    expect(written.hooks.SessionStart).toHaveLength(2);
    expect(written.hooks.SessionStart[0].hooks[0].command).toBe('echo hello');
    expect(written.hooks.SessionStart[1].hooks[0].command).toBe('skillscenter hook run');
  });

  it('creates settings.json if it does not exist', async () => {
    const fs = makeFs({});

    await installHook(SETTINGS_PATH, fs);

    expect(fs.files.has(SETTINGS_PATH)).toBe(true);
    const written = JSON.parse(fs.files.get(SETTINGS_PATH)!);
    expect(written.hooks?.SessionStart).toHaveLength(1);
  });
});

describe('uninstallHook', () => {
  it('removes the SkillsCenter entry from settings.json', async () => {
    const initial = JSON.stringify({ hooks: { SessionStart: [SKILLSCENTER_HOOK] } });
    const fs = makeFs({ [SETTINGS_PATH]: initial });

    await uninstallHook(SETTINGS_PATH, fs);

    const written = JSON.parse(fs.files.get(SETTINGS_PATH)!);
    expect(written.hooks.SessionStart).toHaveLength(0);
  });

  it('exits without error when hook is not installed', async () => {
    const fs = makeFs({ [SETTINGS_PATH]: JSON.stringify({}) });

    await expect(uninstallHook(SETTINGS_PATH, fs)).resolves.not.toThrow();
  });

  it('preserves other hook entries when removing the SkillsCenter entry', async () => {
    const otherHook = { matcher: 'startup', hooks: [{ type: 'command', command: 'echo hello' }] };
    const initial = JSON.stringify({ hooks: { SessionStart: [otherHook, SKILLSCENTER_HOOK] } });
    const fs = makeFs({ [SETTINGS_PATH]: initial });

    await uninstallHook(SETTINGS_PATH, fs);

    const written = JSON.parse(fs.files.get(SETTINGS_PATH)!);
    expect(written.hooks.SessionStart).toHaveLength(1);
    expect(written.hooks.SessionStart[0].hooks[0].command).toBe('echo hello');
  });
});

describe('hookStatus', () => {
  it('returns true when the SkillsCenter hook is installed', async () => {
    const initial = JSON.stringify({ hooks: { SessionStart: [SKILLSCENTER_HOOK] } });
    const fs = makeFs({ [SETTINGS_PATH]: initial });

    const installed = await hookStatus(SETTINGS_PATH, fs);

    expect(installed).toBe(true);
  });

  it('returns false when the SkillsCenter hook is not installed', async () => {
    const fs = makeFs({ [SETTINGS_PATH]: JSON.stringify({}) });

    const installed = await hookStatus(SETTINGS_PATH, fs);

    expect(installed).toBe(false);
  });
});

const GEMINI_SETTINGS_PATH = '/home/user/.gemini/settings.json';

describe('installHookForAgent', () => {
  it('writes hook to gemini settings file when agent is gemini-cli', async () => {
    const stderrMessages: string[] = [];
    const fs = makeFs({ [GEMINI_SETTINGS_PATH]: JSON.stringify({}) });

    await installHookForAgent('gemini-cli', fs, {
      claudeSettingsPath: SETTINGS_PATH,
      geminiSettingsPath: GEMINI_SETTINGS_PATH,
      stderr: (msg) => stderrMessages.push(msg),
    });

    expect(fs.files.has(GEMINI_SETTINGS_PATH)).toBe(true);
    const written = JSON.parse(fs.files.get(GEMINI_SETTINGS_PATH)!);
    expect(written.hooks).toBeDefined();
    expect(fs.files.has(SETTINGS_PATH)).toBe(false);
  });

  it('prints warning and writes nothing when agent is cursor', async () => {
    const stderrMessages: string[] = [];
    const fs = makeFs({});

    await installHookForAgent('cursor', fs, {
      claudeSettingsPath: SETTINGS_PATH,
      geminiSettingsPath: GEMINI_SETTINGS_PATH,
      stderr: (msg) => stderrMessages.push(msg),
    });

    expect(fs.files.size).toBe(0);
    expect(stderrMessages.join(' ')).toMatch(/cursor/i);
  });

  it('prints warning and writes nothing when agent is codex-cli', async () => {
    const stderrMessages: string[] = [];
    const fs = makeFs({});

    await installHookForAgent('codex-cli', fs, {
      claudeSettingsPath: SETTINGS_PATH,
      geminiSettingsPath: GEMINI_SETTINGS_PATH,
      stderr: (msg) => stderrMessages.push(msg),
    });

    expect(fs.files.size).toBe(0);
    expect(stderrMessages.join(' ')).toMatch(/codex/i);
  });

  it('targets Claude Code settings when agent is claude-code', async () => {
    const stderrMessages: string[] = [];
    const fs = makeFs({ [SETTINGS_PATH]: JSON.stringify({}) });

    await installHookForAgent('claude-code', fs, {
      claudeSettingsPath: SETTINGS_PATH,
      geminiSettingsPath: GEMINI_SETTINGS_PATH,
      stderr: (msg) => stderrMessages.push(msg),
    });

    const written = JSON.parse(fs.files.get(SETTINGS_PATH)!);
    expect(written.hooks?.SessionStart).toBeDefined();
    expect(written.hooks.SessionStart[0].hooks[0].command).toBe('skillscenter hook run');
  });
});
