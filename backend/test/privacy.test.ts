import { describe, expect, it } from 'vitest';
import { isNoPhotoCategory, maskLongNumbers, NUMBER_HIDDEN } from '../src/lib/privacy.js';

describe('maskLongNumbers', () => {
  it('hides Latin phone and ID numbers, with or without separators', () => {
    expect(maskLongNumbers('رقمي 0912345678')).toBe(`رقمي ${NUMBER_HIDDEN}`);
    expect(maskLongNumbers('call +218 91 234 5678')).toBe(`call ${NUMBER_HIDDEN}`);
    expect(maskLongNumbers('ID 119-850-123-456')).toBe(`ID ${NUMBER_HIDDEN}`);
  });

  it('hides Arabic-Indic and Persian digits', () => {
    expect(maskLongNumbers('رقمي ٠٩١٢٣٤٥٦٧٨')).toBe(`رقمي ${NUMBER_HIDDEN}`);
    expect(maskLongNumbers('جواز ۱۲۳۴۵۶۷۸')).toBe(`جواز ${NUMBER_HIDDEN}`);
  });

  it('hides the digits of a passport number that starts with letters', () => {
    expect(maskLongNumbers('passport LY1234567')).toBe(`passport LY${NUMBER_HIDDEN}`);
  });

  it('keeps short numbers: the last 3 digits, years, dates and prices', () => {
    const ok = 'اسمي أحمد وآخر 3 أرقام 567، ضاع يوم 10/11/2026 وفيه 150 دينار';
    expect(maskLongNumbers(ok)).toBe(ok);
    expect(maskLongNumbers('٥٦٧')).toBe('٥٦٧');
  });
});

describe('isNoPhotoCategory', () => {
  it('forbids photos for documents and cash only', () => {
    expect(isNoPhotoCategory('documents')).toBe(true);
    expect(isNoPhotoCategory('cash')).toBe(true);
    expect(isNoPhotoCategory('wallet')).toBe(false);
    expect(isNoPhotoCategory(null)).toBe(false);
  });
});
