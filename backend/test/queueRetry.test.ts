import { describe, expect, it } from 'vitest';
import { retryable } from '../src/matching/queue.js';

describe('retrying a failed analysis', () => {
  it('retries outages and timeouts, not refusals', () => {
    expect(retryable('Connection error.')).toBe(true);
    expect(retryable('AI output was truncated (max_tokens reached)')).toBe(true);
    expect(retryable(null)).toBe(true);
    expect(retryable('Model declined the request (unknown)')).toBe(false);
  });
});
