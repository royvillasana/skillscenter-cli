import fs from 'node:fs/promises';
import type { Stats } from 'node:fs';
import type { AgentInventory } from '@skillscenter/core';

export interface Fs {
  readFile(path: string, encoding: 'utf-8'): Promise<string>;
  writeFile(path: string, data: string): Promise<void>;
  readdir(path: string): Promise<string[]>;
  mkdir(path: string, options?: { recursive?: boolean }): Promise<string | undefined>;
  stat(path: string): Promise<Stats>;
}

export interface AgentAdapter {
  detect(fs: Fs): Promise<AgentInventory | null>;
}

export const nodeFsAdapter: Fs = {
  readFile: (path, encoding) => fs.readFile(path, encoding),
  writeFile: (path, data) => fs.writeFile(path, data),
  readdir: (path) => fs.readdir(path),
  mkdir: (path, options) => fs.mkdir(path, options),
  stat: (path) => fs.stat(path),
};
