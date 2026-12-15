import { describe, expect, it } from 'vitest';
import { userSearchFilter } from '../src/lib/userSearch.js';

describe('userSearchFilter', () => {
  it('looks a word up in the name only, never the city', () => {
    expect(userSearchFilter(' سارة ')).toBe('display_name.ilike.*سارة*');
    expect(userSearchFilter('tripoli')).toBe('display_name.ilike.*tripoli*');
  });

  it('finds a number however it is written', () => {
    for (const q of ['0912345678', '091 234 5678', '091-234-5678', '912345678', '218912345678', '+218 91 234 5678', '00218912345678', '+2180912345678', '٠٩١٢٣٤٥٦٧٨']) {
      expect(userSearchFilter(q), q).toMatch(/,phone\.ilike\.\*912345678\*$/);
    }
  });

  it('accepts part of a number', () => {
    expect(userSearchFilter('5678')).toContain('phone.ilike.*5678*');
    expect(userSearchFilter('091')).toContain('phone.ilike.*91*');
    expect(userSearchFilter('218')).toContain('phone.ilike.*218*');
    expect(userSearchFilter('0')).toContain('phone.ilike.*0*');
  });

  it('keeps filter syntax out of the query', () => {
    expect(userSearchFilter('a,role.eq.admin)')).toBe('display_name.ilike.*a role.eq.admin*');
    expect(userSearchFilter('%*_')).toBeNull();
    expect(userSearchFilter('+')).toBe('display_name.ilike.*+*');
  });
});
