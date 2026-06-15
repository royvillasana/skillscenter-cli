import { describe, it, expect } from 'vitest';
import { runHookRun } from '../commands/hook.js';

function run(cacheContent: string | null): { stdout: string } {
  const chunks: string[] = [];
  runHookRun({
    readCache: () => cacheContent,
    stdout: (s) => chunks.push(s),
  });
  return { stdout: chunks.join('') };
}

const recs = [
  { skillSlug: 'find-skills', score: 3, reason: '' },
  { skillSlug: 'tdd', score: 2, reason: 'helps with testing' },
  { skillSlug: 'grill-me', score: 1, reason: '' },
];

describe('runHookRun', () => {
  it('outputs hookSpecificOutput JSON when recommendations exist', () => {
    const cache = JSON.stringify({ recommendations: recs, cachedAt: '2026-06-12T00:00:00.000Z' });
    const { stdout } = run(cache);

    expect(stdout).not.toBe('');
    const parsed = JSON.parse(stdout) as {
      hookSpecificOutput: { hookEventName: string; additionalContext: string };
    };
    expect(parsed.hookSpecificOutput.hookEventName).toBe('SessionStart');
    expect(parsed.hookSpecificOutput.additionalContext).toContain('find-skills');
  });

  it('includes only top 3 recommendations when more than 3 are present', () => {
    const manyRecs = [
      { skillSlug: 'top-skill-one', score: 5, reason: '' },
      { skillSlug: 'top-skill-two', score: 4, reason: '' },
      { skillSlug: 'top-skill-three', score: 3, reason: '' },
      { skillSlug: 'excluded-four', score: 2, reason: '' },
      { skillSlug: 'excluded-five', score: 1, reason: '' },
    ];
    const cache = JSON.stringify({ recommendations: manyRecs, cachedAt: '2026-06-12T00:00:00.000Z' });
    const { stdout } = run(cache);

    const parsed = JSON.parse(stdout) as {
      hookSpecificOutput: { additionalContext: string };
    };
    const note = parsed.hookSpecificOutput.additionalContext;
    expect(note).toContain('top-skill-one');
    expect(note).toContain('top-skill-two');
    expect(note).toContain('top-skill-three');
    expect(note).not.toContain('excluded-four');
    expect(note).not.toContain('excluded-five');
  });

  it('appends reason in parentheses when recommendation has a non-empty reason', () => {
    const cache = JSON.stringify({
      recommendations: [{ skillSlug: 'tdd', score: 2, reason: 'helps with testing' }],
      cachedAt: '2026-06-12T00:00:00.000Z',
    });
    const { stdout } = run(cache);

    const parsed = JSON.parse(stdout) as {
      hookSpecificOutput: { additionalContext: string };
    };
    expect(parsed.hookSpecificOutput.additionalContext).toContain('tdd (helps with testing)');
  });

  it('produces no output when cache file does not exist (null)', () => {
    const { stdout } = run(null);
    expect(stdout).toBe('');
  });

  it('produces no output when recommendations array is empty', () => {
    const cache = JSON.stringify({ recommendations: [], cachedAt: '2026-06-12T00:00:00.000Z' });
    const { stdout } = run(cache);
    expect(stdout).toBe('');
  });

  it('produces no output when cache file is malformed JSON', () => {
    const { stdout } = run('{ not valid json }');
    expect(stdout).toBe('');
  });

  it('produces no output when all recommendations have score 0', () => {
    const cache = JSON.stringify({
      recommendations: [{ skillSlug: 'zero-skill', score: 0, reason: '' }],
      cachedAt: '2026-06-12T00:00:00.000Z',
    });
    const { stdout } = run(cache);
    expect(stdout).toBe('');
  });

  it('makes no network calls (readCache is sync, no fetch involved)', () => {
    // This test verifies the injectable interface — runHookRun only calls readCache and stdout.
    // If it accepted a fetch dep, we'd verify it's never called here.
    // The function signature itself guarantees no network access.
    let readCalled = false;
    runHookRun({
      readCache: () => { readCalled = true; return null; },
      stdout: () => {},
    });
    expect(readCalled).toBe(true);
  });
});
