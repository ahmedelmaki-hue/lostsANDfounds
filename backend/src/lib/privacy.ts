/**
 * Privacy helpers shared by every place where users write free text
 * (report title and description, contact requests, chat messages).
 */

/** Digits in Latin (0-9), Arabic-Indic (٠-٩) and Extended Arabic-Indic / Persian (۰-۹) form. */
const DIGIT = '[0-9\\u0660-\\u0669\\u06F0-\\u06F9]';

/**
 * Six or more digits in a row, optionally separated by spaces or dashes, with an
 * optional leading "+". This covers phone numbers, national ID and passport numbers,
 * card numbers and IMEIs, while leaving dates ("10/11/2026"), years, prices and the
 * "last 3 digits" that a document owner is asked to give.
 */
const LONG_NUMBER = new RegExp(`\\+?${DIGIT}(?:[\\s-]?${DIGIT}){5,}`, 'gu');

export const NUMBER_HIDDEN = '[number hidden]';

/** Replaces long numbers with "[number hidden]" so they are never stored or shown. */
export function maskLongNumbers(text: string): string {
  return text.replace(LONG_NUMBER, NUMBER_HIDDEN);
}

/** A Libyan mobile number: 09x xxxxxxx, or with +218 / 00218 in front (the prefixes the app signs people in with). */
const LIBYAN_MOBILE = /^(?:(?:00)?2180?|0)9[1-5]\d{7}$/;
const latinDigits = (s: string) => s.replace(/\D/gu, (c) => (/[\u0660-\u0669\u06F0-\u06F9]/.test(c) ? String(c.charCodeAt(0) & 0xf) : ''));

/**
 * For chat messages only. A chat opens after the owner of the report accepted, so the two may give each
 * other a Libyan mobile number; every other long number (national ID, passport, card, IMEI) stays hidden.
 * The length does not tell them apart (2189xxxxxxxx has 12 digits, like a national ID): the prefix does.
 */
export function maskChatNumbers(text: string): string {
  return text.replace(LONG_NUMBER, (run) => {
    // Groups of digits with the separators between them: "091 234 5678" is [091, " ", 234, " ", 5678].
    const parts = run.split(/([\s-])/u);
    let out = '';
    let rest = ''; // not part of a phone number
    for (let i = 0; i < parts.length; i++) {
      // A number may follow a short one ("at 5 0912345678"), but is never looked for inside a longer one.
      let end = -1;
      if (i % 2 === 0 && latinDigits(rest).length <= 3) {
        for (let j = i, digits = ''; j < parts.length && digits.length < 15; j += 2) {
          digits += latinDigits(parts[j]);
          if (LIBYAN_MOBILE.test(digits)) end = j;
        }
      }
      if (end < 0) {
        rest += parts[i];
        continue;
      }
      out += maskLongNumbers(rest) + parts.slice(i, end + 1).join('');
      rest = '';
      i = end;
    }
    return out + maskLongNumbers(rest);
  });
}

/** Item category for official documents (ID cards, passports, licences…). */
export const DOCUMENTS_CATEGORY = 'documents';

/** Item category for loose cash. */
export const CASH_CATEGORY = 'cash';

/**
 * Categories that must never carry photos: a photo of an ID or passport exposes personal
 * data and a fake one is a phishing lure; a photo of cash reveals the amount, which is
 * the owner's proof of ownership. These photos are also never sent to the AI.
 */
export const NO_PHOTO_CATEGORIES: readonly string[] = [DOCUMENTS_CATEGORY, CASH_CATEGORY];
export const isNoPhotoCategory = (category: string | null | undefined) => Boolean(category && NO_PHOTO_CATEGORIES.includes(category));

/**
 * A photo the person uploaded: "<their id>/<folder>/<file>.jpg" with plain names only. A path with
 * ".." or "//" can lead to somebody else's folder, or name one file in two ways.
 */
export const isOwnPhoto = (userId: string, path: string) => path.startsWith(`${userId}/`) && /^[\w-]+(\/[\w-]+)+\.(jpe?g|png|webp)$/i.test(path);

/**
 * Names that could make people think the account speaks for the service ("الإدارة", "الدعم الفني",
 * "Lost & Found support"): someone using one could ask people for money in its name.
 */
const STAFF_WORDS = [/اداره|ادارة/, /مشرف/, /الدعم|دعم فني/, /المفقودات/, /موظف/, /admin/, /moderator/, /support/, /staff/, /lost ?& ?found|lostfound/, /\bre ?find/, /ري ?فايند/, /official|رسمي/];

/** Letters as they are compared: no diacritics, one form of alef, lowercase Latin. */
const plain = (s: string) =>
  s
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/\s+/g, ' ');

/** Why a display name is refused, or null. A name is also shown in chats, so it may not carry a phone number. */
export function displayNameProblem(name: string): string | null {
  if (maskLongNumbers(name) !== name) return 'A name cannot contain a phone number.';
  const p = plain(name);
  if (STAFF_WORDS.some((w) => w.test(p))) return 'This name is reserved for the service. Use your own name.';
  return null;
}
