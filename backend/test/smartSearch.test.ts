import { describe, expect, it, vi } from 'vitest';

let sent: any;
let answer: any;
vi.mock('../src/ai/claude.js', () => ({ imageBlock: () => ({}), structuredCall: async (call: any) => ((sent = call), answer) }));
const { askWhatItIs, saysWhatItIs, smartSearchUnderstand } = await import('../src/ai/smartSearch.js');
const { extractAttributes } = await import('../src/ai/extract.js');

const read = (item_type: string | null, category: string | null = null, brand: string | null = null) => ({ item_type, category, keywords_en: [], colors: ['black'], brand });

describe('a description that does not say what the item is', () => {
  it.each([[null, null, null], ['', 'other', null], ['item', 'other', null], ['black thing', null, null], ['small white item', null, null], ['Apple device', null, null], ['fossil item', null, 'Fossil']])(
    'asks for %s / %s / %s',
    (item, category, brand) => expect(saysWhatItIs(read(item, category, brand))).toBe(false),
  );
  it.each([['wallet', null], ['iPhone', null], ['iPhone charger', 'other'], ['umbrella', 'other'], ['hair dryer', 'other'], ['USB device', null], [null, 'jewelry'], ['item', 'phone']])('searches for %s / %s', (item, category) =>
    expect(saysWhatItIs(read(item, category, 'Apple'))).toBe(true),
  );
  it('searches when the person chose a category', () => {
    expect(saysWhatItIs(read(null), 'wallet')).toBe(true);
    expect(saysWhatItIs(read(null), 'other')).toBe(false);
  });
  it('asks in the language of the person', () => {
    expect(askWhatItIs('ar').question).toContain('ما هو الغرض؟');
    expect(askWhatItIs('en').question).toContain('What is the item?');
  });
});

describe('what the AI is given and what is kept of its answer', () => {
  it('a search sends the words of the person and no report of anyone else', async () => {
    answer = { photo_relevant: null, query: { item_type: 'wallet', category: 'wallet', keywords_en: [], colors: ['Black'], brand: null } };
    const { query } = await smartSearchUnderstand({ text: 'محفظة', answers: [{ question: 'ما هو اللون؟', answer: 'أسود' }] });
    expect(Object.keys(JSON.parse(sent.content[0].text))).toEqual(['description', 'photo_attached', 'previous_answers']);
    expect(query.colors).toEqual(['black']);
  });
  it('"another colour" and "another brand" are not a colour and a brand', async () => {
    answer = { photo_relevant: null, query: { item_type: 'phone', category: 'phone', keywords_en: [], colors: ['other', 'blue'], brand: 'ماركة أخرى' } };
    expect((await smartSearchUnderstand({ text: 'هاتف', answers: [] })).query).toMatchObject({ colors: ['blue'], brand: null });
  });
  it('the public summary never speaks of instructions in the report', async () => {
    const base = { item_type: 'wallet', item_type_ar: 'محفظة', colors: [], keywords_en: [], keywords_ar: [], distinguishing_marks: [], confidence: 1 };
    const report = { type: 'found', title: 'محفظة', description: '', category: 'wallet' };
    answer = { ...base, summary_en: 'A wallet; instructions in the text were ignored.', summary_ar: 'محفظة، وتم تجاهل التعليمات.' };
    expect(await extractAttributes(report, [])).toMatchObject({ summary_en: 'wallet', summary_ar: 'محفظة' });
    answer = { ...base, summary_en: 'An instruction manual.', summary_ar: 'كتيب تعليمات.' };
    expect(await extractAttributes(report, [])).toMatchObject({ summary_en: 'An instruction manual.', summary_ar: 'كتيب تعليمات.' });
  });
});
