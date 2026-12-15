/**
 * The admin's search for a person: by name or phone number only.
 * Numbers are stored in the international form (218912345678), so the usual ways to write one
 * (091 234 5678, +218 91…, 00218…, Arabic digits) are brought down to the part they share.
 */
export function userSearchFilter(input: string): string | null {
  const text = input.replace(/[%_,()\\*"]/g, ' ').trim();
  if (!text) return null;
  const name = `display_name.ilike.*${text}*`;
  const phone = phoneDigits(input);
  return phone ? `${name},phone.ilike.*${phone}*` : name;
}

/** The digits to look for, or null when the text is not a phone number. */
function phoneDigits(input: string): string | null {
  const latin = input.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  if (!/^[\d\s+()-]+$/.test(latin)) return null;
  const digits = latin.replace(/\D/g, '');
  return digits.replace(/^(?:00)?218(?=\d)|^0+(?=\d)/, '').replace(/^0(?=\d)/, '') || null;
}
