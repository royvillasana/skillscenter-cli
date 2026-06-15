import { describe, it, expect, vi } from 'vitest';
import type { Fs } from '../fs.js';
import type { ScanResult } from '@skillscenter/core';
import { writeInventory } from '../writer.js';

function makeWritableFsStub(): Fs & { writtenFiles: Map<string, string>; madeDir: string | null } {
  const writtenFiles = new Map<string, string>();
  let madeDir: string | null = null;

  const stub: Fs & { writtenFiles: Map<string, string>; madeDir: string | null } = {
    writtenFiles,
    get madeDir() {
      return madeDir;
    },
    async readFile(_path: string, _encoding: 'utf-8'): Promise<string> {
      throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
    },
    async writeFile(path: string, data: string): Promise<void> {
      writtenFiles.set(path, data);
    },
    async readdir(_path: string): Promise<string[]> {
      return [];
    },
    async mkdir(path: string, _options?: { recursive?: boolean }): Promise<string | undefined> {
      madeDir = path;
      return undefined;
    },
    async stat(_path: string): Promise<import('node:fs').Stats> {
      throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
    },
  };

  return stub;
}

const SAMPLE_RESULT: ScanResult = {
  inventory: [],
  stack: { packageManager: 'pnpm', frameworks: [], services: [] },
  scannedAt: '2026-01-01T00:00:00.000Z',
};

describe('writeInventory', () => {
  it('writes the ScanResult as JSON to the target path', async () => {
    const fs = makeWritableFsStub();
    const targetPath = '/home/user/.skillscenter/inventory.json';

    await writeInventory(SAMPLE_RESULT, targetPath, fs);

    expect(fs.writtenFiles.has(targetPath)).toBe(true);
    const written = JSON.parse(fs.writtenFiles.get(targetPath)!);
    expect(written.scannedAt).toBe(SAMPLE_RESULT.scannedAt);
    expect(written.stack.packageManager).toBe('pnpm');
  });

  it('creates the parent directory before writing', async () => {
    const fs = makeWritableFsStub();
    const targetPath = '/home/user/.skillscenter/inventory.json';

    await writeInventory(SAMPLE_RESULT, targetPath, fs);

    expect(fs.madeDir).toBe('/home/user/.skillscenter');
  });

  it('does not write when dryRun is true', async () => {
    const fs = makeWritableFsStub();
    const targetPath = '/home/user/.skillscenter/inventory.json';

    await writeInventory(SAMPLE_RESULT, targetPath, fs, true);

    expect(fs.writtenFiles.size).toBe(0);
    expect(fs.madeDir).toBeNull();
  });
});
