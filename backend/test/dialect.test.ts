import { describe, expect, it } from 'vitest';
import { searchTerms } from '../src/lib/dialect.js';

describe('keyword search in Libyan Arabic', () => {
  it('a Libyan word also searches the standard word, and back', () => {
    expect(searchTerms('بزطام')).toEqual(expect.arrayContaining(['بزطام', 'محفظة', 'wallet']));
    expect(searchTerms('محفظة')).toEqual(expect.arrayContaining(['بزطام', 'بورتفوي']));
    expect(searchTerms('سبادري')).toContain('حذاء');
    expect(searchTerms('سبيدرو')).toEqual(expect.arrayContaining(['حذاء', 'sneakers']));
    expect(searchTerms('دزدان')).toContain('محفظة');
    expect(searchTerms('دازداني')).toContain('محفظة');
    expect(searchTerms('محفظة')).toEqual(expect.arrayContaining(['دزدان', 'دازدان']));
    expect(searchTerms('قطوس')).toContain('قطة');
  });
  it('words with "my", "the" or another alef or ta marbuta still find their group', () => {
    expect(searchTerms('بزطامي')).toContain('محفظة');
    expect(searchTerms('النضارة')).toContain('نظارة');
    expect(searchTerms('آيفون')).toContain('ايفون');
    expect(searchTerms('محفظه بنية')).toContain('بزطام');
  });
  it('keeps what was typed, adds nothing to unknown words, and stays short', () => {
    expect(searchTerms('Ltt 4G')).toEqual(['Ltt 4G']);
    expect(searchTerms('شبشب')).not.toContain('حذاء'); // slippers are not sneakers
    expect(searchTerms('محفظة سامسونج ذهب').length).toBeLessThanOrEqual(12);
  });
});
