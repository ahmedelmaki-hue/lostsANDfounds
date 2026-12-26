import type Anthropic from '@anthropic-ai/sdk';
import { SmartSearchSchema } from './schemas.js';
import { imageBlock, structuredCall, type ImageInput } from './claude.js';
import { isColour } from '../matching/filterScore.js';
import { kindsIn } from '../matching/itemKind.js';
import { brandName, KNOWN_BRANDS } from '../matching/weightedScore.js';
import type { MatchableReport } from '../matching/types.js';

/**
 * AI-assisted smart search (proposal, section 8). Claude Haiku does what it does for
 * reports: it reads the person's description (and photo) and extracts the item's
 * attributes. It also suggests up to 2 clarifying questions. It does NOT score: the
 * backend scores every candidate with the same weighted formula as the matching
 * (matching/weightedScore.ts), so the same search always gives the same percentages.
 */
const SYSTEM = `You help a person in Libya find an item they LOST, among FOUND-item reports published by other users.
You get their description (and maybe a photo), their answers to earlier clarifying questions, and the public
attributes of the found reports that are candidates.

1. Extract what they are looking for, as they describe it (description, answers and photo together):
   item_type (short generic English name, e.g. "laptop", "wallet", "4G modem", "TV screen"), category, colours
   (lowercase English), brand (or null). Describe only what they said or what the photo shows; do not guess, and
   never copy an attribute from a candidate. An answer such as "I don't know" adds nothing.
   Libyan words: دزدان / دازدان / بزطام / بورتفوي = wallet, شكارة = bag, نقال / تلفون = phone, سويتش = car key, مفاتيح الحوش = house
   keys, سبيدرو / سبادري = sneakers, شبشب = slippers, كاسكيطة = cap, نضارة = glasses, كارطة = card, باسبور = passport, قطوس = cat,
   فلاشة = USB flash drive, حلق = earrings, دبلة = ring, دهب = gold, قهوي = brown, رصاصي = grey, كحلي = navy, بمبي = pink.
   شحن / شاحن / شاحنة / وصلة / سلك / كيبل before a device is its charger or charging cable, not the device: "شحن هاتف ايفون" and
   "وصلة ايفون" are an "iPhone charger". In the same way كفر / جراب / غطاء / حافظة is a case. But "ايفون ما يشحنش" (it does not
   charge) is a phone, and "شاحن متنقل" is a power bank.
   LTT, Libyana (ليبيانا) and Almadar (المدار) are internet companies, not brands: "LTT 4G" or a "4G" device is a
   "4G modem", whose brand is the maker (Huawei, ZTE…) only when given.
2. If "may_ask_questions" is true and the candidates of the same kind still differ in public attributes the
   person has not given (colour, brand, size, type of device), ask at most 2 short questions that would best tell
   them apart. Otherwise return no questions.

Strict rules for questions:
- Ask only about general, publicly visible characteristics: colour, brand, size, material, case/cover, stickers,
  or where/when it was lost.
- Never reveal or hint at a candidate's details. Answer options must be generic choices
  (e.g. "black / brown / other"), never a detail copied from one candidate.
- Never ask something already answered or stated in the description.
- If a photo is attached, decide photo_relevant first. If false (it does not show an item like the one searched
  for), ignore the photo.
- Write the questions in the language the person used (Arabic or English).`;

/**
 * What the AI may see of a found report: only what any user already sees on it.
 * The description, model and distinguishing marks are left out on purpose: they are
 * how an owner proves the item is theirs.
 */
export function publicCandidate(r: MatchableReport) {
  return {
    title: r.title,
    category: r.category,
    color: r.color,
    brand: r.brand,
    found_on: r.event_date,
    // City only: the street address is private too.
    city: r.city,
    attributes: r.ai_attributes
      ? {
          item_type: r.ai_attributes.item_type,
          colors: r.ai_attributes.colors,
          brand: r.ai_attributes.brand,
          keywords_en: r.ai_attributes.keywords_en,
          keywords_ar: r.ai_attributes.keywords_ar,
        }
      : undefined,
  };
}

export interface SmartQuery {
  item_type: string | null;
  category: string | null;
  colors: string[];
  brand: string | null;
}

/** Words that name no particular thing: "something black", "a small Apple device". */
const SAYS_NOTHING = new Set(
  'item object thing something stuff device gadget product accessory article belonging belongings personal unknown unspecified lost small big large little electronic a an the of'.split(' '),
);

/**
 * Is it clear what to look for? "ضاعلي شي أسود" gives a colour only, and every black thing would then
 * look like a match: an umbrella came first with 89%. A category, chosen or read, is enough.
 */
export function saysWhatItIs(q: SmartQuery, chosenCategory?: string | null): boolean {
  if ([chosenCategory, q.category].some((c) => c && c !== 'other')) return true;
  if (kindsIn(q.item_type ?? '').known.size) return true;
  const words = (q.item_type ?? '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return words.some((w) => !SAYS_NOTHING.has(w) && !isColour(w) && !KNOWN_BRANDS.has(brandName(w)) && brandName(w) !== brandName(q.brand ?? ''));
}

/** Asked instead of showing results when the description does not say what the item is. */
export function askWhatItIs(lang: 'ar' | 'en'): { question: string; options: string[] } {
  return lang === 'ar'
    ? { question: 'ما هو الغرض؟ اختر أو اكتب اسمه، مثل: محفظة سوداء', options: ['هاتف', 'محفظة', 'حقيبة', 'مفاتيح', 'ساعة', 'سماعات'] }
    : { question: 'What is the item? Choose or write its name, e.g. black wallet', options: ['Phone', 'Wallet', 'Bag', 'Keys', 'Watch', 'Earbuds'] };
}

export async function smartSearchUnderstand(input: {
  text: string;
  image?: ImageInput | null;
  answers: { question: string; answer: string }[];
  candidates: MatchableReport[];
  /** False once the person has answered enough questions. */
  mayAskQuestions?: boolean;
}): Promise<{ query: SmartQuery; photoRelevant: boolean | null; questions: { question: string; options: string[] }[] }> {
  const mayAsk = input.mayAskQuestions ?? true;
  const content: Anthropic.ContentBlockParam[] = [];
  if (input.image) content.push(imageBlock(input.image));
  content.push({
    type: 'text',
    text: JSON.stringify(
      {
        description: input.text || '(see photo)',
        photo_attached: Boolean(input.image),
        previous_answers: input.answers,
        may_ask_questions: mayAsk,
        candidates: input.candidates.map((r) => publicCandidate(r)),
      },
      null,
      1,
    ),
  });

  const out = await structuredCall({ system: SYSTEM, content, schema: SmartSearchSchema, maxTokens: 2000 });
  const photoRelevant = input.image ? out.photo_relevant : null;
  return {
    query: {
      item_type: out.query.item_type?.trim() || null,
      category: out.query.category ?? null,
      colors: out.query.colors.map((c) => c.toLowerCase()).slice(0, 4),
      brand: out.query.brand?.trim() || null,
    },
    photoRelevant,
    questions: mayAsk ? out.questions.slice(0, 2).map((q) => ({ question: q.question, options: q.options.slice(0, 5) })) : [],
  };
}
