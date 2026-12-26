import { isColour, normalizeColor } from './filterScore.js';
import { detailsOf } from './itemDetails.js';
import { kindsIn } from './itemKind.js';
import type { MatchableReport } from './types.js';
import { brandName, KNOWN_BRANDS } from './weightedScore.js';

/**
 * The questions of the smart search. The AI used to write them, and asked what the person had just
 * said, where the item was lost (the answer changed nothing) or gave a detail of a hidden report away
 * in the options. Here a question is asked only when its answer changes the scores: the person has not
 * told it, and the results differ in it. The options are fixed lists, the same whatever was found.
 */
export interface SearchQuestion {
  question: string;
  options: string[];
}
type Both = { ar: SearchQuestion; en: SearchQuestion };

const COLOUR: Both = {
  ar: { question: 'ما هو اللون؟', options: ['أسود', 'أبيض', 'رمادي', 'بني', 'أزرق', 'أحمر', 'ذهبي', 'فضي'] },
  en: { question: 'What colour is it?', options: ['Black', 'White', 'Grey', 'Brown', 'Blue', 'Red', 'Gold', 'Silver'] },
};
const BAG: Both = {
  ar: { question: 'ما نوع الحقيبة؟', options: ['حقيبة يد', 'حقيبة ظهر', 'حقيبة لابتوب', 'حقيبة سفر'] },
  en: { question: 'What type of bag is it?', options: ['Handbag', 'Backpack', 'Laptop bag', 'Suitcase'] },
};
const WEARER: Both = {
  ar: { question: 'هل هو رجالي أم نسائي؟', options: ['رجالي', 'نسائي'] },
  en: { question: "Is it men's or women's?", options: ["Men's", "Women's"] },
};
const brandQuestion = (ar: string[], en: string[]): Both => ({ ar: { question: 'ما هي الماركة؟', options: ar }, en: { question: 'What brand is it?', options: en } });
const PHONES = brandQuestion(['آيفون', 'سامسونج', 'شاومي', 'هواوي', 'أوبو'], ['iPhone', 'Samsung', 'Xiaomi', 'Huawei', 'Oppo']);
const COMPUTERS = brandQuestion(['HP', 'Dell', 'Lenovo', 'Apple', 'Asus', 'Acer'], ['HP', 'Dell', 'Lenovo', 'Apple', 'Asus', 'Acer']);
const GADGETS = brandQuestion(['Apple', 'سامسونج', 'هواوي', 'شاومي'], ['Apple', 'Samsung', 'Huawei', 'Xiaomi']);
const CARS = brandQuestion(['هيونداي', 'كيا', 'تويوتا', 'نيسان', 'شيفروليه', 'مرسيدس'], ['Hyundai', 'Kia', 'Toyota', 'Nissan', 'Chevrolet', 'Mercedes']);
const BRANDS: Record<string, Both> = { phone: PHONES, laptop: COMPUTERS, tablet: GADGETS, earbud: GADGETS };

const WORN = ['wallet', 'watch', 'ring', 'bracelet', 'glasses', 'shoe', 'sandal', 'jacket'];
/** Every one of them looks the same, or nobody knows it by its colour. */
const NO_COLOUR = ['documents', 'cash'];
const CARDS = ['bankcard', 'idcard', 'passport', 'licence', 'certificate', 'familybooklet', 'simcard', 'cash'];

/** At least one result tells it, and not all tell the same. */
const differ = (values: (string | null | undefined)[]) => values.some(Boolean) && new Set(values.map((v) => v || null)).size > 1;

export function searchQuestions(wanted: MatchableReport, results: MatchableReport[], asked: string[], lang: 'ar' | 'en', max: number): SearchQuestion[] {
  if (results.length < 2 || max <= 0) return [];
  const type = wanted.ai_attributes?.item_type ?? '';
  const kinds = kindsIn(type).known;
  const own = detailsOf(wanted, true);
  const public_ = results.map((r) => detailsOf(r, true));
  const out: Both[] = [];

  if (kinds.has('bag') && !own.bag && differ(public_.map((d) => d.bag))) out.push(BAG);
  if (!wanted.color && !NO_COLOUR.includes(wanted.category) && !CARDS.some((k) => kinds.has(k)) && differ(results.map((r) => knownColour(r)))) out.push(COLOUR);
  const brand = /\bcar\b/.test(type) && kinds.has('key') ? CARS : BRANDS[[...kinds].find((k) => BRANDS[k]) ?? ''];
  // An "iPhone" has said its brand.
  const saidBrand = wanted.brand || KNOWN_BRANDS.has(brandName(type));
  if (brand && !saidBrand && differ(results.map((r) => brandOf(r)))) out.push(brand);
  if (WORN.some((k) => kinds.has(k)) && !own.wearer && differ(public_.map((d) => d.wearer))) out.push(WEARER);

  // Answered with "I don't know" is answered, in whichever language it was asked.
  return out
    .filter((q) => !asked.includes(q.ar.question) && !asked.includes(q.en.question))
    .slice(0, Math.min(2, max))
    .map((q) => q[lang]);
}

const knownColour = (r: MatchableReport) => {
  const c = normalizeColor(r.color ?? r.ai_attributes?.colors?.[0]);
  return c && isColour(c) ? c : null;
};
const brandOf = (r: MatchableReport) => {
  const b = r.brand || r.ai_attributes?.brand;
  return b ? brandName(b) : null;
};
