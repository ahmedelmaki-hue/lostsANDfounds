/**
 * The admin's search for a person: by name or phone number only.
 *
 * Names are matched word by word in any order, and the letters people mix up count as one
 * (أ إ آ ا, ة ه, ى ي ئ, ؤ و), so "احمد علي" finds "علي أحمد". The result is a list of
 * case-insensitive regular expressions that must all match the name.
 *
 * Numbers are stored in the international form (218912345678), so the usual ways to write one
 * (091 234 5678, +218 91…, 00218…, Arabic digits) are brought down to the part they share.
 */
export type UserSearch = { kind: 'all' } | { kind: 'nothing' } | { kind: 'name'; patterns: string[] } | { kind: 'phone'; digits: string };

const SAME_LETTER = ['اأإآٱ', 'هة', 'يىئ', 'وؤ'];
/** Between two letters of a name: vowel marks, the stretching line, or the space in "عبد الرحمن". */
const BETWEEN = '[ \u064b-\u0652\u0640]*';

export function userSearch(input: string): UserSearch {
  // Direction marks come along when a number is copied from a page in Arabic.
  const text = input.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim();
  if (!text) return { kind: 'all' };
  const latin = text.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  if (/^[\d\s+().-]+$/.test(latin)) {
    const digits = latin.replace(/\D/g, '');
    if (!digits) return { kind: 'nothing' };
    return { kind: 'phone', digits: digits.replace(/^(?:00)?218(?=\d)|^0+(?=\d)/, '').replace(/^0(?=\d)/, '') };
  }
  // Only letters and digits reach the expression, so nothing typed can act as its syntax.
  const words = text.replace(/[\u064b-\u0652\u0640]/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (!words.length) return { kind: 'nothing' };
  return { kind: 'name', patterns: words.slice(0, 6).map((w) => [...w].map(letter).join(BETWEEN)) };
}

const letter = (c: string) => {
  const set = SAME_LETTER.find((s) => s.includes(c));
  return set ? `[${set}]` : c;
};
