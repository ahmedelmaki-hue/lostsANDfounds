import { beforeEach, describe, expect, it, vi } from 'vitest';

// The stand-in database; `noArabicColumn` makes it answer like a project without migration 0023.
const state = { noArabicColumn: false };
vi.mock('../src/lib/supabase.js', async () => {
  const fake = (await import('./helpers/fakeDb.js')).supabaseMock;
  return {
    ...fake,
    db: () => {
      const real = fake.db();
      return {
        ...real,
        from: (name: string) => {
          const q = real.from(name);
          if (name !== 'duplicate_candidates') return q;
          const insert = q.insert;
          q.insert = (v: any) =>
            state.noArabicColumn && 'ai_reason_ar' in v
              ? { then: (ok: any) => Promise.resolve({ data: null, error: { code: 'PGRST204', message: "Could not find the 'ai_reason_ar' column" } }).then(ok) }
              : insert(v);
          return q;
        },
      };
    },
  };
});
vi.mock('../src/ai/claude.js', () => ({ aiEnabled: () => true }));
vi.mock('../src/ai/duplicate.js', () => ({
  confirmDuplicate: async () => ({ is_duplicate: true, confidence: 0.8, reason: 'Both describe a black LTT 4G modem.', reason_ar: 'البلاغان يصفان مودم LTT 4G أسود.' }),
}));
vi.mock('../src/services/notify.js', () => ({ notify: async () => {} }));

const { tables } = await import('./helpers/fakeDb.js');
const { findDuplicates } = await import('../src/services/duplicates.js');

const modem = (id: string, user_id: string, brand: string | null, created_at: string) => ({
  id,
  user_id,
  type: 'lost',
  title: 'Ltt 4G',
  description: '',
  category: 'electronics',
  color: 'black',
  brand,
  event_date: '2026-12-20',
  lat: 32.8705,
  lng: 13.2071,
  status: 'approved',
  photos: [],
  created_at,
  ai_attributes: {
    item_type: '4G modem',
    item_type_ar: 'مودم 4G',
    category: 'electronics',
    colors: ['black'],
    brand,
    model: null,
    material: null,
    size: null,
    distinguishing_marks: [],
    distinguishing_marks_ar: [],
  },
});

beforeEach(() => {
  for (const t of Object.values(tables)) t.length = 0;
  state.noArabicColumn = false;
  tables.reports.push(modem('ali', 'u-ali', 'Huawei', '2026-12-20T10:00:00Z'), modem('sara', 'u-sara', null, '2026-12-21T10:00:00Z'));
});

describe("the AI's opinion on a possible duplicate", () => {
  it('is kept in English and in Arabic, for the language of the dashboard', async () => {
    expect(await findDuplicates('sara')).toBe(1);
    expect(tables.duplicate_candidates).toMatchObject([
      { report_id: 'sara', other_report_id: 'ali', ai_confidence: 0.8, ai_reason: 'Both describe a black LTT 4G modem.', ai_reason_ar: 'البلاغان يصفان مودم LTT 4G أسود.' },
    ]);
  });

  it('before the Arabic column exists (migration 0023), the pair is still kept, with the English sentence', async () => {
    state.noArabicColumn = true;
    expect(await findDuplicates('sara')).toBe(1);
    expect(tables.duplicate_candidates).toHaveLength(1);
    expect(tables.duplicate_candidates[0]).toMatchObject({ ai_reason: 'Both describe a black LTT 4G modem.' });
    expect(tables.duplicate_candidates[0].ai_reason_ar).toBeUndefined();
  });
});
