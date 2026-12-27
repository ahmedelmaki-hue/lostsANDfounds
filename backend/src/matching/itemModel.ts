import type { MatchableReport } from './types.js';

/**
 * Do two reports name two models? An iPhone 13 and an iPhone 7 agree on everything else (kind,
 * colour, brand) and scored 95%. Only numbers are compared ("13", "S23", "XR"): names of models
 * are written in too many ways. No model on one side says nothing.
 */

const LATIN = (t: string) =>
  t
    .toLowerCase()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[أآإ]/g, 'ا');

/** Sizes and amounts are not models: "128GB", "42 mm", "5000mAh". */
const MEASURES = /\d+(?:[.,]\d+)?\s*(?:gb|tb|mb|mm|cm|inch(?:es)?|in|mah|w|kg|g|ml|"|%|جيجا|جيقا|قيقا|تيرا|ملم|سم|بوصة)(?![a-z\d])/g;
/** Codes nobody writes in a report ("SM-A125F" is an A12): they would never agree with the usual name. */
const FACTORY_CODE = /\bsm-?[a-z]\d{3,4}[a-z]*\b/g;

/** The numbers of a model as the AI read it: "iPhone 13 Pro" → 13, "Galaxy S23" → s23. */
function codes(model: string): string[] {
  const t = LATIN(model).replace(FACTORY_CODE, ' ').replace(MEASURES, ' ').replace(/\b[2-5]g\b/g, ' ').replace(/iphone|galaxy|redmi|note/g, ' ');
  return t.match(/\b(?:[a-z]{0,3}\d{1,4}(?=[a-z]*\b)|(?:x[rs]?|se)\b)/g) ?? [];
}

/** The letter of a Galaxy as it is said: "اس 22" is S22 and "ايه 54" A54. */
const SPOKEN: Record<string, string> = { اس: 's', ايه: 'a', اي: 'a', ا: 'a', ام: 'm', اف: 'f', زد: 'z' };
const SPOKEN_CODE = /(?<![\p{L}\d])(اس|ايه|اي|ا|ام|اف|زد)\s?(\d{1,3})(?!\d)/gu;

/** The phone models that a title names: other numbers in a title may count things ("3 keys"). */
function titleCodes(title: string): string[] {
  const t = LATIN(title).replace(MEASURES, ' ');
  const out = [...t.matchAll(/(?:iphone|ايفون|redmi|ريدمي|note|نوت)\s*(?:note|نوت)?\s*(\d{1,2}|x[rs]?|se)(?![\da-z])/g)].map((m) => m[1]);
  if (/samsung|galaxy|سامسون|سمسون|جالكسي|جلاكسي|جالاكسي|قالاكسي|غالاكسي/.test(t)) out.push(...[...t.replace(SPOKEN_CODE, (_, l, n) => SPOKEN[l] + n).matchAll(/(?<![a-z\d])([asmfz])\s?(\d{1,3})(?!\d)/g)].map((m) => m[1] + m[2]));
  return out;
}

/** "23" and "s23" may be one model; "a23" and "s23" are not. */
function agree(x: string, y: string): boolean {
  const [, lx, nx] = x.match(/^([a-z]*)(\d*)$/)!;
  const [, ly, ny] = y.match(/^([a-z]*)(\d*)$/)!;
  if (!nx || !ny) return x === y;
  return nx === ny && (!lx || !ly || lx === ly);
}

/**
 * `publicOnly`: from the titles alone. The model of a found item is hidden from the public (it proves
 * ownership), and a search that used it could be repeated until the right model showed itself.
 */
export function otherModel(a: MatchableReport, b: MatchableReport, publicOnly = false): boolean {
  const of = (r: MatchableReport) => [...titleCodes(r.title), ...(publicOnly ? [] : codes(r.ai_attributes?.model ?? ''))];
  const [x, y] = [of(a), of(b)];
  return x.length > 0 && y.length > 0 && !x.some((m) => y.some((n) => agree(m, n)));
}
