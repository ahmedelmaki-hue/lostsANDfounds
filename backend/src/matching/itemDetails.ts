import { tokenize } from './filterScore.js';
import { kindsIn } from './itemKind.js';
import type { MatchableReport } from './types.js';

/**
 * Details people write that tell two things of one kind apart: a man's wallet and a woman's, a
 * handbag and a school bag, sunglasses and reading glasses, formal shoes and sneakers, a diamond
 * ring and one with a black stone. They are read from the person's own words, never from the AI's
 * keywords, which add such words by themselves. A detail that only one of the two gives says nothing.
 */
interface Details {
  wearer?: 'men' | 'women';
  bag?: 'hand' | 'school' | 'laptop' | 'travel';
  stone?: string;
  lenses?: 'sun' | 'sight';
  shoe?: 'formal' | 'sport';
}

const NOT = '(?:مش|موش|مو|ليست?|غير|not|no)\\s+(?:for\\s+|a\\s+)?';
/** "متاع راجل", "متاعة الراجل": belonging to. */
const OF = '(?:متاع[ةته]?|متع|حق)\\s*(?:ال)?';
const WOMEN = `(?:نسائي[ةه]?|نسواني[ةه]?|حريمي|بناتي|${OF}(?:نسوان|نساء?|بنات|بنت|حريم|ا?مرا[ةه]?|مر[ةه]|مرتي)|women'?s|woman'?s|ladies|lady'?s)`;
const MEN = `(?:رجالي[ةه]?|${OF}(?:رجال[ةه]?|راجل|راجلي|رجل)|men'?s|man'?s|gents)`;
/** \b does not know Arabic letters. */
const word = (pattern: string) => new RegExp(`(?<![\\p{L}\\p{N}])و?(?:ال)?${pattern}(?![\\p{L}\\p{N}])`, 'u');

const NOT_WOMEN = word(NOT + WOMEN);
const NOT_MEN = word(NOT + MEN);
const FOR_WOMEN = word(WOMEN);
const FOR_MEN = word(MEN);

const BAG = '(?:شنط[ةه]|حقيب[ةه]|شكار[ةه])\\s+(?:ال)?';
const BAGS: [NonNullable<Details['bag']>, RegExp][] = [
  ['hand', word(`(?:${BAG}يد|hand ?bag|clutch)`)],
  ['school', word(`(?:${BAG}(?:ظهر|مدرس[ةه]|مدرسي[ةه]?)|متاع\\s+(?:ال)?مدرس[ةه]|back ?pack|school ?bag|rucksack)`)],
  ['laptop', word(`(?:${BAG}(?:لابتوب|كمبيوتر)|laptop bag|briefcase)`)],
  ['travel', word(`(?:${BAG}سفر|suitcase|luggage)`)],
];

const STONE = '(?:ب?فص|ب?فصه|ب?حجر|حجره|حجرها)\\s+';
const STONES: [string, RegExp][] = [
  ['white', word(`(?:ماس|ماسي[ةه]?|زركون|${STONE}ابيض|diamond|zircon|white stone)`)],
  ['black', word(`(?:${STONE}اسود|black stone|onyx)`)],
  ['red', word(`(?:ياقوت|عقيق|${STONE}احمر|ruby|agate|red stone)`)],
  ['green', word(`(?:زمرد|${STONE}اخضر|emerald|green stone)`)],
  ['blue', word(`(?:فيروز|${STONE}ازرق|sapphire|turquoise|blue stone)`)],
];

/** Only what says it of the glasses: lenses that turn dark "in the sun" are for reading. */
const SUN = '(?:نظار(?:[ةه]|ات)\\s+(?:ال)?شمس|نضار(?:[ةه]|ات)\\s+(?:ال)?شمس|متاع[ةته]?\\s+(?:ال)?شمس|شمسي[ةه]|sun ?glass(?:es)?)';
const SIGHT = '(?:ن[ظض]ر|طبي[ةه]|قراي[ةه]|قراء[ةه]|reading glasses|prescription)';
const LENSES: [NonNullable<Details['lenses']>, RegExp][] = [['sun', word(SUN)], ['sight', word(SIGHT)]];
const NOT_SUN = word(`${NOT}(?:ال)?(?:شمس|${SUN})`);
const NOT_SIGHT = word(`${NOT}(?:ال)?${SIGHT}`);
const lensesOf = (text: string): Details['lenses'] =>
  NOT_SUN.test(text) ? 'sight' : NOT_SIGHT.test(text) ? 'sun' : only(LENSES, text);

const SHOES: [NonNullable<Details['shoe']>, RegExp][] = [
  ['formal', word('(?:كندر[ةه]|كنادر|رسمي[ةه]?|formal|dress shoes?|oxfords?|loafers?)')],
  ['sport', word('(?:سبيدرو(?:ات)?|سبادري|رياضي[ةه]?|sneakers?|trainers?|(?:sports?|running) shoes?)')],
];

const JEWELS = ['ring', 'necklace', 'bracelet', 'earring'];

/** The one entry that the text names; none when it names two. */
const only = <T>(list: [T, RegExp][], text: string): T | undefined => {
  const found = list.filter(([, r]) => r.test(text));
  return found.length === 1 ? found[0][0] : undefined;
};

export function detailsOf(r: MatchableReport, publicOnly: boolean): Details {
  const type = r.ai_attributes?.item_type ?? '';
  const text = `${r.title} ${publicOnly ? '' : (r.description ?? '')} ${type}`.toLowerCase().replace(/[أآإ]/g, 'ا').replace(/’/g, "'");
  const kinds = kindsIn(type).known;
  const women = FOR_WOMEN.test(text) && !NOT_WOMEN.test(text);
  const men = FOR_MEN.test(text) && !NOT_MEN.test(text);
  return {
    wearer: women && men ? undefined : women || NOT_MEN.test(text) ? 'women' : men || NOT_WOMEN.test(text) ? 'men' : undefined,
    bag: kinds.has('bag') ? only(BAGS, text) : undefined,
    stone: JEWELS.some((k) => kinds.has(k)) ? only(STONES, text) : undefined,
    lenses: kinds.has('glasses') ? lensesOf(text) : undefined,
    shoe: kinds.has('shoe') ? only(SHOES, text) : undefined,
  };
}

/**
 * How many details of the two agree and how many cannot both be true. A school bag, a laptop bag and
 * a travel bag may be one bag; a handbag is none of them.
 * `publicOnly`: from the title and the kind alone, as the description of a found item is hidden from
 * the person who searches.
 */
export function compareDetails(a: MatchableReport, b: MatchableReport, publicOnly = false): { agree: number; differ: number } {
  const [x, y] = [detailsOf(a, publicOnly), detailsOf(b, publicOnly)];
  let agree = 0;
  let differ = 0;
  for (const k of ['wearer', 'bag', 'stone', 'lenses', 'shoe'] as const) {
    if (!x[k] || !y[k]) continue;
    if (x[k] === y[k]) agree++;
    else if (k !== 'bag' || x.bag === 'hand' || y.bag === 'hand') differ++;
  }
  return { agree, differ };
}

/** Orders search results that have the same score: details in common first, then words of the title. */
export function closeness(wanted: MatchableReport, found: MatchableReport): number {
  const own = tokenize(wanted.title);
  const shared = [...tokenize(found.title)].filter((w) => own.has(w)).length;
  return compareDetails(wanted, found, true).agree * 100 + shared;
}
