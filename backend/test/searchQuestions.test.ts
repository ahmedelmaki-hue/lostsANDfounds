import { describe, expect, it } from 'vitest';
import { searchQuestions } from '../src/matching/searchQuestions.js';
import type { MatchableReport } from '../src/matching/types.js';

const mk = (title: string, item: string, o: { color?: string; brand?: string; category?: string } = {}) =>
  ({ id: 'x', type: 'found', title, description: '', category: o.category ?? 'other', color: o.color ?? null, brand: o.brand ?? null, event_date: '2026-12-20', ai_attributes: { item_type: item, colors: o.color ? [o.color] : [], brand: o.brand ?? null, keywords_en: [] } }) as unknown as MatchableReport;
const ask = (wanted: MatchableReport, results: MatchableReport[], asked: string[] = [], max = 3) => searchQuestions(wanted, results, asked, 'ar', max).map((q) => q.question);
const wallets = [mk('محفظة', 'wallet', { color: 'black' }), mk('محفظة نسائية', 'wallet', { color: 'red' })];

describe('questions of the smart search', () => {
  it('asks what tells the results apart', () => expect(ask(mk('محفظة', 'wallet'), wallets)).toEqual(['ما هو اللون؟', 'هل هو رجالي أم نسائي؟']));
  it('never asks what was said', () => {
    expect(ask(mk('محفظة سوداء', 'wallet', { color: 'black' }), wallets)).toEqual(['هل هو رجالي أم نسائي؟']);
    expect(ask(mk('محفظة رجالية سوداء', 'wallet', { color: 'black' }), wallets)).toEqual([]);
    const phones = [mk('ايفون', 'iPhone', { brand: 'Apple' }), mk('سامسونج', 'phone', { brand: 'Samsung' })];
    expect(ask(mk('هاتف', 'phone'), phones)).toEqual(['ما هي الماركة؟']);
    expect(ask(mk('ايفون', 'iPhone'), phones)).toEqual([]);
  });
  it('does not ask again after "I don\'t know", in either language', () => {
    expect(ask(mk('محفظة لا أعرف', 'wallet'), wallets, ['ما هو اللون؟', "Is it men's or women's?"])).toEqual([]);
  });
  it('asks nothing when the answer would change nothing', () => {
    expect(ask(mk('محفظة', 'wallet'), wallets.slice(0, 1))).toEqual([]);
    expect(ask(mk('محفظة', 'wallet'), [wallets[0], wallets[0]])).toEqual([]);
    expect(ask(mk('بطاقة', 'ID card', { category: 'documents' }), [mk('بطاقة', 'ID card', { color: 'blue' }), mk('بطاقة', 'ID card', { color: 'white' })])).toEqual([]);
    expect(ask(mk('كارطة', 'bank card', { category: 'wallet' }), [mk('كرت', 'bank card', { color: 'blue' }), mk('كرت', 'bank card', { color: 'black' })])).toEqual([]);
  });
  it('asks at most two, and no more than are left', () => {
    const bags = [mk('شنطة يد نسائية', 'handbag', { color: 'red' }), mk('شنطة ظهر', 'backpack', { color: 'black' })];
    expect(ask(mk('شنطة', 'bag'), bags)).toEqual(['ما نوع الحقيبة؟', 'ما هو اللون؟']);
    expect(ask(mk('شنطة', 'bag'), bags, [], 1)).toHaveLength(1);
    expect(ask(mk('شنطة', 'bag'), bags, [], 0)).toEqual([]);
  });
  it('the options never depend on what was found', () => {
    const options = (colour: string) => searchQuestions(mk('محفظة', 'wallet'), [mk('محفظة', 'wallet', { color: colour }), mk('محفظة', 'wallet')], [], 'ar', 3)[0].options;
    expect(options('purple')).toEqual(options('black'));
  });
});
