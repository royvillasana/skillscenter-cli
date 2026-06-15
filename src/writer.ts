import type { ScanResult } from '@skillscenter/core';
import type { Fs } from './fs.js';
import { dirname } from 'node:path';

export async function writeInventory(
  result: ScanResult,
  targetPath: string,
  fs: Fs,
  dryRun = false,
): Promise<void> {
  if (dryRun) {
    return;
  }

  const dir = dirname(targetPath);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(targetPath, JSON.stringify(result, null, 2));
}
