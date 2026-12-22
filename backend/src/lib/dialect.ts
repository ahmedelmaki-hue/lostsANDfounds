/**
 * Keyword search in Libyan Arabic: a report titled "محفظة جلد" should come up for "دزدان", and one titled
 * "دزداني" for "محفظة". Each group holds words that mean the same thing (Libyan, standard Arabic, English);
 * a searched word that is one of them, or starts with one ("دزداني", "نضارتي"), brings the whole group.
 * The matching itself does not need this: the AI reads every report into the same English words.
 */
const GROUPS: string[][] = [
  ['محفظة', 'محفظه', 'دزدان', 'دازدان', 'جزدان', 'بزطام', 'بورتفوي', 'wallet'],
  ['حقيبة', 'حقيبه', 'شنطة', 'شنطه', 'شكارة', 'شكاره', 'bag'],
  ['هاتف', 'تلفون', 'تليفون', 'نقال', 'موبايل', 'جوال', 'phone'],
  ['مفتاح', 'مفاتيح', 'سويتش', 'key'],
  ['نظارة', 'نظاره', 'نضارة', 'نضاره', 'نظارات', 'glasses'],
  ['جاكيت', 'جاكيتة', 'جاكيته', 'معطف', 'jacket'],
  ['حذاء', 'سبيدرو', 'سبيدروات', 'سبادري', 'جزمة', 'shoes', 'sneakers'],
  ['شبشب', 'صندل', 'slippers', 'sandals'],
  ['قبعة', 'قبعه', 'كاسكيطة', 'كاسكيطه', 'كاسكيت', 'طاقية', 'cap'],
  ['مسبحة', 'مسبحه', 'سبحة', 'سبحه'],
  ['جواز', 'باسبور', 'passport'],
  ['قطة', 'قطه', 'قطوس', 'بسة', 'بسه', 'cat'],
  ['ذاكرة', 'فلاشة', 'فلاشه', 'usb'],
  ['بطاقة', 'بطاقه', 'كارطة', 'كارطه', 'كارت', 'card'],
  ['خاتم', 'دبلة', 'دبله', 'محبس', 'ring'],
  ['أقراط', 'اقراط', 'حلق', 'خراص', 'earrings'],
  ['قلادة', 'قلاده', 'سلسال', 'سلسلة', 'necklace'],
  ['ذهب', 'دهب', 'ذهبي', 'دهبي', 'gold'],
  ['فضة', 'فضه', 'فضي', 'silver'],
  ['سامسونج', 'سامسونق', 'سامسونغ', 'samsung'],
  ['ايفون', 'آيفون', 'iphone'],
  ['لابتوب', 'لاب توب', 'كمبيوتر', 'حاسوب', 'laptop'],
  ['سماعة', 'سماعه', 'سماعات', 'ايربودز', 'earphones'],
  ['مودم', 'راوتر', 'router', 'modem'],
];

/** Alef forms, final ya and ta marbuta written one way, so "ايفون" and "آيفون" meet. */
const plain = (w: string) => w.toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');

/** The words to search for: what was typed, and the words of the same meaning (at most 12). */
export function searchTerms(q: string): string[] {
  const terms = new Set([q.trim()]);
  for (const word of q.trim().split(/\s+/)) {
    const w = plain(word).replace(/^(ال|بال|وال)/, '');
    if (w.length < 3) continue;
    const group = GROUPS.find((g) => g.some((v) => w === plain(v) || (plain(v).length >= 3 && w.startsWith(plain(v)))));
    group?.forEach((v) => terms.add(v));
  }
  return [...terms].filter(Boolean).slice(0, 12);
}
