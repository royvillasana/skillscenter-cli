import { describe, it, expect, vi } from 'vitest';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Fs } from '../fs.js';
import { setToken } from '../commands/auth.js';
import { runPush } from '../commands/push.js';
import type { ScanResult } from '@skillscenter/core';

// --- Helpers ---

const AUTH_JSON_PATH = join(homedir(), '.skillscenter', 'auth.json');
const INVENTORY_PATH = join(homedir(), '.skillscenter', 'inventory.json');
const RECOMMENDATIONS_PATH = join(homedir(), '.skillscenter', 'recommendations.json');
const SKILLSCENTER_DIR = join(homedir(), '.skillscenter');

const minimalScan: ScanResult = {
  inventory: [],
  stack: { packageManager: 'pnpm', frameworks: [], services: [] },
  scannedAt: '2026-06-12T00:00:00.000Z',
};

function makeFs(
  files: Record<string, string> = {},
  opts: { mkdirFails?: boolean; writeFileFails?: string[] } = {},
): Fs & { writtenFiles: Record<string, string>; mkdirCalls: string[] } {
  const writtenFiles: Record<string, string> = {};
  const mkdirCalls: string[] = [];

  return {
    writtenFiles,
    mkdirCalls,
    async readFile(path: string): Promise<string> {
      if (path in files) return files[path]!;
      const err = Object.assign(new Error(`ENOENT: ${path}`), { code: 'ENOENT' });
      throw err;
    },
    async writeFile(path: string, data: string): Promise<void> {
      if (opts.writeFileFails?.includes(path)) throw new Error('EACCES: permission denied');
      writtenFiles[path] = data;
    },
    async readdir(): Promise<string[]> {
      return [];
    },
    async mkdir(path: string): Promise<string | undefined> {
      if (opts.mkdirFails) throw new Error('mkdir failed');
      mkdirCalls.push(path);
      return path;
    },
    async stat() {
      throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
    },
  };
}

// --- auth.setToken tests ---

describe('setToken', () => {
  it('writes { access_token } to ~/.skillscenter/auth.json', async () => {
    const fs = makeFs();
    await setToken('abc123', fs);
    expect(fs.writtenFiles[AUTH_JSON_PATH]).toBe(JSON.stringify({ access_token: 'abc123' }));
  });

  it('overwrites existing auth.json', async () => {
    const fs = makeFs({ [AUTH_JSON_PATH]: JSON.stringify({ access_token: 'old-token' }) });
    await setToken('newtoken', fs);
    expect(fs.writtenFiles[AUTH_JSON_PATH]).toBe(JSON.stringify({ access_token: 'newtoken' }));
  });

  it('creates the ~/.skillscenter directory if it does not exist', async () => {
    const fs = makeFs();
    await setToken('tok123', fs);
    expect(fs.mkdirCalls).toContain(SKILLSCENTER_DIR);
  });
});

// --- runPush tests ---

