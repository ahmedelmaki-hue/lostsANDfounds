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
