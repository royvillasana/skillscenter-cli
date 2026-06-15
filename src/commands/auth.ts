import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Fs } from '../fs.js';

const SKILLSCENTER_DIR = join(homedir(), '.skillscenter');
const AUTH_JSON_PATH = join(SKILLSCENTER_DIR, 'auth.json');

export async function setToken(token: string, fs: Fs): Promise<void> {
  await fs.mkdir(SKILLSCENTER_DIR, { recursive: true });
  await fs.writeFile(AUTH_JSON_PATH, JSON.stringify({ access_token: token }));
}
