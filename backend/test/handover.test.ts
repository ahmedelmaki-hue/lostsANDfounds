import { describe, expect, it } from 'vitest';
import { codeMatches, generateCode, handoverRoles, hashCode, normalizeCode, roleOf } from '../src/services/handover.js';

const CLAIM = '6f1c2d3e-0000-4000-8000-000000000001';

describe('handover roles', () => {
  it('"This is mine" on a found report: the requester receives, the finder gives', () => {
    const r = handoverRoles({ requester_id: 'owner' }, { user_id: 'finder', type: 'found' });
    expect(r).toEqual({ receiver: 'owner', giver: 'finder' });
  });
  it('"I found it" on a lost report: the report owner receives, the requester gives', () => {
    const r = handoverRoles({ requester_id: 'finder' }, { user_id: 'owner', type: 'lost' });
    expect(r).toEqual({ receiver: 'owner', giver: 'finder' });
  });
  it('anyone else has no role', () => {
    expect(roleOf('stranger', { receiver: 'a', giver: 'b' })).toBeNull();
  });
});

describe('handover codes', () => {
  it('are always 6 digits', () => {
    for (let i = 0; i < 200; i++) expect(generateCode()).toMatch(/^\d{6}$/);
  });
  it('match only the right code for the right request', () => {
    const stored = hashCode(CLAIM, '482913');
    expect(codeMatches(CLAIM, '482913', stored)).toBe(true);
    expect(codeMatches(CLAIM, '482914', stored)).toBe(false);
    expect(codeMatches('other-claim', '482913', stored)).toBe(false);
  });
  it('accept typed digits, spaces, Arabic digits and the QR payload', () => {
    expect(normalizeCode('482913')).toBe('482913');
    expect(normalizeCode('482 913')).toBe('482913');
    expect(normalizeCode('٤٨٢٩١٣')).toBe('482913');
    expect(normalizeCode(`LF1:${CLAIM}:482913`)).toBe('482913');
  });
  it('reject anything that is not 6 digits', () => {
    expect(normalizeCode('48291')).toBeNull();
    expect(normalizeCode('abcdef')).toBeNull();
    expect(normalizeCode('4829134')).toBeNull();
  });
});
