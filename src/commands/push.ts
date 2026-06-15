import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Fs } from '../fs.js';
import type { ScanResult } from '@skillscenter/core';

const SKILLSCENTER_DIR = join(homedir(), '.skillscenter');
const INVENTORY_PATH = join(SKILLSCENTER_DIR, 'inventory.json');
const AUTH_JSON_PATH = join(SKILLSCENTER_DIR, 'auth.json');
const RECOMMENDATIONS_PATH = join(SKILLSCENTER_DIR, 'recommendations.json');

export interface PushOptions {
  token?: string;
  dryRun: boolean;
}

export interface PushDeps {
  fs: Fs;
  fetch: typeof globalThis.fetch;
  stdout: (msg: string) => void;
  stderr: (msg: string) => void;
}

export async function runPush(options: PushOptions, deps: PushDeps): Promise<number> {
  const { fs, fetch, stdout, stderr } = deps;

  // Read inventory
  let inventory: ScanResult;
  try {
    const raw = await fs.readFile(INVENTORY_PATH, 'utf-8');
    inventory = JSON.parse(raw) as ScanResult;
  } catch {
    stderr('Error: No inventory found. Run `skillscenter scan` first.\n');
    return 1;
  }

  // Resolve token
  let token = options.token;
  if (!token) {
    try {
      const raw = await fs.readFile(AUTH_JSON_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as { access_token?: string };
      token = parsed.access_token;
    } catch {
      // auth.json missing
    }
  }

  if (!token) {
    stderr(
      'Error: No access token found. Run `skillscenter auth set-token <token>` first.\n',
    );
    return 1;
  }

  // Dry run
  if (options.dryRun) {
    const agentCount = inventory.inventory.length;
    const skillCount = inventory.inventory.reduce((n, a) => n + a.skills.length, 0);
    stdout(
      `[dry-run] Would push ${agentCount} agent(s) with ${skillCount} skill(s) — no HTTP request made.\n`,
    );
    return 0;
  }

  // POST to push endpoint
  const baseUrl =
    (process.env.SKILLSCENTER_API_URL ?? 'https://skillscenter.dev').replace(/\/$/, '');
  const url = `${baseUrl}/api/push`;

  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(inventory),
    });
  } catch (err) {
    stderr(`Error: Network request failed — ${err instanceof Error ? err.message : String(err)}\n`);
    return 1;
  }

  if (res.status === 401) {
    stderr(
      'Token expired or invalid. Run `skillscenter auth set-token` with a fresh token.\n',
    );
    return 1;
  }

  if (!res.ok) {
    stderr(`Error: Push failed with status ${res.status}\n`);
    return 1;
  }

  // Parse response and persist recommendations cache
  let recommendations: Array<{ skillSlug: string; score: number; reason: string }> = [];
  try {
    const body = (await res.json()) as { ok: boolean; recommendations?: typeof recommendations };
    recommendations = body.recommendations ?? [];
  } catch {
    // ignore JSON parse errors — cache will be empty
  }

  try {
    await fs.writeFile(
      RECOMMENDATIONS_PATH,
      JSON.stringify({ recommendations, cachedAt: new Date().toISOString() }),
    );
  } catch (err) {
    stderr(
      `Warning: Could not write recommendations cache — ${err instanceof Error ? err.message : String(err)}\n`,
    );
  }

  stdout('Inventory pushed successfully.\n');
  return 0;
}