describe('runPush', () => {
  it('prints success and exits 0 on a successful push', async () => {
    const fs = makeFs({
      [INVENTORY_PATH]: JSON.stringify(minimalScan),
      [AUTH_JSON_PATH]: JSON.stringify({ access_token: 'valid-token' }),
    });
    const mockFetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ ok: true }) });
    const stdout: string[] = [];
    const stderr: string[] = [];

    const exitCode = await runPush(
      { token: undefined, dryRun: false },
      { fs, fetch: mockFetch, stdout: (s) => stdout.push(s), stderr: (s) => stderr.push(s) },
    );

    expect(exitCode).toBe(0);
    expect(stdout.join('')).toMatch(/success/i);
    expect(mockFetch).toHaveBeenCalledOnce();
  });

  it('errors when inventory file is missing', async () => {
    const fs = makeFs({
      [AUTH_JSON_PATH]: JSON.stringify({ access_token: 'valid-token' }),
    });
    const stderr: string[] = [];

    const exitCode = await runPush(
      { token: undefined, dryRun: false },
      { fs, fetch: vi.fn(), stdout: vi.fn(), stderr: (s) => stderr.push(s) },
    );

    expect(exitCode).toBe(1);
    expect(stderr.join('')).toMatch(/scan/i);
  });

  it('errors when no token is available', async () => {
    const fs = makeFs({ [INVENTORY_PATH]: JSON.stringify(minimalScan) });
    const stderr: string[] = [];

    const exitCode = await runPush(
      { token: undefined, dryRun: false },
      { fs, fetch: vi.fn(), stdout: vi.fn(), stderr: (s) => stderr.push(s) },
    );

    expect(exitCode).toBe(1);
    expect(stderr.join('')).toMatch(/set-token/i);
  });

  it('prints clear error and exits 1 on 401 response', async () => {
    const fs = makeFs({
      [INVENTORY_PATH]: JSON.stringify(minimalScan),
      [AUTH_JSON_PATH]: JSON.stringify({ access_token: 'expired-token' }),
    });
    const mockFetch = vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({ error: 'Unauthorized' }) });
    const stderr: string[] = [];

    const exitCode = await runPush(
      { token: undefined, dryRun: false },
      { fs, fetch: mockFetch, stdout: vi.fn(), stderr: (s) => stderr.push(s) },
    );

    expect(exitCode).toBe(1);
    expect(stderr.join('')).toMatch(/expired|invalid|set-token/i);
  });

  it('--token flag overrides stored token', async () => {
    const fs = makeFs({
      [INVENTORY_PATH]: JSON.stringify(minimalScan),
      [AUTH_JSON_PATH]: JSON.stringify({ access_token: 'stored-token' }),
    });
    const mockFetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ ok: true }) });

    await runPush(
      { token: 'override-token', dryRun: false },
      { fs, fetch: mockFetch, stdout: vi.fn(), stderr: vi.fn() },
    );

    const call = mockFetch.mock.calls[0];
    const [, init] = call as [string, RequestInit];
    const headers = init?.headers as Record<string, string>;
    expect(headers['Authorization']).toBe('Bearer override-token');
  });

  it('--dry-run skips the HTTP call', async () => {
    const fs = makeFs({
      [INVENTORY_PATH]: JSON.stringify(minimalScan),
      [AUTH_JSON_PATH]: JSON.stringify({ access_token: 'valid-token' }),
    });
    const mockFetch = vi.fn();
    const stdout: string[] = [];

    const exitCode = await runPush(
      { token: undefined, dryRun: true },
      { fs, fetch: mockFetch, stdout: (s) => stdout.push(s), stderr: vi.fn() },
    );

    expect(exitCode).toBe(0);
    expect(mockFetch).not.toHaveBeenCalled();
    expect(stdout.join('')).toMatch(/dry.?run|would push/i);
  });

  it('uses SKILLSCENTER_API_URL env var when set', async () => {
    const originalUrl = process.env.SKILLSCENTER_API_URL;
    process.env.SKILLSCENTER_API_URL = 'http://localhost:3000';

    const fs = makeFs({
      [INVENTORY_PATH]: JSON.stringify(minimalScan),
      [AUTH_JSON_PATH]: JSON.stringify({ access_token: 'valid-token' }),
    });
    const mockFetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ ok: true }) });

    await runPush(
      { token: undefined, dryRun: false },
      { fs, fetch: mockFetch, stdout: vi.fn(), stderr: vi.fn() },
    );

    const [url] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://localhost:3000/api/push');

    process.env.SKILLSCENTER_API_URL = originalUrl;
  });

  it('writes recommendations cache after successful push', async () => {
    const recs = [
      { skillSlug: 'find-skills', score: 2, reason: '' },
      { skillSlug: 'tdd', score: 1, reason: 'helps with testing' },
    ];
    const fs = makeFs({
      [INVENTORY_PATH]: JSON.stringify(minimalScan),
      [AUTH_JSON_PATH]: JSON.stringify({ access_token: 'valid-token' }),
    });
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, recommendations: recs }),
    });

    const exitCode = await runPush(
      { token: undefined, dryRun: false },
      { fs, fetch: mockFetch, stdout: vi.fn(), stderr: vi.fn() },
    );

    expect(exitCode).toBe(0);
    expect(RECOMMENDATIONS_PATH in fs.writtenFiles).toBe(true);
    const cache = JSON.parse(fs.writtenFiles[RECOMMENDATIONS_PATH]!);
    expect(cache.recommendations).toEqual(recs);
    expect(typeof cache.cachedAt).toBe('string');
  });

  it('writes empty recommendations cache when server returns no recommendations', async () => {
    const fs = makeFs({
      [INVENTORY_PATH]: JSON.stringify(minimalScan),
      [AUTH_JSON_PATH]: JSON.stringify({ access_token: 'valid-token' }),
    });
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    });

    await runPush(
      { token: undefined, dryRun: false },
      { fs, fetch: mockFetch, stdout: vi.fn(), stderr: vi.fn() },
    );

    const cache = JSON.parse(fs.writtenFiles[RECOMMENDATIONS_PATH]!);
    expect(cache.recommendations).toEqual([]);
  });

  it('exits 0 and warns to stderr when cache write fails', async () => {
    const fs = makeFs(
      {
        [INVENTORY_PATH]: JSON.stringify(minimalScan),
        [AUTH_JSON_PATH]: JSON.stringify({ access_token: 'valid-token' }),
      },
      { writeFileFails: [RECOMMENDATIONS_PATH] },
    );
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, recommendations: [] }),
    });
    const stderr: string[] = [];

    const exitCode = await runPush(
      { token: undefined, dryRun: false },
      { fs, fetch: mockFetch, stdout: vi.fn(), stderr: (s) => stderr.push(s) },
    );

    expect(exitCode).toBe(0);
    expect(stderr.join('')).toMatch(/warning|cache/i);
  });

  it('--dry-run does not write the recommendations cache', async () => {
    const fs = makeFs({
      [INVENTORY_PATH]: JSON.stringify(minimalScan),
      [AUTH_JSON_PATH]: JSON.stringify({ access_token: 'valid-token' }),
    });

    await runPush(
      { token: undefined, dryRun: true },
      { fs, fetch: vi.fn(), stdout: vi.fn(), stderr: vi.fn() },
    );

    expect(RECOMMENDATIONS_PATH in fs.writtenFiles).toBe(false);
  });
});
