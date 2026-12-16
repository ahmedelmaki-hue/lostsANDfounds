import { describe, expect, it } from 'vitest';
import { userSearch } from '../src/lib/userSearch.js';

/** What the database does with the answer. */
const finds = (q: string, name: string | null, phone: string | null = null) => {
  const s = userSearch(q);
  if (s.kind === 'all') return true;
  if (s.kind === 'nothing') return false;
  if (s.kind === 'phone') return Boolean(phone?.includes(s.digits) || name?.includes(s.digits));
  return name !== null && s.patterns.every((p) => new RegExp(p, 'iu').test(name));
};

describe('userSearch', () => {
  it('finds a name however its letters are written', () => {
    for (const [q, name] of [
      ['احمد', 'أحمد سالم'], ['أحمد', 'احمد سالم'], ['ساره', 'سارة'], ['سارة', 'ساره'], ['مصطفي', 'مصطفى'], ['فؤاد', 'فواد'], ['اسراء', 'إسراء'],
      ['محمد', 'مُحَمَّد'], ['مُحمّد', 'محمد'], ['محمد', 'محـــمد'], ['عبد الرحمن', 'عبدالرحمن علي'], ['عبدالرحمن', 'عبد الرحمن علي'], ['ALI', 'Ali Salem'], ['الرح', 'عبدالرحمن'],
    ]) expect(finds(q, name), `${q} / ${name}`).toBe(true);
  });

  it('takes the words in any order, and needs all of them', () => {
    expect(finds('سالم محمد', 'محمد علي سالم')).toBe(true);
    expect(finds('محمد خالد', 'محمد علي سالم')).toBe(false);
  });

  it('does not find other names', () => {
    expect(finds('سارة', 'محمد')).toBe(false);
    expect(finds('tripoli', 'محمد')).toBe(false);
    expect(finds('سارة', null)).toBe(false);
  });

  it('finds a number however it is written', () => {
    for (const q of ['0912345678', '091 234 5678', '091-234-5678', '912345678', '218912345678', '+218 91 234 5678', '00218912345678', '+2180912345678', '٠٩١٢٣٤٥٦٧٨', '\u2066+218912345678\u2069', '5678', '091']) {
      expect(finds(q, null, '218912345678'), q).toBe(true);
      expect(finds(q, null, '+218912345678'), q).toBe(true);
    }
    expect(finds('0925555555', null, '218912345678')).toBe(false);
  });

  it('what is typed never acts as an expression, and signs alone find nobody', () => {
    expect(userSearch('a.*(b|c)[d]')).toEqual({ kind: 'name', patterns: ['a', 'b', 'c', 'd'] });
    for (const q of ['%', '*', '.*', '++', '()']) expect(userSearch(q).kind, q).toBe('nothing');
    expect(userSearch('   ').kind).toBe('all');
  });
});
